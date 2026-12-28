import { byId } from "../src/catalog/types";
import type { Injury } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import type { LiveExercise } from "../src/core/running";
import type { LoggedSet, TargetSet } from "../src/core/targetTypes";
import type { DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Running } from "../src/services/workoutTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});
const upper = routineOf(lift(BENCH), lift(PRESS));

const at = (kg: number, ...reps: number[]): TargetSet[] =>
  reps.map((count) => ({ kg, reps: count, seconds: null }));
const at40 = at(40, 10, 9, 9);
/** One more rep on every set. */
const next40 = at(40, 11, 10, 10);
const logged = (sets: TargetSet[]): LoggedSet[] => sets.map((set) => ({ ...set, warmup: false }));

const doneSet = (set: TargetSet, warmup = false): DoneSet => ({
  ...set,
  ...{ warmup, setType: warmup ? "warmup" : null, meters: null, restSeconds: null },
  ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
});

type Day = { sets?: DoneSet[]; asked?: TargetSet[]; key?: string };

/** Left out, it is bench press at 40 kg for 10, 9 and 9. */
function workout(date: string, { sets, asked = at40, key = BENCH }: Day = {}): WorkoutRecord {
  return {
    ...{ id: `workout ${date}`, date, name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    ...{ feel: "ok", pain: false },
    exercises: [
      {
        ...{ entryId: date, key, name: "Bench press", supersetGroup: null, pain: null },
        ...{ state: null, program: false, planned: 3, asked, full: at40 },
        sets: sets ?? at40.map((set) => doneSet(set)),
      },
    ],
  };
}

const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
  ...{ from: { day: "2026-12-26", at: "2026-12-26T20:00:00.000Z" }, to: null },
};

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
const alarm = { set: jest.fn(), exact: jest.fn(), openExactSettings: jest.fn() };
const fetched = jest.fn();
const realFetch = global.fetch;

const service = () => liveWorkout(store, liveBody(store, mockExercises()), alarm);
const save = (value: WorkoutRecord) => store.write([{ kind: "workout", id: value.id, value }]);
const injure = () => store.write([{ kind: "injury", id: shoulder.id, value: shoulder }]);
const savedRow = () => store.get<Running>("running", "current");

beforeEach(async () => {
  jest.clearAllMocks();
  global.fetch = fetched;
  db = createRawTestDb();
  store = await openStore(db);
  await save(workout("2026-12-23"));
});
afterEach(() => {
  jest.restoreAllMocks();
  db.close();
  global.fetch = realFetch;
  expect(fetched).not.toHaveBeenCalled();
});

async function started(routine = upper, asPlanned: string[] = []) {
  const lifting = service();
  expect(await lifting.start(routine, TODAY, asPlanned)).toEqual({ state: "started" });
  const running = lifting.running();
  if (!running) throw new Error("Nothing is running");
  return { ...running, lifting, exercises: running.session.exercises };
}
const targetsOf = (e?: LiveExercise) =>
  e?.sets.map(({ kg, reps, seconds }) => ({ kg, reps, seconds }));

