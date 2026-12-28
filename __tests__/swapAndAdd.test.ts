import { byId } from "../src/catalog/types";
import type { Injury, Mark } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import { nextSetId, removeExercise, tick } from "../src/core/running";
import type { LiveExercise } from "../src/core/running";
import type { DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Running, WorkoutServices } from "../src/services/workoutTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const NOW = "2026-12-27T10:05:00.000Z";
const BENCH = "barbell-bench-press";
const DUMBBELL = "dumbbell-bench-press";
const PRESS = "barbell-overhead-press";
const PLANK = "plank";
const ADDED = { state: "added" };

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const own = routineExercise({
  ...{ id: "own-1", name: "My press", muscles: null, equipment: [], metric: "weight" },
});
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});

const from = { day: "2026-12-26", at: "2026-12-26T20:00:00.000Z" };
const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null, from, to: null },
};
const chest: Mark = { id: "chest", muscle: "chest", kind: "hurt", from, to: null };

/** Bench press at 62.5 kg for 3 sets of 6 that hurt. */
function hurtAt62(): WorkoutRecord {
  const asked = [6, 6, 6].map((reps) => ({ kg: 62.5, reps, seconds: null }));
  const sets = asked.map((set): DoneSet => ({
    ...{ ...set, warmup: false, setType: null, meters: null, restSeconds: null },
    ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
  }));
  return {
    ...{ id: "w1", date: "2026-12-20", name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: "2026-12-20T10:00:00.000Z", finishedAt: "2026-12-20T11:00:00.000Z" },
    ...{ feel: "ok", pain: false },
    exercises: [
      {
        ...{ entryId: "e1", key: BENCH, name: "Bench press", supersetGroup: null },
        ...{ pain: { after: 3, bar: [] }, state: null, program: false, planned: 3 },
        ...{ asked, full: asked, sets },
      },
    ],
  };
}

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
const alarm = { set: jest.fn(), exact: jest.fn(), openExactSettings: jest.fn() };
const savedRow = () => store.get<Running>("running", "current");
const injure = () => store.write([{ kind: "injury", id: shoulder.id, value: shoulder }]);

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => {
  jest.restoreAllMocks();
  db.close();
});

async function started(...exercises: RoutineExercise[]): Promise<WorkoutServices> {
  const lifting = liveWorkout(store, liveBody(store, mockExercises()), alarm);
  expect(await lifting.start(routineOf(...exercises), TODAY, [])).toEqual({ state: "started" });
  return lifting;
}
function runningOf(lifting: WorkoutServices): Running {
  const running = lifting.running();
  if (!running) throw new Error("Nothing is running");
  return running;
}
const exercisesOf = (lifting: WorkoutServices) => runningOf(lifting).session.exercises;
const keysOf = (lifting: WorkoutServices) => exercisesOf(lifting).map(({ key }) => key);
const find = (lifting: WorkoutServices, key: string): LiveExercise => {
  const found = exercisesOf(lifting).find((e) => e.key === key);
  if (!found) throw new Error(`No ${key}`);
  return found;
};
const tickFirst = (lifting: WorkoutServices, key: string) => {
  const id = find(lifting, key).sets.find(({ completedAt }) => !completedAt)?.id ?? "";
  return lifting.change((r) => ({ ...r, session: tick(r.session, id, NOW) }));
};

