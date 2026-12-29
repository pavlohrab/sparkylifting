import { byId } from "../src/catalog/types";
import { lastOver } from "../src/core/bodyState";
import { PARTS } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import { routineExercise, type Routine } from "../src/core/routineTypes";
import type { FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { liveReview } from "../src/services/liveReview";
import { livePlan } from "../src/services/livePlan";
import { liveRoutines } from "../src/services/liveRoutines";
import { liveReminders } from "../src/services/liveReminders";
import { liveSwims } from "../src/services/liveSwims";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { toSession } from "../src/sync/workouts";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const START = Date.parse("2026-12-27T10:00:00.000Z");
const DAY = 86_400_000;
const alarm = { set: jest.fn(async () => {}), exact: jest.fn(), openExactSettings: jest.fn() };

const at = (days = 0, minutes = 0) => new Date(START + days * DAY + minutes * 60_000);
const goTo = (days: number, minutes = 0) => jest.setSystemTime(at(days, minutes));
const dayOf = (days: number) => at(days).toISOString().slice(0, 10);

const part = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});
const swimOf = (parts: PoolPart[], name = "Evening"): Routine => ({
  ...{ id: "s1", name, folder: null, sport: "swim", place: "team", parts },
});
const plain = swimOf([
  part("easy", { repeats: 2, meters: 50 }),
  part("steady", { repeats: 4, meters: 50 }),
  part("kick", { repeats: 4, meters: 50 }),
]);
const fly = swimOf([
  part("easy", { repeats: 2, meters: 50 }),
  part("fly", { repeats: 4, meters: 25 }),
]);

const bench = routineExercise(byId("barbell-bench-press")!);
const lift: Routine = {
  ...{ id: "l1", name: "Upper", folder: null, sport: "lift", exercises: [bench] },
};

const OK: FinishAnswers = { feel: "ok", hurt: "no", repeat: [] };
const SHOULDER_HURT: FinishAnswers = {
  ...OK,
  hurt: [{ key: null, area: "shoulder" }],
};

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

function services(on: LocalStore = store) {
  const body = liveBody(on, mockExercises());
  const workout = liveWorkout(on, body, alarm);
  return { body, workout, swims: liveSwims(on, body, workout) };
}
let app: ReturnType<typeof services>;

const save = (routine: Routine) =>
  store.write([{ kind: "routine", id: routine.id, value: routine }]);
const stored = async () => (await store.get<Routine & { parts: PoolPart[] }>("routine", "s1"))!;
const log = () => store.list<WorkoutRecord>("workout");
const openMarks = async (days = 0) =>
  (await app.body.read(dayOf(days))).marks.filter((m) => m.to === null);

/** Starts the routine and ticks every card, or those that `which` picks. */
async function swim(routine: Routine, days = 0, which: (i: number) => boolean = () => true) {
  await save(routine);
  expect(await app.swims.start(routine, dayOf(days), false)).toEqual({ state: "started" });
  const cards = (await app.swims.running(dayOf(days)))!;
  for (const [i, card] of cards.entries()) {
    if (card.now && which(i)) await app.swims.tick(i, card.of, dayOf(days));
  }
  goTo(days, 30);
}

beforeEach(async () => {
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate"] });
  db = createRawTestDb();
  store = await openStore(db);
  app = services();
  await app.swims.set({ level: 400, pace: 120 });
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});

test("a finished swim is one workout with each part, its repeats and its meters", async () => {
  await swim(plain);
  const result = await app.swims.finish(OK, dayOf(0));

  const [record] = await log();
  expect(await log()).toHaveLength(1);
  expect(record).toMatchObject({
    ...{ id: result.sessionId, date: dayOf(0), name: "Evening", sport: "swim" },
    ...{ routineId: "s1", feel: "ok", pain: false, finishedAt: at(0, 30).toISOString() },
  });
  expect(record!.exercises.map((e) => [e.key, e.planned, e.sets.length])).toEqual([
    ["pool:easy", 2, 2],
    ["pool:steady", 4, 4],
    ["pool:kick", 4, 4],
  ]);
  expect(record!.exercises[1]).toMatchObject({
    ...{ pain: null, asked: null, full: null, program: false },
  });
  expect(record!.exercises[1]!.sets[0]).toMatchObject({ kg: 0, meters: 50, warmup: false });
  expect(record!.exercises[2]!.sets.at(-1)!.completedAt).toBe(at(0, 30).toISOString());
  expect(app.workout.saved()).toEqual(result);
  expect(app.workout.running()).toBeNull();
  expect(await store.get("running", "current")).toBeNull();
});