describe("what starts", () => {
  it("is every exercise with its target, and all sets are open", async () => {
    const { exercises, session } = await started();
    expect(exercises.map(({ key }) => key)).toEqual([BENCH, PRESS]);
    expect(targetsOf(exercises[0])).toEqual(next40);
    // 0 because no weight is known yet
    expect(targetsOf(exercises[1])).toEqual(at(0, 8, 8, 8));
    const sets = exercises.flatMap((e) => e.sets);
    expect(sets.every(({ completedAt, warmup }) => completedAt === null && !warmup)).toBe(true);
    expect(exercises[0]?.sets[0]?.restSeconds).toBe(lift(BENCH).restSeconds);
    const ids = [session.id, ...exercises.map((e) => e.entryId), ...sets.map(({ id }) => id)];
    expect(new Set(ids).size).toBe(9);
    expect(session.rest).toBeNull();
  });

  it("is lighter with an injury, without what is left out", async () => {
    await injure();
    const { exercises, states, day } = await started();
    expect(exercises.map(({ key }) => key)).toEqual([BENCH]);
    expect(targetsOf(exercises[0])).toEqual(at(35, 11, 10, 10));
    expect(states[BENCH]).toBe("injury");
    expect(day.targets[BENCH]?.full).toEqual(next40);
  });

  it("has what is done as planned", async () => {
    await injure();
    const { exercises, asPlanned } = await started(upper, [PRESS]);
    expect(exercises.map(({ key }) => key)).toEqual([BENCH, PRESS]);
    expect(targetsOf(exercises[0])).toEqual(at(35, 11, 10, 10));
    expect(targetsOf(exercises[1])).toEqual(at(0, 8, 8, 8));
    expect(asPlanned).toEqual([PRESS]);
  });

  it("has no superset when the partner is out", async () => {
    const pair = routineOf(lift(BENCH, { supersetGroup: 1 }), lift(PRESS, { supersetGroup: 1 }));
    expect((await started(pair)).exercises.map((e) => e.supersetGroup)).toEqual([1, 1]);
    await service().discard();
    await injure();
    const { exercises } = await started(pair);
    expect(exercises.map((e) => [e.key, e.supersetGroup])).toEqual([[BENCH, null]]);
  });

  it("is nothing when everything is left out", async () => {
    await injure();
    const lifting = service();
    const result = await lifting.start(routineOf(lift(PRESS)), TODAY, []);
    expect(result).toMatchObject({ state: "left-out", items: [{ key: PRESS, kind: "out" }] });
    expect(lifting.running()).toBeNull();
    expect(await store.row("running", "current")).toBeNull();
  });

  it("can be an empty workout", async () => {
    expect((await started(routineOf())).exercises).toEqual([]);
  });

  it("has an own exercise by its own id", async () => {
    const own = routineExercise({
      ...{ id: "own-1", name: "My press", muscles: null, equipment: [], metric: "weight" },
    });
    const { exercises, states } = await started(routineOf(own));
    expect(exercises[0]).toMatchObject({ key: "own-1", name: "My press" });
    expect(states).toEqual({ "own-1": null });
  });

  it("is in seconds for a plank", async () => {
    const { exercises } = await started(routineOf(lift("plank")));
    expect(exercises[0]?.timed).toBe(true);
    expect(targetsOf(exercises[0])?.[0]).toEqual({ kg: 0, reps: null, seconds: 30 });
  });

  it("is not a swim", async () => {
    const swim: Routine = { id: "s", name: "Swim", folder: null, sport: "swim", parts: [] };
    await expect(service().start(swim, TODAY, [])).rejects.toThrow("swim");
    expect(await savedRow()).toBeNull();
  });
});

describe("the sets of last time", () => {
  it("are what was done, and empty without a past", async () => {
    const { exercises } = await started();
    expect(exercises[0]?.last).toEqual(logged(at40));
    expect(exercises[1]?.last).toEqual([]);
  });

  it("are those of a lighter day too, without its warm-up", async () => {
    const lighter = at(35, 10, 9, 9);
    const sets = [
      doneSet({ kg: 20, reps: 10, seconds: null }, true),
      ...lighter.map((s) => doneSet(s)),
    ];
    await save(workout("2026-12-25", { asked: lighter, sets }));
    const { exercises } = await started();
    expect(exercises[0]?.last).toEqual(logged(lighter));
    expect(targetsOf(exercises[0])).toEqual(next40);
  });
});

describe("the row", () => {
  it("is the same as the running workout", async () => {
    const before = Date.now();
    const { lifting, session, day, hurt } = await started(upper, [PRESS]);
    const row = await savedRow();
    expect(row).toEqual(lifting.running());
    expect(row).toMatchObject({ sport: "lift", asPlanned: [PRESS], session: { name: "Upper" } });
    expect(Date.parse(session.startedAt)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(session.startedAt)).toBeLessThanOrEqual(Date.now());
    expect(day).toEqual(await lifting.prepare(upper, TODAY, [PRESS]));
    expect(hurt).toEqual([]);
  });

  it("knows a saved routine and how many sets it has", async () => {
    await store.write([{ kind: "routine", id: "r1", value: upper }]);
    const shorter = routineOf(lift(BENCH, { sets: 2 }), lift("plank", { sets: 1 }));
    const { routineId, planned, exercises } = await started(shorter);
    expect(routineId).toBe("r1");
    expect(exercises[0]?.sets).toHaveLength(2);
    expect(planned).toMatchObject({ [BENCH]: 3, plank: 1 });
  });

  it("has no routine when it isn't saved", async () => {
    const { routineId, planned } = await started(routineOf(lift(BENCH, { sets: 2 })));
    expect(routineId).toBeNull();
    expect(planned).toEqual({ [BENCH]: 2 });
  });

  it("doesn't change with the routine that was given", async () => {
    const given = structuredClone(upper);
    const { lifting } = await started(given);
    given.name = "Other";
    expect(lifting.running()?.day.routine.name).toBe("Upper");
  });
});

