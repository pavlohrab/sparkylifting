/** Without a plan, Train keeps its week and offers the last workout again. */
import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { PARTS } from "../src/core/poolParts";
import { type CardioRoutine, type Routine, routineExercise } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Train } from "../src/screens/Train";
import { liveAppCardio } from "../src/services/cardioApp";
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockExercises } from "../src/services/mockExercises";
import { mockPlan } from "../src/services/mockPlan";
import { mockServices } from "../src/services/mockServices";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { LiftingServices } from "../src/services/types";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const FAKE = {
  doNotFake: [
    ...(["setTimeout", "clearTimeout", "setInterval", "clearInterval"] as const),
    ...(["setImmediate", "clearImmediate", "nextTick", "queueMicrotask"] as const),
    ...(["requestAnimationFrame", "cancelAnimationFrame", "performance"] as const),
  ],
};
const at = (...[y, m, d, h]: [number, number, number, number]) =>
  jest.useFakeTimers({ now: new Date(y, m - 1, d, h), ...FAKE });
afterEach(() => jest.useRealTimers());

const lift = (name: string, ...ids: string[]): Routine => ({
  ...{ id: name, name, folder: null, sport: "lift" },
  exercises: ids.map((id) => routineExercise(byId(id)!)),
});
const BENCH = "barbell-bench-press";
const did = (
  date: string,
  key: string,
  kg: number,
  reps: number,
  more: Partial<WorkoutRecord> = {},
): WorkoutRecord => {
  const asked = [reps, reps, reps].map((one) => ({ kg, reps: one, seconds: null }));
  const done = { meters: null, warmup: false, setType: null, restSeconds: null };
  return {
    ...{ id: `w-${date}-${key}`, date, name: "Push", sport: "lift", routineId: "Push" },
    ...{ feel: "ok", pain: false },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    exercises: [
      {
        ...{ entryId: `${date}-${key}`, key, name: byId(key)!.name, supersetGroup: null },
        ...{ state: null, program: false, planned: 3, pain: null, asked, full: asked },
        sets: asked.map((set) => ({
          ...{ ...set, ...done, rir: null, rpe: null, startedAt: null },
          completedAt: `${date}T10:30:00.000Z`,
        })),
      },
    ],
    ...more,
  } as WorkoutRecord;
};
const cardioDone = (date: string, name: string) => ({
  ...{ uid: `c-${date}`, id: "tread-walk-10m", machine: "tread", name, date, steps: [], done: 600 },
  startedAt: `${date}T08:00:00.000Z`,
});

type Given = {
  routines?: Routine[];
  cardio?: CardioRoutine[];
  workouts?: WorkoutRecord[];
  walks?: ReturnType<typeof cardioDone>[];
  more?: (store: LocalStore) => Partial<LiftingServices>;
  rows?: Parameters<LocalStore["write"]>[0];
};
async function draw({ routines = [], cardio = [], workouts = [], walks = [], ...g }: Given) {
  const store = mockStore();
  await store.write([
    ...workouts.map((value) => ({ kind: "workout" as const, id: value.id, value })),
    ...walks.map((value) => ({ kind: "cardio" as const, id: value.uid, value })),
    ...(g.rows ?? []),
  ]);
  const saved = liveRoutines(store);
  for (const one of routines) await saved.save(one);
  const body = liveBody(store, mockExercises());
  const workout = mockWorkout(store, body);
  const services = mockServices({
    ...{ routines: saved, body, workout, plan: mockPlan({}, store) },
    history: liveHistory(store, mockExercises()),
    cardio: liveAppCardio(store, { body, workout }),
    swims: mockSwims({ on: true }, store, body, workout),
    ...g.more?.(store),
  });
  for (const one of cardio) await services.cardioRoutines.save(one);
  drawScreen(
    Train,
    {
      Workout: () => <Text>Workout is open</Text>,
      Swim: () => <Text>Swim is open</Text>,
      CardioRun: () => <Text>Cardio is open</Text>,
    },
    services,
  );
  await moment();
  await moment();
  return { services, workout, store };
}
const pool = (date: string): WorkoutRecord => ({
  ...{ id: `p-${date}`, date, name: "Pool", sport: "swim", routineId: null },
  ...{ feel: null, pain: false },
  ...{ startedAt: `${date}T09:00:00.000Z`, finishedAt: `${date}T09:30:00.000Z` },
  exercises: [
    {
      ...{ entryId: "e1", key: "pool:breast", name: "Breaststroke", supersetGroup: null },
      ...{ pain: null, state: null, program: false, planned: 2, asked: null, full: null },
      sets: [1, 2].map(() => ({
        ...{ kg: 0, reps: null, seconds: null, meters: 100, warmup: false, setType: null },
        ...{ restSeconds: 20, rir: null, rpe: 7, startedAt: null },
        completedAt: `${date}T09:10:00.000Z`,
      })),
    },
  ],
});
const dates = () => screen.queryByLabelText(/28 Dec/);
const again = () => screen.queryByRole("button", { name: "Do it again" });
const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
  await moment();
  await moment();
};