test("a part that was skipped stays in the record, and the routine does not grow", async () => {
  await swim(plain, 0, (i) => i !== 1);
  await app.swims.finish(OK, dayOf(0));

  const [record] = await log();
  expect(record!.exercises.map((e) => [e.key, e.planned, e.sets.length])).toEqual([
    ["pool:easy", 2, 2],
    ["pool:steady", 4, 0],
    ["pool:kick", 4, 4],
  ]);
  expect((await stored()).parts).toEqual(plain.sport === "swim" && plain.parts);
});

test("a full good swim makes the routine longer, and delete and Undo take that along", async () => {
  await swim(plain);
  const { sessionId, why } = await app.swims.finish(OK, dayOf(0));
  const grown = (await stored()).parts;
  expect(grown).not.toEqual((plain as { parts: PoolPart[] }).parts);
  expect(why).toContain("gets one more");

  const { undo } = await app.workout.remove(sessionId);
  expect(await log()).toHaveLength(0);
  expect((await stored()).parts).toEqual((plain as { parts: PoolPart[] }).parts);

  await undo();
  expect(await log()).toHaveLength(1);
  expect((await stored()).parts).toEqual(grown);
});

test("an edit of the routine after the swim stays when the swim is deleted", async () => {
  await swim(plain);
  const { sessionId } = await app.swims.finish(OK, dayOf(0));
  const edited = [part("easy", { repeats: 6, meters: 50 })];
  await save({ ...(await stored()), parts: edited } as Routine);

  const { undo } = await app.workout.remove(sessionId);
  expect(await log()).toHaveLength(0);
  expect((await stored()).parts).toEqual(edited);

  await undo();
  expect((await stored()).parts).toEqual(edited);
});

test("with pain the routine is saved shorter, with its own parts and not the substitutes", async () => {
  await app.body.mark(["front-delts"], "hurt", { day: dayOf(0), at: at(0).toISOString() });
  goTo(0, 1);
  await swim(fly, 0);
  await app.swims.finish(SHOULDER_HURT, dayOf(0));

  const [record] = await log();
  expect(record!.exercises.map((e) => e.key)).not.toContain("pool:fly");
  const { parts } = await stored();
  expect(parts.map((p) => p.part)).toEqual(["easy", "fly"]);
  expect(parts[1]!.repeats).toBe(2);
});

test("a swim with a substitute and no pain leaves the routine as it was", async () => {
  await app.body.mark(["front-delts"], "hurt", { day: dayOf(0), at: at(0).toISOString() });
  goTo(1);
  await swim(fly, 1);
  const { why } = await app.swims.finish(OK, dayOf(1));

  expect((await stored()).parts).toEqual((fly as { parts: PoolPart[] }).parts);
  expect(why).toBe("We changed a part today, so your routine stays as it was.");
});

test("pain at Finish marks the body once and the next lift is lighter for it", async () => {
  await save(lift);
  const before = await app.workout.prepare(lift, dayOf(1), []);
  await swim(plain);
  await app.swims.finish(SHOULDER_HURT, dayOf(0));

  const marks = await openMarks();
  expect(marks.length).toBeGreaterThan(0);
  expect(new Set(marks.map((m) => m.muscle)).size).toBe(marks.length);
  expect((await log())[0]!.pain).toBe(true);
  const after = await app.workout.prepare(lift, dayOf(1), []);
  expect(after).not.toEqual(before);
});

test("pain said during the swim and again at Finish marks each muscle once", async () => {
  await swim(plain);
  await app.body.mark(["front-delts"], "hurt", { day: dayOf(0), at: at(0, 10).toISOString() });
  goTo(0, 30);
  await app.swims.finish(SHOULDER_HURT, dayOf(0));

  const marks = await openMarks();
  expect(marks.filter((m) => m.muscle === "front-delts")).toHaveLength(1);
});

test("pain said only during the swim is in the record and does not make the routine longer", async () => {
  await swim(plain);
  await app.body.mark(["front-delts"], "hurt", { day: dayOf(0), at: at(0, 10).toISOString() });
  goTo(0, 30);
  await app.swims.finish(OK, dayOf(0));

  expect((await log())[0]!.pain).toBe(true);
  const { parts } = await stored();
  expect(parts[1]!.repeats).toBeLessThan(4);
});

