import { byId } from "../src/catalog/types";
import type { Injury, Mark } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import type { TargetSet } from "../src/core/targetTypes";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { addLog } from "../src/log";
import { liveSettings } from "../src/services/liveSettings";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { mockWorkout } from "../src/services/mockWorkout";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const LAST = "2026-12-23";
const FIVE_WEEKS_AGO = "2026-11-22";
const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  id: "r1",
  name: "Upper",
  folder: null,
  sport: "lift",
  exercises,
});
const upper = routineOf(lift(BENCH), lift(PRESS));

const at = (kg: number, ...reps: number[]): TargetSet[] =>
  reps.map((count) => ({ kg, reps: count, seconds: null }));
const at40 = at(40, 10, 9, 9);
/** One more rep on every set. */
const next40 = at(40, 11, 10, 10);

const doneSet = (set: TargetSet, setType: string | null = null): DoneSet => ({
  ...set,
  ...{ warmup: setType === "warmup", setType, meters: null, restSeconds: null },
  ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
});
const warmUp = doneSet({ kg: 20, reps: 10, seconds: null }, "warmup");

type Day = Partial<Pick<DoneExercise, "key" | "asked" | "full" | "sets">> & {
  date?: string;
  hurt?: boolean;
  routineId?: string | null;
};

/** A workout with one exercise. Left out, it is bench press at 40 kg for 10, 9 and 9. */
function workout({ date = LAST, hurt = false, routineId = "r1", ...done }: Day = {}) {
  const sets = done.sets ?? at40.map((set) => doneSet(set));
  const record: WorkoutRecord = {
    id: `workout ${date}`,
    date,
    startedAt: `${date}T10:00:00.000Z`,
    finishedAt: `${date}T11:00:00.000Z`,
    name: "Upper",
    sport: "lift",
    routineId,
    feel: "ok",
    pain: false,
    exercises: [
      {
        ...{ entryId: date, key: BENCH, name: "Bench press", supersetGroup: null },
        ...{ state: null, program: false, planned: 3, asked: at40, full: at40 },
        ...done,
        pain: hurt ? { after: 3, bar: [] } : null,
        sets,
      },
    ],
  };
  return record;
}

