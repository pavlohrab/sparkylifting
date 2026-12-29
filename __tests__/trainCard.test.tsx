/** The week and the first card of Train, on real services over a store. */
import { act, fireEvent, screen } from "@testing-library/react-native";
import { AppState, Text } from "react-native";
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
  drawScreen(Train, { Workout: () => <Text>Workout is open</Text> }, services);
  await moment();
  await moment();
  return { services, workout, store };
}
/** The first card and its exercises, as they are read aloud. */
const card = (name: string) =>
  [new RegExp(`^Open ${name}, `), /^Exercises: /]
    .flatMap((label) => screen.queryAllByRole("button", { name: label }))
    .map(({ props }) => props.accessibilityLabel as string)
    .join(", ");
test("the week over a new year has its days, and lifting and cardio on one day", async () => {
  at(2027, 1, 2, 0);
  await draw({
    routines: [lift("Push", BENCH)],
    workouts: [did("2026-12-31", BENCH, 40, 8)],
    walks: [cardioDone("2026-12-31", "Walk"), cardioDone("2027-01-01", "Walk")],
  });
  const label = (name: string) => screen.getByLabelText(name);
  expect(label("Mon, 28 Dec")).toBeTruthy();
  expect(label("Workouts of 1 Jan")).toBeTruthy();
  expect(label("Sat, 2 Jan, today")).toBeTruthy();
  expect(label("Sun, 3 Jan")).toBeTruthy();
  fireEvent.press(label("Workouts of 31 Dec"));
  await moment();
  expect(screen.getByRole("button", { name: /^Push, 31 Dec/ })).toBeTruthy();
  expect(screen.getByRole("button", { name: /^Walk, 31 Dec/ })).toBeTruthy();
});

test("the ring goes on when the app is opened again on the next day", async () => {
  const listeners: ((state: "active") => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, f) => {
    listeners.push(f as never);
    return { remove: () => {} } as never;
  });
  at(2026, 12, 27, 23);
  await draw({ routines: [lift("Push", BENCH)] });
  expect(screen.getByLabelText("Sun, 27 Dec, today")).toBeTruthy();
  at(2026, 12, 28, 7);
  await act(async () => listeners.forEach((tell) => tell("active")));
  await moment();
  expect(screen.getByLabelText("Mon, 28 Dec, today")).toBeTruthy();
  jest.restoreAllMocks();
});

const MARK = {
  ...{ id: "m", muscle: "chest", kind: "hurt", to: null },
  from: { day: "2026-12-27", at: "2026-12-27T08:00:00.000Z" },
};
test.each([
  ["as last time", [did("2026-12-25", BENCH, 60, 8)], []],
  ["after a long break", [did("2026-08-25", BENCH, 60, 8)], []],
  ["with sore chest", [did("2026-12-25", BENCH, 60, 8)], [{ ...MARK, kind: "sore" }]],
  ["with a pain", [did("2026-12-25", BENCH, 60, 8)], [MARK]],
  ["bodyweight", [did("2026-12-25", "push-up", 0, 9)], []],
  ["dumbbells", [did("2026-12-25", "dumbbell-bench-press", 22, 8)], []],
])("the card says what the started workout has: %s", async (_, workouts, marks) => {
  at(2026, 12, 27, 10);
  const key = workouts[0]!.exercises[0]!.key;
  const { workout } = await draw({
    routines: [lift("Push", key)],
    workouts,
    rows: marks.map((value) => ({ kind: "mark" as const, id: value.id, value })),
  });
  const said = card("Push");
  fireEvent.press(screen.getAllByRole("button", { name: "Start" })[0]!);
  await moment();
  const sets = workout.running()?.session.exercises[0]?.sets;
  if (!sets) return expect(said).toContain("Not today");
  const { kg, reps } = sets[0]!;
  expect(said).toContain(kg ? `${kg} kg × ${reps}` : `${sets.length} × ${reps}`);
});

test("without a plan a routine that waits for the shoulder isn't the first card", async () => {
  at(2026, 12, 27, 10);
  const swim: Routine = {
    ...{ id: "Fly", name: "Fly", folder: null, sport: "swim", waits: "fly" },
    parts: [PARTS.fly.usual],
  };
  const injury = {
    ...{ id: "i", area: "shoulder", side: "left", cleared: null },
    from: { day: "2026-12-20", at: "2026-12-20T08:00:00.000Z" },
    to: null,
  };
  await draw({
    routines: [swim, lift("Legs", "barbell-back-squat")],
    workouts: [did("2026-12-25", BENCH, 60, 8, { routineId: "Legs", name: "Legs" })],
    rows: [{ kind: "injury", id: "i", value: injury }],
  });
  expect(screen.getAllByRole("header").map(({ props }) => props.children)).toContain("Legs");
});

test("a cardio routine that was done the longest ago is the first card", async () => {
  at(2026, 12, 27, 10);
  const walk: CardioRoutine = {
    ...{ id: "k", name: "My walk", folder: null, sport: "cardio", machine: "tread" },
    workout: null,
  };
  await draw({
    ...{ routines: [lift("Push", BENCH)], cardio: [walk] },
    workouts: [did("2026-12-25", BENCH, 60, 8)],
    walks: [cardioDone("2026-12-20", "My walk")],
  });
  expect(card("My walk")).toContain("min");
  expect(screen.getAllByRole("button", { name: "Start" })[0]!).toBeTruthy();
});

test("a card that can't be read leaves the routines and no empty blue place", async () => {
  at(2026, 12, 27, 10);
  await draw({
    routines: [lift("Push", BENCH)],
    more: () => ({
      plan: { ...mockPlan({}), read: () => Promise.reject(new Error("no")) },
    }),
  });
  expect(screen.getByRole("button", { name: /^Push, / })).toBeTruthy();
  expect(screen.queryByTestId("held")).toBeNull();
});

test("one that was never done comes before one that was, and then the one done the longest ago", async () => {
  at(2026, 12, 27, 10);
  const routines = [lift("Push", BENCH), lift("Legs", "barbell-back-squat")];
  const push = did("2026-12-25", BENCH, 60, 8);
  const legs = did("2026-12-26", "barbell-back-squat", 60, 8, { routineId: "Legs" });
  await draw({ routines, workouts: [push] });
  expect(card("Legs")).toContain("Open Legs");
  screen.unmount();
  await draw({ routines, workouts: [push, legs] });
  expect(card("Push")).toContain("Open Push");
});