test("pain from a lift that day is on the body when the swim is saved without pain", async () => {
  await app.body.mark(["front-delts"], "hurt", { day: dayOf(0), at: at(0, -60).toISOString() });
  await swim(plain);
  await app.swims.finish(OK, dayOf(0));

  expect((await log())[0]!.pain).toBe(false);
  expect(await openMarks()).toHaveLength(1);
});

test("Something else without a place is a pain, and the line calls it your body", async () => {
  await swim(plain);
  const result = await app.swims.finish({ ...OK, hurt: [{ key: null, area: "other" }] }, dayOf(0));

  expect((await log())[0]!.pain).toBe(true);
  expect(result.why).toMatch(/^Your body hurt/);
});

test("two taps make one swim", async () => {
  await swim(plain);
  const [first, second] = await Promise.all([
    app.swims.finish(OK, dayOf(0)),
    app.swims.finish(OK, dayOf(0)),
  ]);

  expect(second).toEqual(first);
  expect(await log()).toHaveLength(1);
  expect((await stored()).parts[0]!.repeats).toBeLessThanOrEqual(3);
});

test("when the write fails, the swim is still running and nothing is saved", async () => {
  let fails = false;
  const failing: LocalStore = {
    ...store,
    write: (...args) => (fails ? Promise.reject(new Error("full")) : store.write(...args)),
  };
  app = services(failing);
  await swim(plain);
  fails = true;
  await expect(app.swims.finish(SHOULDER_HURT, dayOf(0))).rejects.toThrow("full");

  expect(app.workout.running()?.pool).toBeTruthy();
  expect(await log()).toHaveLength(0);
  expect(await openMarks()).toHaveLength(0);
  expect((await stored()).parts).toEqual((plain as { parts: PoolPart[] }).parts);

  fails = false;
  await app.swims.finish(SHOULDER_HURT, dayOf(0));
  expect(await log()).toHaveLength(1);
});

test("a swim that is thrown away keeps the pain that was chosen at Finish", async () => {
  await swim(plain);
  await app.workout.change((r) => ({
    ...r,
    atFinish: { feel: null, answer: { chosen: { "": "shoulder" } }, repeat: [] },
  }));
  await app.workout.discard();

  expect((await openMarks()).length).toBeGreaterThan(0);
  expect(await log()).toHaveLength(0);
});

test("a finished swim cannot be finished as a lift", async () => {
  await swim(plain);
  await expect(app.workout.finish(OK, dayOf(0))).rejects.toThrow();
  expect(app.workout.running()?.pool).toBeTruthy();
});

test("in the first stage the swim is saved as Easy swim", async () => {
  await app.body.addInjury({
    ...{ area: "shoulder", side: "left", cleared: null },
    from: { day: dayOf(0), at: at(0).toISOString() },
  });
  await swim(swimOf([part("easy"), part("steady")]));
  await app.swims.finish(OK, dayOf(0));

  expect((await log())[0]!.name).toBe("Light swim");
});

test("a medley without some strokes is saved under that name", async () => {
  await app.body.mark(["lower-back"], "hurt", { day: dayOf(0), at: at(0).toISOString() });
  goTo(1);
  await swim(swimOf([part("easy"), part("medley")], "Medley day"), 1);
  await app.swims.finish(OK, dayOf(1));

  const [record] = await log();
  expect(record!.name).toBe("Medley, without butterfly and backstroke");
  expect(record!.exercises.map((e) => e.key)).not.toContain("pool:medley");
});

test("delete takes the pain mark of the swim back, and Undo brings it again", async () => {
  await swim(plain);
  const { sessionId } = await app.swims.finish(SHOULDER_HURT, dayOf(0));
  const marked = await openMarks();

  const { undo } = await app.workout.remove(sessionId);
  expect(await openMarks()).toHaveLength(0);
  expect((await stored()).parts).toEqual((plain as { parts: PoolPart[] }).parts);

  await undo();
  expect(await openMarks()).toEqual(marked);
});

test("a throw in water polo keeps its step, and the body counts it", async () => {
  const polo = { ...swimOf([part("easy"), part("shoot")]), sport: "polo" } as Routine;
  await swim(polo);
  await app.swims.finish(OK, dayOf(0));

  const [record] = await log();
  expect(record!.sport).toBe("polo");
  expect(record!.exercises[1]).toMatchObject({ key: "pool:shoot:polo" });
  expect(record!.exercises[1]).toHaveProperty("step");
});