describe("a swap", () => {
  it("keeps the ticked set and gives the open ones to the new exercise", async () => {
    const saved = routineOf(lift(BENCH), lift(PLANK));
    await store.write([{ kind: "routine", id: "r1", value: saved }]);
    const lifting = await started(lift(BENCH), lift(PLANK));
    await tickFirst(lifting, BENCH);
    const ticked = find(lifting, BENCH).sets[0];

    expect(await lifting.swap(BENCH, lift(DUMBBELL), TODAY, false)).toMatchObject(ADDED);
    expect(keysOf(lifting)).toEqual([BENCH, DUMBBELL, PLANK]);
    expect(find(lifting, BENCH).sets).toEqual([ticked]);
    const { sets } = find(lifting, DUMBBELL);
    expect(sets.map(({ completedAt }) => completedAt)).toEqual([null, null]);
    expect(await store.get("routine", "r1")).toEqual(saved);
    expect(runningOf(lifting).session.rest?.setId).toBe(ticked?.id);

    const row = await savedRow();
    expect(row).toEqual(lifting.running());
    expect(row?.planned).toEqual({ [BENCH]: 3, [PLANK]: 3, [DUMBBELL]: 2 });
    expect(row?.states).toHaveProperty(DUMBBELL, null);
    expect(row?.day.items.map(({ key }) => key)).toEqual([BENCH, PLANK, DUMBBELL]);
    expect(row?.day.routine).toMatchObject({
      exercises: [{ catalogId: BENCH }, { catalogId: PLANK }, { catalogId: DUMBBELL }],
    });
    expect(row?.day.targets[DUMBBELL]?.sets).toHaveLength(2);
    expect(row?.asPlanned).toEqual([]);
  });

  it("takes the place of an exercise without a ticked set", async () => {
    const lifting = await started(lift(BENCH, { sets: 4 }), lift(PLANK));
    await lifting.swap(BENCH, lift(DUMBBELL), TODAY, false);
    expect(keysOf(lifting)).toEqual([DUMBBELL, PLANK]);
    expect(find(lifting, DUMBBELL).sets).toHaveLength(4);
  });

  it("has the sets of the new exercise when none are open", async () => {
    const lifting = await started(lift(BENCH, { sets: 1 }));
    await tickFirst(lifting, BENCH);
    await lifting.swap(BENCH, lift(DUMBBELL), TODAY, false);
    expect(exercisesOf(lifting).map(({ sets }) => sets.length)).toEqual([1, 3]);
  });

  it.each([0, 1])("keeps the superset with %d sets ticked", async (count) => {
    const lifting = await started(
      lift(BENCH, { supersetGroup: 1 }),
      lift(PLANK, { supersetGroup: 1 }),
    );
    for (let i = 0; i < count; i++) await tickFirst(lifting, BENCH);
    await lifting.swap(BENCH, lift(DUMBBELL), TODAY, false);
    expect(keysOf(lifting)).toEqual([...(count ? [BENCH] : []), DUMBBELL, PLANK]);
    expect(exercisesOf(lifting).every((e) => e.supersetGroup === 1)).toBe(true);
  });

  it("after a round of a superset, the new exercise goes round by round with its partner", async () => {
    const paired = { supersetGroup: 1, restSeconds: 60 };
    const lifting = await started(lift(BENCH, paired), lift(PRESS, paired));
    await tickFirst(lifting, BENCH);
    await tickFirst(lifting, PRESS);
    await lifting.swap(BENCH, lift(DUMBBELL), TODAY, false);
    await lifting.change((r) => ({ ...r, session: { ...r.session, rest: null } }));
    await tickFirst(lifting, DUMBBELL);
    const { session } = runningOf(lifting);
    expect(session.rest).toBeNull();
    expect(nextSetId(session)).toBe(find(lifting, PRESS).sets[1]!.id);
  });

  it("to one that is there only takes the old one out", async () => {
    const lifting = await started(lift(BENCH), lift(DUMBBELL), lift(PLANK));
    const there = find(lifting, DUMBBELL);
    expect(await lifting.swap(BENCH, lift(DUMBBELL), TODAY, false)).toMatchObject(ADDED);
    expect(exercisesOf(lifting)).toEqual([there, find(lifting, PLANK)]);
  });

  it("to one that is there only takes the open sets off when one is ticked", async () => {
    const lifting = await started(lift(BENCH), lift(DUMBBELL));
    await tickFirst(lifting, BENCH);
    const there = find(lifting, DUMBBELL);
    expect(await lifting.swap(BENCH, lift(DUMBBELL), TODAY, false)).toMatchObject(ADDED);
    expect(keysOf(lifting)).toEqual([BENCH, DUMBBELL]);
    expect(find(lifting, BENCH).sets).toHaveLength(1);
    expect(find(lifting, DUMBBELL)).toEqual(there);
  });

  it("to itself changes nothing", async () => {
    const lifting = await started(lift(BENCH));
    const before = lifting.running();
    expect(await lifting.swap(BENCH, lift(BENCH), TODAY, false)).toMatchObject(ADDED);
    expect(lifting.running()).toBe(before);
  });

  it.each([0, 1])("happens once with a double tap and %d sets ticked", async (count) => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    for (let i = 0; i < count; i++) await tickFirst(lifting, BENCH);
    const swap = () => lifting.swap(BENCH, lift(DUMBBELL), TODAY, false);
    expect(await Promise.all([swap(), swap()])).toMatchObject([ADDED, ADDED]);
    expect(keysOf(lifting)).toEqual([...(count ? [BENCH] : []), DUMBBELL, PLANK]);
    expect(find(lifting, DUMBBELL).sets).toHaveLength(3 - count);
  });

  it("counts a set that is ticked in the meantime", async () => {
    const lifting = await started(lift(BENCH));
    const swapping = lifting.swap(BENCH, lift(DUMBBELL), TODAY, false);
    await tickFirst(lifting, BENCH);
    expect(await swapping).toMatchObject(ADDED);
    expect(exercisesOf(lifting).map((e) => [e.key, e.sets.length])).toEqual([
      [BENCH, 1],
      [DUMBBELL, 2],
    ]);
  });

  it("keeps what hurt", async () => {
    const lifting = await started(lift(BENCH));
    const hurt: Running["hurt"] = [
      { key: BENCH, name: "Bench press", area: "arm", pain: { after: 0, bar: [] } },
    ];
    await lifting.change((r) => ({ ...r, hurt }));
    await lifting.swap(BENCH, lift(DUMBBELL), TODAY, false);
    expect((await savedRow())?.hurt).toEqual(hurt);
    expect((await savedRow())?.day.targets).toHaveProperty(BENCH);
  });

  it("of an exercise that isn't there throws and changes nothing", async () => {
    const lifting = await started(lift(BENCH));
    const before = lifting.running();
    await expect(lifting.swap(PRESS, lift(DUMBBELL), TODAY, false)).rejects.toThrow(PRESS);
    expect(lifting.running()).toBe(before);
  });
});

