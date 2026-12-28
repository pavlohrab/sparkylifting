/** A first sync that is cut off, and two phones on one server. */
import type { WorkoutRecord } from "../src/core/workoutTypes";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { SyncServer } from "../src/sync/syncTypes";
import { fakeServer } from "./helpers/fakeServer";
import {
  BENCH,
  closeAll,
  CORE,
  day,
  goingDown,
  newPhone,
  PLANK,
  PRESS,
  routine,
  setUp,
  sync,
  train,
  UPPER,
  workoutIds,
} from "./helpers/phone";

jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));

beforeEach(() => jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] }));
afterEach(() => {
  jest.useRealTimers();
  closeAll();
});

type Server = ReturnType<typeof fakeServer>;

/** A phone that has 2 routines, a plan and 3 workouts and no server yet. */
async function trained() {
  const store = await newPhone();
  await setUp(store);
  const ids = [
    await train(store, 2, UPPER, {}, () => ({ kg: 40 })),
    await train(store, 3, CORE),
    await train(store, 5, UPPER),
  ] as const;
  return { store, ids };
}

/** Everything that the server has, by what would show twice. */
function onServer({ data }: Server) {
  return {
    exercises: data.exercises.map((e) => e.source_id).sort(),
    presets: data.presets.map((p) => p.name).sort(),
    plans: data.plans.map((p) => [p.is_active, p.assignments!.length]),
    workouts: data.workouts.map((w) => w.id).sort(),
  };
}

const once = (workouts: readonly string[]) => ({
  exercises: [BENCH, PRESS, PLANK].sort(),
  presets: ["Core", "Upper"],
  plans: [[true, 2]],
  workouts: [...workouts].sort(),
});

async function lose(store: LocalStore, server: SyncServer) {
  await expect(sync(store, server, 6)).rejects.toThrow("Down");
}

test.each([
  [1, false, 1, false],
  [1, true, 1, true],
  [2, false, 3, true],
  [2, true, 2, false],
])(
  "lost at routine %i (saved: %s), then at workout %i (saved: %s): all of it is there once",
  async (routineAt, isRoutineSaved, workoutAt, isWorkoutSaved) => {
    const { store, ids } = await trained();
    const server = fakeServer();
    await lose(store, goingDown(server, "savePreset", routineAt, isRoutineSaved));
    await lose(store, goingDown(server, "createWorkout", workoutAt, isWorkoutSaved));
    await sync(store, server, 6);
    expect(onServer(server)).toEqual(once(ids));
    expect(await workoutIds(store)).toEqual([...ids].sort());
    expect(await store.list("routine")).toHaveLength(2);
  },
);

test.each(["createExercise", "savePreset", "savePlan", "createWorkout"] as const)(
  "%s: the answer got lost, and the next run makes no second one",
  async (method) => {
    const { store, ids } = await trained();
    const server = fakeServer();
    await lose(store, goingDown(server, method, 1, true));
    await sync(store, server, 6);
    expect(onServer(server)).toEqual(once(ids));
  },
);

test.each([true, false])(
  "a workout corrected and one deleted before the third run (saved: %s)",
  async (isSaved) => {
    const { store, ids } = await trained();
    const [first, second, third] = ids;
    const server = fakeServer();
    await lose(store, goingDown(server, "savePreset", 1, isSaved));
    // The first one is on the server with its link, the second one maybe, without an answer
    await lose(store, goingDown(server, "createWorkout", 2, isSaved));

    const corrected = (await store.get<WorkoutRecord>("workout", first))!;
    const exercises = corrected.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((set) => ({ ...set, kg: 35 })),
    }));
    await store.write([
      { kind: "workout", id: first, value: { ...corrected, exercises } },
      { kind: "workout", id: second, value: null },
    ]);
    await sync(store, server, 6);

    expect(onServer(server).workouts).toEqual([first, third].sort());
    const there = server.data.workouts.find((w) => w.id === first)!;
    expect(there.type === "preset" && there.exercises[0]!.sets[0]!.weight).toBe(35);
    expect(await workoutIds(store)).toEqual([first, third].sort());
  },
);

test("a second phone trains while the first one does: each gets the workout of the other", async () => {
  const { store: a, ids } = await trained();
  const server = fakeServer();
  await sync(a, server, 6);
  const b = await newPhone();
  await sync(b, server, 6);

  const onA = await train(a, 9, UPPER);
  const onB = await train(b, 9, UPPER);
  await Promise.all([sync(a, server, 9), sync(b, server, 9)]);
  await sync(a, server, 9);
  await sync(b, server, 9);

  const all = [...ids, onA, onB].sort();
  expect(onServer(server)).toEqual(once(all));
  expect(await workoutIds(a)).toEqual(all);
  expect(await workoutIds(b)).toEqual(all);
  expect(await a.list("routine")).toHaveLength(2);
  expect(await b.list("routine")).toHaveLength(2);
});

test("a second phone that trained by itself connects halfway: its workout comes once", async () => {
  const { store: a, ids } = await trained();
  const server = fakeServer();
  const b = await newPhone();
  const own = routine("r9", "Own", BENCH);
  await b.write([{ kind: "routine", id: own.id, value: own }]);
  const onB = await train(b, 4, own, {}, () => ({ kg: 30 }));
  await sync(a, server, 6);
  await lose(b, goingDown(server, "createWorkout", 1, true));
  await sync(b, server, 6);
  await sync(a, server, 6);

  const all = [...ids, onB].sort();
  expect(onServer(server).workouts).toEqual(all);
  expect(await workoutIds(a)).toEqual(all);
  expect(await workoutIds(b)).toEqual(all);
  expect(onServer(server).presets).toEqual(["Core", "Own", "Upper"]);
  expect(server.data.exercises).toHaveLength(3);
  expect(server.data.plans.filter((p) => p.is_active)).toHaveLength(1);
});

test("the days of a fixed plan are those of the server, and its start is a plain day", async () => {
  const { store } = await trained();
  const server = fakeServer();
  await sync(store, server, 6);
  const [plan] = server.data.plans;
  expect(plan!.start_date).toBe(day(1));
  // 0 is Sunday: Monday and Thursday
  expect(plan!.assignments!.map((a) => a.day_of_week)).toEqual([1, 4]);
});