/** The same numbers on each run. */
function random(seed: number) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

test("swims in the log change no weight, review, reminder or recent sets", async () => {
  await save(lift);
  await swim(plain);
  await app.swims.finish(OK, dayOf(0));
  const [sample] = await log();
  await store.write([{ kind: "workout", id: sample!.id, value: null }]);
  const exercises = mockExercises();
  const today = dayOf(30);

  const look = async () => {
    const { body, workout } = services();
    const history = liveHistory(store, exercises);
    const reminders = liveReminders(store, history, body);
    const sources = { body, plan: livePlan(store), reminders, routines: liveRoutines(store) };
    const view = await workout.prepare(lift, today, []);
    const review = await liveReview(store, { ...sources, workout }, () =>
      at(30).toISOString(),
    ).read(today);
    const due = await reminders.due(today);
    const sets = await history.recentSets(30, today);
    return { view, review, due, sets: sets.filter((s) => s.muscles !== null) };
  };

  for (let run = 1; run <= 40; run++) {
    const next = random(run);
    const rows = Array.from({ length: 8 }, (_, n) => {
      const day = n * 3 + Math.floor(next() * 3);
      const times = {
        ...{ date: dayOf(day), startedAt: at(day).toISOString() },
        finishedAt: at(day, 40).toISOString(),
      };
      const reps = 5 + Math.floor(next() * 8);
      const set = {
        ...{ kg: 40 + Math.floor(next() * 5) * 2.5, reps, seconds: null, warmup: false },
        ...{ meters: null, setType: null, restSeconds: null, rir: null, rpe: null },
        ...{ startedAt: null, completedAt: times.finishedAt },
      };
      const asked = [{ kg: set.kg, reps, seconds: null }];
      const gym: WorkoutRecord = {
        ...{ id: `l${n}`, name: "Upper", sport: "lift", routineId: "l1", ...times },
        ...{ feel: next() < 0.2 ? "hard" : "ok", pain: false },
        exercises: [
          {
            ...{ entryId: `e${n}`, key: "barbell-bench-press", name: "Bench press" },
            ...{ supersetGroup: null, pain: null, state: null, program: false },
            ...{ planned: 1, asked, full: asked, sets: [set] },
          },
        ],
      };
      const water: WorkoutRecord = {
        ...sample!,
        ...{ id: `s${n}`, ...times, feel: next() < 0.3 ? "hard" : "easy", pain: next() < 0.3 },
      };
      return { gym, water };
    });
    const write = (values: (w: (typeof rows)[number]) => [string, WorkoutRecord | null][]) =>
      store.write(rows.flatMap(values).map(([id, value]) => ({ kind: "workout", id, value })));

    await write(({ gym, water }) => [
      [gym.id, gym],
      [water.id, null],
    ]);
    const alone = await look();
    await write(({ water }) => [[water.id, water]]);
    expect({ run, ...(await look()) }).toEqual({ run, ...alone });
  }
}, 120_000);

test("the preview of the line is what the finish says, and it writes nothing", async () => {
  for (const answers of [OK, SHOULDER_HURT]) {
    await swim(plain, 0);
    const before = await stored();
    const why = await app.swims.preview(answers, dayOf(0));
    expect(await log()).toEqual([]);
    expect(await stored()).toEqual(before);
    expect(app.workout.running()).not.toBeNull();
    expect((await app.swims.finish(answers, dayOf(0))).why).toBe(why);
    await app.workout.remove(app.workout.saved()!.sessionId);
  }
});

test("it hurts in the water is saved in one write and survives a stop of the app", async () => {
  await swim(plain);
  expect(await app.workout.hurts("", "shoulder", dayOf(0))).toMatchObject({ saved: true });
  app = services();
  await app.workout.resume();
  expect(app.workout.running()?.pool?.hurt).toMatchObject([{ area: "shoulder" }]);
  expect(await openMarks()).not.toEqual([]);
  await app.swims.finish(OK, dayOf(0));
  expect((await log())[0]).toMatchObject({ pain: true });
});