const from = { day: "2026-12-26", at: "2026-12-26T20:00:00.000Z" };
const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
  ...{ from, to: null },
};
const sore: Mark = { id: "chest", muscle: "chest", kind: "sore", from, to: null };

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
beforeEach(async () => {
  jest.mocked(addLog).mockClear();
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => {
  jest.restoreAllMocks();
  db.close();
});

const service = () => liveWorkout(store, liveBody(store, mockExercises()));

type Options = { injury?: Injury; mark?: Mark; asPlanned?: string[]; routine?: Routine };

async function prepare(workouts: WorkoutRecord[], options: Options = {}) {
  const { injury, mark, asPlanned = [], routine = upper } = options;
  await store.write([
    ...workouts.map((value) => ({ kind: "workout" as const, id: value.id, value })),
    ...(injury ? [{ kind: "injury" as const, id: injury.id, value: injury }] : []),
    ...(mark ? [{ kind: "mark" as const, id: mark.id, value: mark }] : []),
  ]);
  const view = await service().prepare(routine, TODAY, asPlanned);
  const itemOf = (key: string) => view.items.find((item) => item.key === key);
  return { ...view, bench: view.targets[BENCH], press: view.targets[PRESS], itemOf };
}

const WHY_HURT = "It hurt last time, so it is lighter today.";
const WHY_BREAK = "Lighter, because your last time was 5 weeks ago.";
const alsoWorks = (kg: number) =>
  `This also works your left shoulder, so do ${kg} kg today. Stop if it hurts.`;

describe("the target without anything about today", () => {
  it("is one more rep than last time, and the fewest reps without a past", async () => {
    const view = await prepare([workout()]);
    expect(view.routine).toEqual(upper);
    const why = "Last time you did 40 kg for 10, 9, 9 reps. Try one more rep on every set.";
    expect(view.bench).toEqual({ sets: next40, full: next40, why, from: "rule", pains: 0 });
    expect(view.press?.sets).toEqual(at(0, 8, 8, 8));
    expect(view.press?.full).toEqual(at(0, 8, 8, 8));
    expect(view.items.map(({ key, kind }) => [key, kind])).toEqual([
      [BENCH, "planned"],
      [PRESS, "planned"],
    ]);
    expect(view.changes).toEqual([]);
  });

  it("repeats the last set for one that is missing", async () => {
    const sets = at(40, 10, 9).map((set) => doneSet(set));
    expect((await prepare([workout({ sets })])).bench?.sets).toEqual(at40);
  });

  it("has as many sets as the routine", async () => {
    const routine = routineOf(lift(BENCH, { sets: 2 }));
    expect((await prepare([workout()], { routine })).bench?.sets).toEqual(at(40, 11, 10));
  });

  it("leaves out warm-ups and drop sets", async () => {
    const drop = doneSet({ kg: 25, reps: 12, seconds: null }, "drop set");
    const sets = [warmUp, ...at40.map((set) => doneSet(set)), drop];
    const routine = routineOf(lift(BENCH, { sets: 4 }));
    expect((await prepare([workout({ sets })], { routine })).bench?.sets).toEqual(
      at(40, 11, 10, 10, 8),
    );
  });

  it("skips a time with only a warm-up", async () => {
    const days = [workout({ date: "2026-12-20" }), workout({ sets: [warmUp] })];
    expect((await prepare(days)).bench?.sets).toEqual(next40);
  });

  it("takes the last time in this routine", async () => {
    const other = at(60, 3, 3, 3).map((set) => doneSet(set));
    const days = [
      workout({ date: "2026-12-20" }),
      workout({ sets: other, asked: at(60, 3, 3, 3), full: at(60, 3, 3, 3), routineId: "r2" }),
    ];
    expect((await prepare(days)).bench?.sets).toEqual(next40);
  });

  it("is in seconds for a plank", async () => {
    const plank = { kg: 0, reps: null, seconds: 30 };
    const { targets } = await prepare([], { routine: routineOf(lift("plank")) });
    expect(targets.plank?.sets).toEqual([plank, plank, plank]);
  });

  it("knows an own exercise by its own id", async () => {
    const own = routineExercise({
      ...{ id: "own-1", name: "My press", muscles: null },
      ...{ equipment: [], metric: "weight" },
    });
    const { targets } = await prepare([workout({ key: "own-1" })], { routine: routineOf(own) });
    expect(targets["own-1"]?.sets).toEqual(next40);
  });
});

describe("the target with an injury", () => {
  it("is lighter, or stays for what is left out", async () => {
    const view = await prepare([workout()], { injury: shoulder });
    expect(view.bench).toEqual({
      ...{ sets: at(35, 11, 10, 10), full: next40 },
      ...{ why: alsoWorks(35), from: "day", pains: 0 },
    });
    expect(view.itemOf(PRESS)?.kind).toBe("out");
    expect(view.press?.sets).toEqual(at(0, 8, 8, 8));
    expect(view.changes.map(({ key, kind }) => [key, kind])).toEqual([
      [BENCH, "light"],
      [PRESS, "out"],
    ]);
  });

  it("is the full one as planned", async () => {
    const view = await prepare([workout()], { injury: shoulder, asPlanned: [PRESS] });
    expect(view.itemOf(PRESS)?.kind).toBe("planned");
    expect(view.changes.map(({ key }) => key)).toEqual([BENCH]);
  });

  it("goes down further after two pains, everywhere it is shown", async () => {
    const days = [
      workout({ date: "2026-12-20", hurt: true }),
      workout({
        ...{ asked: at(35, 10, 9, 9), full: at40, hurt: true },
        sets: at(35, 10, 9, 9).map((set) => doneSet(set)),
      }),
    ];
    const view = await prepare(days, { injury: shoulder });
    expect(view.bench).toMatchObject({ sets: at(30, 10, 9, 9), full: at40, from: "pain" });
    expect(view.bench?.why).toBe(alsoWorks(30));
    expect(view.itemOf(BENCH)).toMatchObject({
      ...{ kind: "light", sets: at(30, 10, 9, 9), why: alsoWorks(30) },
    });
    expect(view.changes[0]).toMatchObject({ key: BENCH, kind: "light", why: alsoWorks(30) });
  });
});

describe("the target after a pain", () => {
  it.each([
    ["alone", null],
    ["in a superset", 1],
  ])("is lighter and among the changes, %s", async (_name, supersetGroup) => {
    const routine = routineOf(lift(BENCH, { supersetGroup }), lift(PRESS, { supersetGroup }));
    const view = await prepare([workout({ hurt: true })], { routine });
    expect(view.bench).toEqual({
      ...{ sets: at(35, 10, 9, 9), full: at40, why: WHY_HURT, from: "pain", pains: 1 },
    });
    expect(view.itemOf(BENCH)?.kind).toBe("planned");
    expect(view.changes).toEqual([
      { key: BENCH, name: lift(BENCH).name, kind: "light", why: WHY_HURT },
    ]);
  });

  it("is lighter as planned too", async () => {
    const view = await prepare([workout({ hurt: true })], { asPlanned: [BENCH] });
    expect(view.bench?.sets).toEqual(at(35, 10, 9, 9));
  });

  it("goes down once with an injury", async () => {
    const view = await prepare([workout({ hurt: true })], { injury: shoulder });
    expect(view.bench).toMatchObject({ sets: at(35, 10, 9, 9), full: at40 });
  });

  it("is lighter and not only the same when the chest is sore", async () => {
    const view = await prepare([workout({ hurt: true })], { mark: sore });
    expect(view.itemOf(BENCH)?.kind).toBe("hold");
    expect(view.bench?.sets).toEqual(at(35, 10, 9, 9));
    expect(view.changes).toEqual([
      { key: BENCH, name: lift(BENCH).name, kind: "light", why: WHY_HURT },
    ]);
  });
});

it("doesn't go up while the chest is sore", async () => {
  const view = await prepare([workout()], { mark: sore });
  const why = "Your chest is sore, so we don’t add weight today.";
  expect(view.bench).toEqual({ sets: at40, full: next40, why, from: "day", pains: 0 });
  expect(view.changes).toEqual([{ key: BENCH, name: lift(BENCH).name, kind: "hold", why }]);
});

it("says nothing about adding weight when the next weight isn't suggested", async () => {
  await liveSettings(store).setTraining({ suggest: false });
  const view = await prepare([workout()], { mark: sore });
  expect(view.itemOf(BENCH)).toMatchObject({ kind: "hold", why: "" });
  expect(view.bench).toMatchObject({ sets: at40, why: "" });
  expect(view.changes).toEqual([]);
});

it("keeps the help for a first time on a sore day", async () => {
  const view = await prepare([], { mark: sore });
  expect(view.bench?.why).toMatch(/^This is your first time/);
  expect(view.changes).toEqual([]);
});

it("says nothing about a target that stays after a first time with a set left", async () => {
  const sets = at(40, 10, 10).map((set) => doneSet(set));
  const view = await prepare([workout({ sets, asked: at(0, 8, 8, 8), full: at(0, 8, 8, 8) })]);
  expect(view.bench?.why).not.toMatch(/stays the same/);
});

it("repeats exactly the sets that were chosen", async () => {
  const two = at(40, 7, 8);
  await store.write([
    { kind: "hold", id: BENCH, value: { sets: two, reason: "repeat", planned: 3 } },
  ]);
  expect((await prepare([])).bench?.sets).toEqual(two);
});

describe("the target after a long break", () => {
  const before = workout({ date: FIVE_WEEKS_AGO });

  it("is lighter and among the changes", async () => {
    const view = await prepare([before]);
    expect(view.bench).toMatchObject({
      ...{ sets: at(27.5, 11, 10, 10), full: next40, why: WHY_BREAK, from: "light" },
    });
    expect(view.itemOf(BENCH)?.kind).toBe("planned");
    expect(view.changes).toEqual([
      { key: BENCH, name: lift(BENCH).name, kind: "light", why: WHY_BREAK },
    ]);
  });

  it("is the full one as planned", async () => {
    const view = await prepare([before], { asPlanned: [BENCH] });
    expect(view.bench?.sets).toEqual(next40);
    expect(view.changes).toEqual([]);
  });

  it("goes down once with an injury", async () => {
    const view = await prepare([before], { injury: shoulder });
    expect(view.bench).toMatchObject({ sets: at(27.5, 11, 10, 10), full: next40 });
    expect(view.bench?.why).toBe(alsoWorks(27.5));
    expect(view.changes[0]?.why).toBe(alsoWorks(27.5));
  });

  it("keeps the full one after the first lighter day", async () => {
    const lighter = at(27.5, 10, 9, 9);
    const back = workout({ asked: lighter, full: at40, sets: lighter.map((set) => doneSet(set)) });
    const view = await prepare([before, back]);
    expect(view.bench).toMatchObject({
      ...{ sets: at(27.5, 11, 10, 10), full: next40, from: "light" },
    });
  });
});

describe("prepare", () => {
  it("reads the workouts once and writes nothing", async () => {
    await prepare([workout()]);
    const rows = await store.rows();
    const list = jest.spyOn(store, "list");
    await service().prepare(upper, TODAY, []);
    expect(list.mock.calls.filter(([kind]) => kind === "workout")).toHaveLength(1);
    expect(await store.rows()).toEqual(rows);
  });

  it("leaves out a workout that it can't read, and logs it", async () => {
    await store.write([{ kind: "workout", id: "broken", value: { id: "broken", date: LAST } }]);
    expect((await prepare([workout()])).bench?.sets).toEqual(next40);
    expect(addLog).toHaveBeenCalledWith("[Lifting] Could not read workout broken", "ERROR");
  });

  it.each([
    ["the sets that were asked for", { asked: undefined }],
    ["a full target", { full: {} }],
    ["a weight", { sets: [{ ...doneSet({ kg: 40, reps: 10, seconds: null }), kg: undefined }] }],
  ])("leaves out a workout without %s, also after a pain", async (_name, broken) => {
    const hurt = workout({ date: "2026-12-20", hurt: true });
    const view = await prepare([hurt, workout(broken as unknown as Day)]);
    expect(view.bench).toMatchObject({ sets: at(35, 10, 9, 9), full: at40, from: "pain" });
    expect(addLog).toHaveBeenCalledWith(
      `[Lifting] Could not read workout workout ${LAST}`,
      "ERROR",
    );
  });

  it("throws for a swim", async () => {
    const swim: Routine = { id: "s", name: "Swim", folder: null, sport: "swim", parts: [] };
    await expect(service().prepare(swim, TODAY, [])).rejects.toThrow("swim");
  });

  it("is the same in the mock", async () => {
    const { targets } = await mockWorkout().prepare(upper, TODAY, []);
    expect(targets[BENCH]?.sets).toEqual(at(0, 8, 8, 8));
  });
});

describe("a weight to repeat, after a workout from elsewhere", () => {
  const at100 = at(100, 8, 8, 8);
  const full = { sets: at100.map((set) => doneSet(set)), asked: at100, full: at100 };
  const here = workout({ date: "2026-12-20", ...full });
  /** Made on the web, so it asked for nothing. */
  const there = (changes: Day = {}) => workout({ asked: null, full: null, ...changes });
  const moved = (record: WorkoutRecord, time: string): WorkoutRecord => ({
    ...record,
    id: `${record.id} ${time}`,
    startedAt: `${record.date}T${time}:00.000Z`,
    finishedAt: `${record.date}T${time}:30.000Z`,
  });

  /** As a finish on this phone leaves them: the repeat, and the snapshot that knows the workout. */
  const repeatLeftBy = ({ id, finishedAt }: WorkoutRecord) =>
    store.write([
      { kind: "hold", id: BENCH, value: { sets: at100, reason: "repeat" } },
      {
        ...{ kind: "snapshot" as const, id },
        value: {
          ...{ sessionId: id, finishedAt, holds: { [BENCH]: null } },
          ...{ marks: { opened: [], closed: [] }, choice: null, parts: null },
        },
      },
    ]);
  const kgs = async (workouts: WorkoutRecord[]) =>
    (await prepare(workouts)).bench?.sets.map(({ kg }) => kg);

  beforeEach(() => repeatLeftBy(here));

  it("is over once a newer one did the exercise, and the history decides", async () => {
    const view = await prepare([here, there()]);
    expect(view.bench).toMatchObject({ sets: next40, full: next40, from: "rule" });
  });

  it("stays while the workout that left it is the newest", async () => {
    expect(await kgs([here])).toEqual([100, 100, 100]);
  });

  it("is over after a later one of the same day, and stays after an earlier one", async () => {
    const earlier = moved(there({ date: here.date }), "08:00");
    expect(await kgs([here, earlier])).toEqual([100, 100, 100]);
    const later = moved(there({ date: here.date }), "18:00");
    expect(await kgs([later])).toEqual([40, 40, 40]);
  });

  it("starts from the newer one also when it isn't of this routine", async () => {
    const view = await prepare([here, there({ routineId: null })]);
    expect(view.bench).toMatchObject({ sets: next40, full: next40 });
  });

  it("keeps the routine's own history when a newer one elsewhere was heavier", async () => {
    const heavy = there({ routineId: null, sets: at(120, 8, 8, 8).map((set) => doneSet(set)) });
    expect(await kgs([here, heavy])).toEqual([100, 100, 100]);
  });

  it("stays after one that began during it and finished first", async () => {
    const during = moved(there({ date: here.date }), "10:30");
    expect((await prepare([here, during])).bench).toMatchObject({ sets: at100, from: "hold" });
  });

  it("stays after a newer one with warm-ups only", async () => {
    expect(await kgs([here, there({ sets: [warmUp] })])).toEqual([100, 100, 100]);
  });

  it("is there again when the newer one is deleted", async () => {
    const newer = there();
    expect(await kgs([here, newer])).toEqual([40, 40, 40]);
    await store.write([{ kind: "workout", id: newer.id, value: null }]);
    expect(await kgs([])).toEqual([100, 100, 100]);
  });

  it("stays when an older one comes in later", async () => {
    expect(await kgs([here, there({ date: "2026-12-13" })])).toEqual([100, 100, 100]);
  });

  it("stays when its own workout was corrected", async () => {
    // As a correction does it: new sets, and what was asked for on this phone stays
    const { sets } = there({ date: here.date }).exercises[0]!;
    const corrected = { ...here, exercises: here.exercises.map((e) => ({ ...e, sets })) };
    expect(await kgs([corrected])).toEqual([100, 100, 100]);
  });

  it("gives the cap of a pain in the newer one", async () => {
    const view = await prepare([here, there({ hurt: true })]);
    expect(view.bench).toMatchObject({ sets: at(35, 9, 9, 9), from: "pain" });
  });
});