describe("an added exercise", () => {
  it("comes last with its own number of sets, once", async () => {
    const lifting = await started(lift(BENCH));
    const add = () => lifting.add(lift(DUMBBELL, { supersetGroup: 1 }), TODAY, false);
    expect(await Promise.all([add(), add()])).toEqual([ADDED, ADDED]);
    expect(keysOf(lifting)).toEqual([BENCH, DUMBBELL]);
    expect(find(lifting, DUMBBELL)).toMatchObject({ supersetGroup: null });
    expect(find(lifting, DUMBBELL).sets).toHaveLength(3);
    const before = lifting.running();
    expect(await add()).toEqual(ADDED);
    expect(lifting.running()).toBe(before);
    expect(await savedRow()).toEqual(before);
  });

  it("can be two different ones at once", async () => {
    const lifting = await started();
    await Promise.all([BENCH, PLANK].map((id) => lifting.add(lift(id), TODAY, false)));
    expect(keysOf(lifting).sort()).toEqual([BENCH, PLANK]);
    expect((await savedRow())?.day.items).toHaveLength(2);
  });

  it("is lighter when it hurt the last time", async () => {
    const record = hurtAt62();
    await store.write([{ kind: "workout", id: record.id, value: record }]);
    const lifting = await started(lift(PLANK));
    await lifting.add(lift(BENCH), TODAY, false);
    const { sets, last } = find(lifting, BENCH);
    expect(sets.map(({ kg }) => kg)).toEqual([55, 55, 55]);
    expect(last.map(({ kg }) => kg)).toEqual([62.5, 62.5, 62.5]);
    const { day } = runningOf(lifting);
    expect(day.targets[BENCH]).toMatchObject({ from: "pain", pains: 1 });
    expect(day.changes).toMatchObject([{ key: BENCH, kind: "light" }]);
  });

  it("needs a running workout", async () => {
    const lifting = await started(lift(BENCH));
    await lifting.discard();
    await expect(lifting.add(lift(PLANK), TODAY, false)).rejects.toThrow("running");
    expect(await savedRow()).toBeNull();
  });

  it("doesn't bring back a workout that ends in the meantime", async () => {
    const lifting = await started(lift(BENCH));
    const list = store.list;
    jest.spyOn(store, "list").mockImplementationOnce(async (kind) => {
      await lifting.discard();
      return list(kind);
    });
    await expect(lifting.add(lift(PLANK), TODAY, false)).rejects.toThrow("running");
    expect(lifting.running()).toBeNull();
    expect(await savedRow()).toBeNull();
  });
});