test("a swim that is discarded keeps its pain, said in the water or at Finish", async () => {
  await swim(plain);
  await app.workout.hurts("", "shoulder", dayOf(0));
  await app.workout.discard();
  expect(await store.list("lost-pain")).toMatchObject([{ sport: "swim", pain: true }]);

  goTo(1);
  await swim(plain, 1);
  await app.workout.change((r) => ({
    ...r,
    atFinish: { feel: null, answer: { chosen: { knee: "knee" } }, repeat: [] },
  }));
  await app.workout.discard();
  expect(await store.list("lost-pain")).toMatchObject([{ pain: true }, { pain: true }]);
  expect(await log()).toEqual([]);
});

test("deleting the lift of the morning keeps what hurts in the running swim", async () => {
  await save(lift);
  await app.workout.start(lift, dayOf(0), []);
  const { id } = app.workout.running()!.session.exercises[0]!.sets[0]!;
  await app.workout.change((r) => ({
    ...r,
    session: {
      ...r.session,
      exercises: r.session.exercises.map((e) => ({
        ...e,
        sets: e.sets.map((set) =>
          set.id === id ? { ...set, kg: 40, completedAt: at().toISOString() } : set,
        ),
      })),
    },
  }));
  const { sessionId } = await app.workout.finish(SHOULDER_HURT, dayOf(0));
  goTo(0, 60);
  await swim(plain);
  await app.workout.hurts("", "shoulder", dayOf(0));
  await app.workout.remove(sessionId);
  expect(await openMarks()).not.toEqual([]);
});

test("a yes from before the pain no longer keeps the part, and Undo gives it back", async () => {
  await swim(plain);
  await app.workout.hurts("", "shoulder", dayOf(0));
  await app.workout.discard();

  goTo(1);
  await save(fly);
  await app.swims.start(fly, dayOf(1), false);
  await app.swims.keep(1);
  const flyOf = async () => (await app.swims.running(dayOf(1)))![1]!.now?.part;
  expect(await flyOf()).toBe("fly");
  const { undo } = await app.workout.hurts("", "shoulder", dayOf(1));
  expect(await flyOf()).not.toBe("fly");
  await undo();
  expect(await flyOf()).toBe("fly");
});

describe("the time that was said at Finish", () => {
  const minutes = (record: WorkoutRecord) =>
    (Date.parse(record.finishedAt) - Date.parse(record.startedAt)) / 60_000;

  test("longer than the clock, it ends now and the start moves back", async () => {
    await swim(plain);
    await app.swims.finish({ ...OK, minutes: 50 }, dayOf(0));
    const [record] = await log();
    expect(record!.finishedAt).toBe(at(0, 30).toISOString());
    expect(record!.startedAt).toBe(at(0, -20).toISOString());
    expect(record!.savedAt).toBeUndefined();
    const [last] = record!.exercises.at(-1)!.sets.slice(-1);
    expect(last!.completedAt).toBe(record!.finishedAt);
  });

  test("shorter, it keeps the start", async () => {
    await swim(plain);
    await app.swims.finish({ ...OK, minutes: 20 }, dayOf(0));
    const [record] = await log();
    expect(record!.startedAt).toBe(at(0).toISOString());
    expect(minutes(record!)).toBe(20);
  });

  test.each([
    ["a start that moves to the evening before", "2026-12-28T00:10:00", 20, 60],
    ["a finish after midnight", "2026-12-28T23:50:00", 40, 30],
    ["Finish on the next morning", "2026-12-28T20:00:00", 700, 45],
  ])("the day stays the one of Start: %s", async (_, start, passed, said) => {
    jest.setSystemTime(new Date(start));
    await save(plain);
    await app.swims.start(plain, "2026-12-28", false);
    await app.swims.tick(0, 2, "2026-12-28");
    jest.setSystemTime(Date.parse(start) + passed * 60_000);
    await app.swims.finish({ ...OK, minutes: said }, "2026-12-29");
    const [record] = await log();
    expect(record!.date).toBe("2026-12-28");
    expect(minutes(record!)).toBe(said);
    expect(Date.parse(record!.finishedAt)).toBeLessThanOrEqual(Date.now());
  });

  test.each([5, 50])("%s minutes hold all sets, in their order", async (said) => {
    const long = swimOf([part("steady", { repeats: 8, meters: 400 }), part("kick")]);
    await swim(long);
    await app.swims.finish({ ...OK, minutes: said }, dayOf(0));
    const [record] = await log();
    const times = record!.exercises.flatMap(({ sets }) =>
      sets.flatMap(({ startedAt, completedAt }) => [startedAt!, completedAt!].map(Date.parse)),
    );
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThanOrEqual(Date.parse(record!.startedAt));
    expect(times.at(-1)).toBe(Date.parse(record!.finishedAt));
    // The server adds up the minutes of the parts
    const sent = toSession(record!, () => "x", null).exercises!;
    const minutesSent = sent.reduce((sum, one) => sum + (one.duration_minutes ?? 0), 0);
    expect(minutesSent).toBeCloseTo(said);
  });

  test("a pain that was said after that time still counts once it is healed", async () => {
    await swim(plain);
    await app.swims.finish({ ...SHOULDER_HURT, minutes: 20 }, dayOf(0));
    const marks = await openMarks();
    goTo(0, 60);
    const muscles = marks.map(({ muscle }) => muscle);
    await app.body.unmark(muscles, { day: dayOf(0), at: at(0, 60).toISOString() });
    expect(await openMarks()).toHaveLength(0);
    expect(lastOver(await app.body.read(dayOf(0)), null, () => true)).not.toBeNull();
  });

  test("delete takes its pain back too", async () => {
    await swim(plain);
    const { sessionId } = await app.swims.finish({ ...SHOULDER_HURT, minutes: 20 }, dayOf(0));
    expect((await openMarks()).length).toBeGreaterThan(0);
    await app.workout.remove(sessionId);
    expect(await openMarks()).toHaveLength(0);
  });
});

