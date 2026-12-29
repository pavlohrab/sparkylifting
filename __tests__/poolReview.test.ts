/** Whole pool trainings with the real services: water polo, a hurt shoulder and a 50 m pool. */
import { savedParts, changedSwim, swimParts } from "../src/core/pastSwims";
import { rowsNow, type StageNow } from "../src/core/allowed";
import { NO_BODY } from "../src/core/body";
import { doseText } from "../src/core/swim";
import { PARTS, partText, type SwimLevel } from "../src/core/poolParts";
import { asShown, publicForm } from "../src/core/poolPlace";
import { READY, readyRoutine } from "../src/core/poolReady";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import type { PoolRoutine } from "../src/core/routineTypes";
import { cardsOf, ticked } from "../src/core/swimCards";
import { metersSwum, type Swimmer, swimNow, type SwimPlan } from "../src/core/swimNow";
import type { FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import type { WayBack } from "../src/core/longBreak";
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { liveSwims } from "../src/services/liveSwims";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { merge, snapshotOf } from "../src/sync/mergeWorkout";
import { lengthsText } from "../src/screens/poolWords";
import { summaryOf } from "../src/core/saved";
import { createRawTestDb } from "./helpers/testDb";
import { withSets } from "./helpers/savedRows";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const NOW = `${TODAY}T10:00:00.000Z`;
const LEVELS: SwimLevel[] = [25, 50, 100, 200, 400];
const OK: FinishAnswers = { feel: "ok", hurt: "no", repeat: [] };
const alarm = { set: jest.fn(async () => {}), exact: jest.fn(), openExactSettings: jest.fn() };
const usual = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
let app: ReturnType<typeof services>;
function services() {
  const body = liveBody(store, mockExercises());
  const workout = liveWorkout(store, body, alarm);
  const history = liveHistory(store, mockExercises());
  return { body, workout, history, swims: liveSwims(store, body, workout) };
}
beforeEach(async () => {
  jest.useFakeTimers({ now: Date.parse(NOW), doNotFake: ["nextTick", "setImmediate"] });
  db = createRawTestDb();
  store = await openStore(db);
  app = services();
  await app.swims.set({ level: 400, pace: 120 });
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});
const cards = async () => (await app.swims.running(TODAY))!;
const finish = async (answers = OK) => {
  jest.setSystemTime(Date.parse(NOW) + 40 * 60_000);
  const { sessionId, why } = await app.swims.finish(answers, TODAY);
  return { why, record: (await app.history.workout(sessionId))! };
};
const saved = async () => (await store.get<PoolRoutine>("routine", "r"))!;
const begin = async (routine: PoolRoutine, easy = false) => {
  await store.write([{ kind: "routine", id: "r", value: routine }]);
  return app.swims.start(routine, TODAY, easy);
};
const routineOf = (parts: PoolPart[], more: Partial<PoolRoutine> = {}): PoolRoutine => ({
  ...{ id: "r", name: "Evening", folder: null, sport: "swim", place: "team", parts, ...more },
});

describe("water polo", () => {
  test("an empty training with parts of water polo is one, from the ticks to Workouts", async () => {
    await app.swims.startEmpty(TODAY);
    await app.swims.addPart(usual("egg"));
    await app.swims.addPart(usual("pass"));
    await app.swims.addPart(usual("dribble"));
    const { of } = (await cards())[0]!;
    await app.swims.tick(0, of, TODAY);
    // One more than planned, and one taken away
    await app.swims.tick(0, (n) => n + 1, TODAY);
    expect((await cards())[0]).toMatchObject({ ticked: of + 1, of: of + 1 });
    await app.swims.tick(0, (n) => n - 1, TODAY);
    await app.swims.changePart(1, (part) => ({ ...part, intensity: 60 }));
    await app.swims.tick(1, 2, TODAY);
    const { record } = await finish();
    expect(record.sport).toBe("polo");
    expect(record.exercises.map(({ key, sets }) => [key, sets.length])).toEqual([
      ["pool:egg:polo", of],
      ["pool:pass:polo", 2],
      ["pool:dribble:polo", 0],
    ]);
    // The forgotten one is filled in afterwards, in one write that is the same when it is repeated
    const parts = savedParts(record.exercises);
    const next = parts.map((part) =>
      part.rows[0]!.part.part === "dribble" ? withSets(part, 2, { intensity: 80 }) : part,
    );
    await app.history.changeSwim(record.id, next);
    const after = (await app.history.workout(record.id))!;
    expect(after.exercises.map(({ sets }) => sets.length)).toEqual([of, 2, 2]);
    expect(after.exercises.slice(0, 2)).toEqual(record.exercises.slice(0, 2));
    expect(after.exercises[2]!.sets[0]).toMatchObject({ rpe: 8, meters: 25 });
    expect(after.kcal!).toBeGreaterThan(record.kcal!);
    await app.history.changeSwim(record.id, next);
    expect(await app.history.workout(record.id)).toEqual(after);
  });

  test.each(["ready-made", "mixed"])(
    "%s: all of it done makes the next one longer",
    async (kind) => {
      const ready = READY.find(({ sport, place }) => sport === "polo" && place === "team")!;
      const routine =
        kind === "mixed"
          ? routineOf([usual("easy"), usual("steady"), usual("egg")])
          : { ...readyRoutine(ready, 400, "r", "") };
      expect(await begin(routine)).toEqual({ state: "started" });
      for (const [i, { of }] of (await cards()).entries()) await app.swims.tick(i, of, TODAY);
      const { record, why } = await finish();
      expect(record.sport).toBe("polo");
      expect(record.exercises.every(({ sets, planned }) => sets.length === planned)).toBe(true);
      expect(why).toContain("You finished everything");
      expect((await saved()).parts).not.toEqual(routine.parts);
    },
  );

  test("only the easy parts of water polo leave the routine as it is", async () => {
    const routine = routineOf([usual("easy"), usual("egg"), usual("jump")], { sport: "polo" });
    expect(await begin(routine, true)).toEqual({ state: "started" });
    const list = await cards();
    expect(list.map(({ now }) => now?.part)).toEqual(["easy", "egg", undefined]);
    for (const [i, { of }] of list.entries()) if (of) await app.swims.tick(i, of, TODAY);
    const { record } = await finish();
    expect(record.exercises.map(({ key }) => key)).toEqual(["pool:easy:polo", "pool:egg:polo"]);
    expect((await saved()).parts).toEqual(routine.parts);
  });
});

test("a left shoulder that hurts in the water lightens the open parts and the next training", async () => {
  const routine = routineOf([usual("easy"), usual("steady"), usual("fly"), usual("pass")]);
  await begin(routine);
  await app.swims.tick(0, (await cards())[0]!.of, TODAY);
  await app.swims.tick(1, 1, TODAY);
  const { saved: isSaved } = await app.workout.hurts("", "shoulder", TODAY, () => {});
  expect(isSaved).toBe(true);
  const after = await cards();
  expect(after[1]!.ticked).toBe(1);
  expect(after[2]!.now?.part).not.toBe("fly");
  const { record, why } = await finish();
  expect(record.pain).toBe(true);
  expect(why).toBe("Your shoulder hurt, so the hard parts are shorter next time.");
  const next = await app.swims.show(
    {
      parts: (await saved()).parts,
      place: "team",
      noCornerFrom: null,
      asPlanned: [],
      accepted: {},
    },
    TODAY,
  );
  expect(next.some(({ now }) => now?.part === "fly" || now?.part === "pass")).toBe(false);
});

test("no text on how to do a part says easy", () => {
  for (const { id, usual: part } of Object.values(PARTS)) {
    for (const how of [partText(part).how, publicForm(part, 25, 400).how]) {
      expect([id, how]).toEqual([id, expect.not.stringMatching(/\beasy\b|talk/i)]);
    }
  }
});

test("a repeat that ends halfway says so, only in a long pool", () => {
  const part = usual("steady", { repeats: 1, meters: 25 });
  expect(lengthsText(part, 50)).toBe("This doesn’t end at a wall in your pool.");
  expect(lengthsText(part, 25)).toBe("1 length");
  expect(lengthsText({ ...part, meters: 100 }, 50)).toBe("2 lengths");
});

describe("a 50 m pool", () => {
  const plan = (parts: PoolPart[], place: "team" | "alone"): SwimPlan => ({
    ...{ parts, place, noBall: false, easy: false, noCornerFrom: null },
    ...{ asPlanned: [], accepted: {}, done: {} },
  });
  const from = { day: TODAY, at: NOW };
  const swimmer = (more: Partial<Swimmer>): Swimmer => ({
    ...{ body: NO_BODY, comeback: null, rows: rowsNow(null, [], NO_BODY), level: 400 },
    ...{ pace: 118, poolMeters: 50, ...more },
  });
  const limited = (): Partial<Swimmer>[] => [
    { back: { part: 0.5, weeksAway: 4, tooHard: false } as WayBack },
    { back: { part: 0.5, weeksAway: 14, tooHard: false } as WayBack },
    ...(["shoulder", "knee", "back", "head"] as const).flatMap((area) =>
      ([null, 1, 2, 3, 4, 5] as const).map((stage) => {
        const injury = { id: "i", area, side: "left" as const, cleared: null, from, to: null };
        const body = { ...NO_BODY, injuries: [injury] };
        const comeback: StageNow | null = stage && {
          ...{ area, side: "left" as const, stage, throwStep: 0, goodThrowDays: 0, slowly: false },
        };
        return { body, comeback, rows: rowsNow(comeback, [], body) };
      }),
    ),
  ];

  test("with a break or an injury no ready-made training has more meters than at 25 m", () => {
    const total = (p: SwimPlan, state: Swimmer) =>
      metersSwum(
        swimNow(p, state).flatMap(({ now }) => now ?? []),
        118,
      ).meters;
    for (const ready of READY) {
      for (const level of LEVELS) {
        const p = plan(readyRoutine(ready, level, "x", "").parts, ready.place);
        for (const limit of limited()) {
          const state = swimmer({ ...limit, level });
          expect(total(p, state)).toBeLessThanOrEqual(total(p, { ...state, poolMeters: 25 }));
        }
      }
    }
  });

  test("who swims 25 m gets no 50 m sprint, and one sprint doesn't become twice as long", () => {
    const sprint = usual("sprint", { repeats: 6 });
    expect(publicForm(sprint, 50, 25).part).toMatchObject({ repeats: 6, meters: 25 });
    expect(publicForm({ ...sprint, repeats: 1 }, 50, 400).part).toMatchObject({ meters: 25 });
    const [row] = swimNow(plan([sprint], "alone"), swimmer({ level: 25 }));
    expect(row!.how).not.toContain("other side");
    expect(row!.how).toContain("swim slowly to 25 m");
  });

  test("a change by hand starts from what is on the screen", () => {
    for (const id of ["sprint", "turn"] as const) {
      const shown = publicForm(usual(id), 50, 400).part.repeats;
      const start = asShown(usual(id), "alone", 50, 400);
      expect(start.repeats).toBe(shown);
      const more = publicForm({ ...start, repeats: shown + 1 }, 50, 400).part;
      expect(more.repeats).toBe(shown + 1);
    }
  });

  test.each([
    [25, 50],
    [50, 25],
  ])("a part that was begun at %i m can be finished after the change to %i m", (was, now) => {
    const p = plan([usual("steady", { repeats: 6, meters: 25 })], "team");
    const begun = cardsOf(p, swimmer({ poolMeters: was }));
    const { of } = begun[0]!;
    const [card] = cardsOf(ticked(p, begun, 0, 1), swimmer({ poolMeters: now }));
    expect(card).toMatchObject({ ticked: 1, of });
  });

  test("the next training is named as this pool shows it", async () => {
    await app.swims.set({ poolMeters: 50 });
    await begin(
      routineOf([usual("easy", { meters: 50 }), usual("steady", { repeats: 4, meters: 25 })]),
    );
    for (const [i, { of }] of (await cards()).entries()) await app.swims.tick(i, of, TODAY);
    const { why } = await finish();
    const { parts } = await saved();
    expect(parts[1]).toMatchObject({ repeats: 3, meters: 50 });
    expect(why).toContain(doseText(parts[1]!));
  });
});

test("a change on the web keeps the parts without a tick", async () => {
  await begin(routineOf([usual("easy"), usual("steady")]));
  await app.swims.tick(0, (await cards())[0]!.of, TODAY);
  const { record } = await finish();
  const there = snapshotOf(record);
  const theirs = { ...there, name: "Morning", exercises: [record.exercises[0]!] };
  for (const base of [there, theirs]) {
    const merged = merge(record, theirs, { ...base, name: "Evening" }, []);
    expect(merged.name).toBe("Morning");
    expect(merged.exercises).toEqual(record.exercises);
  }
});

test("Workouts and Progress estimate what was swum by time, as Saved does", async () => {
  await begin(routineOf([usual("easy"), usual("four")]));
  for (const [i, { of }] of (await cards()).entries()) await app.swims.tick(i, of, TODAY);
  const { record } = await finish();
  const { meters } = metersSwum(swimParts(record.exercises), 120);
  const { entries, numbers } = await app.history.past(1, TODAY);
  expect(summaryOf(record, "", 120).big).toMatchObject({ value: meters, isAbout: true });
  expect(entries[0]).toMatchObject({ meters, isAbout: true });
  expect(numbers.weeks.at(-1)!.meters).toBe(meters);
});

test("a part taken to 0 and filled in again is what it was", () => {
  const set = { kg: 0, reps: null, seconds: null, meters: 50, warmup: false, setType: null };
  const part = (key: string) => ({
    ...{ entryId: key, key, name: "", supersetGroup: null, pain: null, state: null },
    ...{ program: false, planned: 2, asked: null, full: null },
    sets: [1, 2].map(() => ({
      ...{ ...set, restSeconds: 20, rir: null, rpe: 7, startedAt: NOW, completedAt: NOW },
    })),
  });
  const w: WorkoutRecord = {
    ...{ id: "w", date: TODAY, startedAt: NOW, finishedAt: NOW, name: "Evening", sport: "swim" },
    ...{ routineId: null, feel: null, pain: false, kcal: 100 },
    exercises: [part("pool:steady"), part("pool:back")],
  };
  const [first, second] = savedParts(w.exercises);
  const without = changedSwim(w, [first!, withSets(second!, 0)]);
  const parts = savedParts(without.exercises);
  const again = changedSwim(without, [parts[0]!, withSets(parts[1]!, 2)]);
  expect(swimParts(again.exercises)).toEqual(swimParts(w.exercises));
});

test("a longer time of a part makes a finished swim as long", () => {
  const set = { kg: 0, reps: null, seconds: null, meters: 100, warmup: false, setType: null };
  const steady = {
    ...{ entryId: "a", key: "pool:steady", name: "", supersetGroup: null, pain: null, state: null },
    ...{ program: false, planned: 1, asked: null, full: null, seconds: 300 },
    sets: [{ ...set, restSeconds: 20, rir: null, rpe: 7, startedAt: null, completedAt: NOW }],
  };
  const startedAt = new Date(Date.parse(NOW) - 300_000).toISOString();
  const w: WorkoutRecord = {
    ...{ id: "w", date: TODAY, startedAt, finishedAt: NOW, name: "Pool", sport: "swim" },
    ...{ routineId: null, feel: null, pain: false, kcal: 0 },
    exercises: [steady],
  };
  const [part] = savedParts(w.exercises);
  const took = (seconds: number) => {
    const next = changedSwim(w, [{ ...part!, seconds }]);
    return (Date.parse(next.finishedAt) - Date.parse(next.startedAt)) / 1000;
  };
  expect(took(360)).toBe(360);
  expect(took(240)).toBe(300);
});