describe("the body", () => {
  type Call = (lifting: WorkoutServices, asPlanned: boolean) => Promise<unknown>;
  const calls: [string, Call][] = [
    ["add", (lifting, asPlanned) => lifting.add(lift(PRESS), TODAY, asPlanned)],
    ["swap", (lifting, asPlanned) => lifting.swap(BENCH, lift(PRESS), TODAY, asPlanned)],
  ];

  it.each(calls)("leaves out an overhead press with a bad shoulder: %s", async (_name, call) => {
    const lifting = await started(lift(BENCH));
    // It can also be said during the workout
    await injure();
    const before = structuredClone(runningOf(lifting));
    expect(await call(lifting, false)).toMatchObject({
      state: "left-out",
      item: { key: PRESS, kind: "out", ask: "This loads your left shoulder. Do it anyway?" },
    });
    expect(lifting.running()).toEqual(before);
    expect(await savedRow()).toEqual(before);

    expect(await call(lifting, true)).toMatchObject(ADDED);
    expect(keysOf(lifting)).toContain(PRESS);
    const row = await savedRow();
    expect(row?.asPlanned).toEqual([PRESS]);
    expect(row?.states[PRESS]).toBe("injury");
  });

  it.each(calls)("counts an injury that is saved in the meantime: %s", async (_name, call) => {
    const lifting = await started(lift(BENCH));
    const before = lifting.running();
    // Workouts are listed after the body was read for the first time
    const list = store.list;
    let isInjured = false;
    jest.spyOn(store, "list").mockImplementation(async (kind) => {
      if (kind === "workout" && !isInjured) {
        isInjured = true;
        await new Promise(setImmediate);
        await injure();
      }
      return list(kind);
    });
    expect(await call(lifting, false)).toMatchObject({ state: "left-out", item: { key: PRESS } });
    expect(lifting.running()).toBe(before);
  });

  it("asks again for one that was left out at the start or taken out", async () => {
    await injure();
    const lifting = await started(lift(PRESS), lift(BENCH));
    expect(keysOf(lifting)).toEqual([BENCH]);
    expect(await lifting.add(lift(PRESS), TODAY, false)).toMatchObject({ state: "left-out" });
    expect(await lifting.add(lift(PRESS), TODAY, true)).toEqual(ADDED);
    const { day } = runningOf(lifting);
    expect(day.items.map(({ key, kind }) => [key, kind])).toEqual([
      [PRESS, "planned"],
      [BENCH, "light"],
    ]);
    expect(day.changes.map(({ key }) => key)).toEqual([BENCH]);

    await lifting.change((r) => ({ ...r, session: removeExercise(r.session, PRESS) }));
    expect(await lifting.add(lift(PRESS), TODAY, false)).toMatchObject({ state: "left-out" });
    expect(keysOf(lifting)).toEqual([BENCH]);
  });

  it("has no question when the chest hurts", async () => {
    await store.write([{ kind: "mark", id: chest.id, value: chest }]);
    const lifting = await started(lift(PLANK));
    expect(await lifting.add(lift(BENCH), TODAY, false)).toEqual(ADDED);
    expect(keysOf(lifting)).toEqual([PLANK, BENCH]);
  });
});

it("an own exercise can be added and swapped in", async () => {
  const lifting = await started(lift(BENCH));
  expect(await lifting.add(own, TODAY, false)).toEqual(ADDED);
  expect(find(lifting, "own-1").name).toBe("My press");
  await lifting.discard();
  const second = await started(lift(BENCH));
  expect(await second.swap(BENCH, own, TODAY, false)).toMatchObject(ADDED);
  expect(keysOf(second)).toEqual(["own-1"]);
  expect((await savedRow())?.day.targets).toHaveProperty("own-1");
});