test("a part that was corrected is saved so, and the routine stays as it was", async () => {
  await swim(plain);
  const shorter = (old: PoolPart): PoolPart => ({ ...old, meters: 25, intensity: 80 });
  await app.swims.correctPart(1, shorter, dayOf(0));
  const { why } = await app.swims.finish(OK, dayOf(0));
  const [record] = await log();
  expect(record!.exercises[1]!.sets.map(({ meters, rpe }) => [meters, rpe])).toEqual(
    Array(4).fill([25, 8]),
  );
  expect(why ?? null).toBeNull();
  expect((await stored()).parts).toEqual((plain as { parts: PoolPart[] }).parts);
});

test("a correction that went with its tick holds nothing back", async () => {
  await swim(plain);
  await app.swims.correctPart(1, (old) => ({ ...old, meters: 25 }), dayOf(0));
  await app.swims.tick(1, 0, dayOf(0));
  await app.swims.tick(1, 4, dayOf(0));
  await app.swims.finish(OK, dayOf(0));
  expect((await stored()).parts[1]).toMatchObject({ repeats: 5, meters: 50 });
});

/** An empty swim of these parts, every one ticked. */
async function emptySwim(parts: PoolPart[], days = 0) {
  expect(await app.swims.startEmpty(dayOf(days))).toEqual({ state: "started" });
  for (const each of parts) await app.swims.addPart(each);
  const cards = (await app.swims.running(dayOf(days)))!;
  for (const [i, card] of cards.entries()) await app.swims.tick(i, card.of, dayOf(days));
  goTo(days, 30);
}

test("an empty swim says what comes next, and Add parts offers it", async () => {
  await emptySwim([part("steady", { repeats: 4, meters: 50 })]);
  const { why } = await app.swims.finish(OK, dayOf(0));
  expect(why).toBe("You finished everything, so freestyle gets one more: 5 × 50 m, 70%.");
  expect((await app.swims.swimmer(dayOf(1))).next!.steady!.part.repeats).toBe(5);
});

test("an empty swim with a pain adds nothing", async () => {
  await emptySwim([part("steady", { repeats: 4, meters: 50 })]);
  const { why } = await app.swims.finish(SHOULDER_HURT, dayOf(0));
  expect(why).toBe("Your shoulder hurt, so the hard parts are shorter next time.");
});

test("a saved routine takes its step from an empty swim and says why", async () => {
  await save(plain);
  await emptySwim([part("steady", { repeats: 4, meters: 50 })]);
  const { why } = await app.swims.finish(OK, dayOf(0));
  expect(why).toBe(
    "You finished everything, so freestyle gets one more: 5 × 50 m, 70%. This is for Evening.",
  );
  const routine = await stored();
  expect(routine.parts.map((p) => p.repeats)).toEqual([2, 5, 4]);
  expect(routine).toMatchObject({ note: { after: JSON.stringify(routine.parts) } });
});