describe("a second start", () => {
  const second = { ...upper, id: "r2", name: "Other" };

  it("gives the name of the first and changes nothing", async () => {
    const { lifting } = await started();
    const first = lifting.running();
    expect(await lifting.start(second, TODAY, [])).toEqual({ state: "running", name: "Upper" });
    expect(lifting.running()).toBe(first);
    expect(await savedRow()).toEqual(first);
  });

  it("makes one workout of two quick taps", async () => {
    const lifting = service();
    const taps = [lifting.start(upper, TODAY, []), lifting.start(second, TODAY, [])];
    expect(await Promise.all(taps)).toEqual([
      { state: "started" },
      { state: "running", name: "Upper" },
    ]);
    expect((await store.row("running", "current"))?.change).toBe(1);
  });

  it("finds the workout of an app that was stopped", async () => {
    await started();
    const saved = await savedRow();
    const lifting = service();
    expect(await lifting.start(second, TODAY, [])).toEqual({ state: "running", name: "Upper" });
    expect(await savedRow()).toEqual(saved);
    expect(lifting.running()).toEqual(saved);
  });
});

describe("a write that fails", () => {
  it("starts nothing, and the next tap can start", async () => {
    const lifting = service();
    jest.spyOn(store, "write").mockRejectedValueOnce(new Error("disk full"));
    await expect(lifting.start(upper, TODAY, [])).rejects.toThrow("disk full");
    expect(lifting.running()).toBeNull();
    expect(await savedRow()).toBeNull();
    expect(await lifting.start(upper, TODAY, [])).toEqual({ state: "started" });
  });

  it("starts when the row was saved all the same", async () => {
    const write = store.write;
    jest.spyOn(store, "write").mockImplementationOnce(async (changes) => {
      await write(changes);
      throw new Error("after the commit");
    });
    const { lifting } = await started();
    expect(await savedRow()).toEqual(lifting.running());
  });

  it("keeps the workout that couldn't be discarded", async () => {
    const { lifting } = await started();
    jest.spyOn(store, "write").mockRejectedValueOnce(new Error("disk full"));
    await expect(lifting.discard()).rejects.toThrow("disk full");
    expect(lifting.running()).toEqual(await savedRow());
    expect(alarm.set).not.toHaveBeenCalled();
  });
});

describe("discard", () => {
  it("leaves no running workout and cancels the notification", async () => {
    const { lifting } = await started();
    await lifting.discard();
    expect(lifting.running()).toBeNull();
    expect(await savedRow()).toBeNull();
    expect(alarm.set.mock.calls).toEqual([[null]]);
    expect(await lifting.start(upper, TODAY, [])).toEqual({ state: "started" });
    expect(await savedRow()).toEqual(lifting.running());
  });
});

describe("a row that can't be read", () => {
  it("is copied before a start writes over it", async () => {
    await started();
    await db.run("UPDATE store_rows SET value = '{half a workout' WHERE kind = 'running'");
    await started();
    const [copy] = await store.list<{ text: string }>("snapshot");
    expect(copy?.text).toBe("{half a workout");
  });

  it("is copied when it is no running workout", async () => {
    await store.write([{ kind: "running", id: "current", value: { session: { id: "old" } } }]);
    await started();
    const [copy] = await store.list<{ value: unknown }>("snapshot");
    expect(copy).toMatchObject({ value: { session: { id: "old" } } });
  });
});