test("Undo of a deleted routine brings the plan's card back", async () => {
  at(2026, 12, 29, 15);
  const { services } = await draw({ routines: [lift("Push", BENCH)] });
  await services.plan.write({
    ...{ start: "2026-12-28", order: ["Push"], daysPerWeek: 2 },
    ...{ mode: "in-order" as const, weekday: {} },
  });
  await moment();
  await press("More for Push");
  await press("Delete");
  expect(screen.queryByRole("button", { name: /^Push is next, / })).toBeNull();
  await press("Undo");
  expect(screen.getByRole("button", { name: /^Push is next, / })).toBeTruthy();
});

test("without routines the week stands and the pool training comes again", async () => {
  at(2026, 12, 29, 15);
  const { workout } = await draw({ workouts: [pool("2026-12-29")] });
  expect(screen.getByLabelText("Workouts of 29 Dec, today")).toBeTruthy();
  expect(dates()).toBeTruthy();
  expect(screen.getByRole("button", { name: "Pool, Today" })).toBeTruthy();
  expect(screen.getByText("You have no routines yet.")).toBeTruthy();
  await press("Do it again");
  expect(screen.getByText("Swim is open")).toBeTruthy();
  expect(workout.running()?.pool?.parts).toEqual([
    { part: "breast", repeats: 2, meters: 100, intensity: 70, restSeconds: 20 },
  ]);
  expect(workout.running()?.routineId).toBeNull();
});

test("deleting the last routine keeps the week and offers the last lift", async () => {
  at(2026, 12, 29, 15);
  const { workout } = await draw({
    routines: [lift("Push", BENCH)],
    workouts: [did("2026-12-28", BENCH, 40, 8)],
  });
  await press("More for Push");
  await press("Delete");
  expect(dates()).toBeTruthy();
  expect(screen.getByRole("button", { name: "Push, Yesterday" })).toBeTruthy();
  await press("Do it again");
  expect(screen.getByText("Workout is open")).toBeTruthy();
  const sets = workout.running()?.session.exercises[0]?.sets;
  expect(sets?.map(({ kg, reps }) => [kg, reps])).toEqual([
    [40, 8],
    [40, 8],
    [40, 8],
  ]);
});

test("a muscle that hurts also holds for a workout that is done again", async () => {
  at(2026, 12, 29, 15);
  const { services, workout } = await draw({ workouts: [did("2026-12-28", BENCH, 40, 8)] });
  await services.body.mark(["chest"], "hurt", { day: "2026-12-29", at: new Date().toISOString() });
  await moment();
  await press("Do it again");
  expect(workout.running()?.session.exercises[0]?.sets.map(({ kg }) => kg)).toEqual([
    37.5, 37.5, 37.5,
  ]);
});

test("an imported workout is one too", async () => {
  at(2026, 12, 29, 15);
  await draw({ workouts: [did("2026-12-20", BENCH, 40, 8, { from: "hevy", routineId: null })] });
  expect(screen.getByRole("button", { name: "Push, 20 Dec" })).toBeTruthy();
  expect(again()).toBeTruthy();
});

test("only cardio", async () => {
  at(2026, 12, 29, 15);
  await draw({ walks: [cardioDone("2026-12-29", "Walk")] });
  expect(dates()).toBeTruthy();
  expect(screen.getByRole("button", { name: "Walk, Today" })).toBeTruthy();
  expect(again()).toBeTruthy();
});

test("a new person sees no week and no card", async () => {
  at(2026, 12, 29, 15);
  await draw({});
  expect(dates()).toBeNull();
  expect(again()).toBeNull();
  expect(screen.getByText("You have no routines yet.")).toBeTruthy();
});

test("while a workout runs the week stands without the card", async () => {
  at(2026, 12, 29, 15);
  const { services } = await draw({ workouts: [pool("2026-12-29")] });
  await services.swims.startEmpty("2026-12-29");
  await moment();
  expect(dates()).toBeTruthy();
  expect(again()).toBeNull();
});

test("cardio comes again too", async () => {
  at(2026, 12, 29, 15);
  await draw({ walks: [cardioDone("2026-12-29", "Walk")] });
  await press("Do it again");
  expect(screen.getByText("Cardio is open")).toBeTruthy();
});

test("a pool training that was just logged comes again with what was swum", async () => {
  at(2026, 12, 29, 15);
  const { services, workout } = await draw({});
  await services.swims.startEmpty("2026-12-29");
  await services.swims.addPart({ ...PARTS.breastkick.usual, repeats: 2 });
  await services.swims.tick(0, 2, "2026-12-29");
  await services.swims.finish({ feel: null, hurt: null, repeat: [] }, "2026-12-29");
  // Train is read again when the person comes back from Finish
  await screen.unmount();
  drawScreen(Train, { Swim: () => <Text>Swim is open</Text> }, services);
  await moment();
  await moment();
  expect(dates()).toBeTruthy();
  await press("Do it again");
  expect(workout.running()?.pool?.parts).toMatchObject([
    { part: "breastkick", repeats: 2, meters: 50 },
  ]);
});