test("an empty swim that did less than the routine leaves it as it was", async () => {
  await save(plain);
  await emptySwim([part("steady", { repeats: 3, meters: 50 })]);
  await app.swims.finish(OK, dayOf(0));
  expect((await stored()).parts).toEqual(plain.sport === "lift" ? [] : plain.parts);
});

const sprints: Routine = {
  ...{ id: "s1", name: "Sprints", folder: null, sport: "swim", place: "team", goal: "speed" },
  parts: [part("fast", { repeats: 4, meters: 25, intensity: 100, restSeconds: 60 })],
};

test("the time of the last one is saved, and becomes the target of a speed part", async () => {
  await save(sprints);
  await app.swims.start(sprints, dayOf(0), false);
  await app.swims.tick(0, 4, dayOf(0));
  await app.swims.setTime(0, 27);
  goTo(0, 30);
  const { why } = await app.swims.finish(OK, dayOf(0));
  expect(why).toBe("Your last one took 27 seconds. Aim for that or less next time.");
  const [record] = await log();
  expect(record!.exercises[0]).toMatchObject({ last: 27 });
  expect(record!.exercises[0]).not.toHaveProperty("seconds");
  expect((await stored()).parts[0]).toMatchObject({ repeats: 4, target: { seconds: 27 } });
});

test("a speed part of a routine gets no step while the shoulder is injured", async () => {
  await save(sprints);
  await app.body.mark(["front-delts"], "hurt", { day: dayOf(0), at: at(0).toISOString() });
  await emptySwim([part("fast", { repeats: 6, meters: 25, intensity: 100 })]);
  await app.swims.finish(OK, dayOf(0));
  expect((await stored()).parts).toEqual((sprints as { parts: PoolPart[] }).parts);
});

test("two empty swims on one day give a routine one step", async () => {
  await save(plain);
  for (const repeats of [8, 9]) {
    await emptySwim([part("steady", { repeats, meters: 50 })]);
    await app.swims.finish(OK, dayOf(0));
  }
  expect((await stored()).parts[1]!.repeats).toBe(5);
  await emptySwim([part("steady", { repeats: 8, meters: 50 })], 2);
  await app.swims.finish(OK, dayOf(2));
  expect((await stored()).parts[1]!.repeats).toBe(6);
});

test("a routine that was swum today takes no step from an empty swim", async () => {
  await swim(plain);
  await app.swims.finish(OK, dayOf(0));
  const { parts } = await stored();
  await emptySwim([part("steady", { repeats: 8, meters: 50 })]);
  await app.swims.finish(OK, dayOf(0));
  expect((await stored()).parts).toEqual(parts);
});

test("of two routines the one most like the empty swim takes the step", async () => {
  const short = { ...swimOf([part("steady", { repeats: 2, meters: 50 })], "Short"), id: "a0" };
  await store.write([{ kind: "routine", id: "a0", value: short }]);
  await save(plain);
  await emptySwim([part("steady", { repeats: 4, meters: 50 })]);
  await app.swims.finish(OK, dayOf(0));
  expect((await stored()).parts[1]!.repeats).toBe(5);
  expect(await store.get("routine", "a0")).toEqual(short);
});

/** Ticks every part of the routine as it is stored now, and saves it. */
async function swimStored(minutes: number) {
  goTo(0, minutes);
  await swim(await stored());
  return app.swims.finish(OK, dayOf(0));
}

test("a routine that is swum twice on one day gets one step", async () => {
  await swim(plain);
  await app.swims.finish(OK, dayOf(0));
  const { why } = await swimStored(300);
  expect(why).toBe("You already swam today, so the routine stays the same.");
  expect((await stored()).parts.map((p) => p.repeats)).toEqual([2, 5, 4]);
});

test("a routine that got its step from an empty swim today gets no second one", async () => {
  await save(plain);
  await emptySwim([part("steady", { repeats: 4, meters: 50 })]);
  await app.swims.finish(OK, dayOf(0));
  await swimStored(300);
  expect((await stored()).parts.map((p) => p.repeats)).toEqual([2, 5, 4]);
  // The next day it goes on
  goTo(1);
  await swim(await stored(), 1);
  await app.swims.finish(OK, dayOf(1));
  expect((await stored()).parts.map((p) => p.repeats)).toEqual([2, 6, 4]);
});
