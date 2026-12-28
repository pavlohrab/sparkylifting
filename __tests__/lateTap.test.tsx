import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { dayBefore, momentOf } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Train } from "../src/screens/Train";
import { liveBody } from "../src/services/liveBody";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockExercises } from "../src/services/mockExercises";
import { mockPlan } from "../src/services/mockPlan";
import { mockServices } from "../src/services/mockServices";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { LiftingServices } from "../src/services/types";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const lift = (name: string, ...ids: string[]): Routine => ({
  ...{ id: name, name, folder: null, sport: "lift" },
  exercises: ids.map((id) => routineExercise(byId(id)!)),
});
const PUSH = lift("Push", "barbell-bench-press", "barbell-incline-bench-press");
const PULL = lift("Pull", "lat-pulldown", "cable-seated-row");

const chestDay = (): WorkoutRecord => {
  const date = dayBefore(TODAY, 1);
  const set = { kg: 40, reps: 10, seconds: null };
  return {
    ...{ id: "chest", date, name: "Chest", sport: "lift", routineId: "Chest" },
    ...{ feel: "ok", pain: false },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    exercises: ["barbell-bench-press", "barbell-incline-bench-press"].map((key) => ({
      ...{ entryId: key, key, name: key, supersetGroup: null, state: null },
      ...{ program: false, planned: 4, pain: null, asked: [set], full: [set] },
      sets: [1, 2, 3, 4].map(() => ({
        ...set,
        ...{ meters: null, warmup: false, setType: null, restSeconds: null },
        ...{ rir: null, rpe: null, startedAt: null, completedAt: `${date}T10:30:00.000Z` },
      })),
    })),
  };
};

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date(2026, 11, 27, 10),
    doNotFake: [
      ...(["setTimeout", "clearTimeout", "setInterval", "clearInterval"] as const),
      ...(["setImmediate", "clearImmediate", "nextTick", "queueMicrotask"] as const),
      ...(["requestAnimationFrame", "cancelAnimationFrame", "performance"] as const),
    ],
  });
});
afterEach(() => jest.useRealTimers());

let services: LiftingServices;

async function draw(given: "tired" | "hurt") {
  const store = mockStore();
  if (given === "tired") {
    const value = chestDay();
    await store.write([{ kind: "workout", id: value.id, value }]);
  } else {
    const from = momentOf(new Date(2026, 11, 25, 10));
    const value = { id: "m", muscle: "calves" as const, kind: "hurt" as const, from, to: null };
    await store.write([{ kind: "mark", id: "m", value }]);
  }
  const routines = liveRoutines(store);
  for (const routine of [PUSH, PULL]) await routines.save(routine);
  const body = liveBody(store, mockExercises());
  const plan = { start: "2026-12-01", order: ["Push", "Pull"], daysPerWeek: 3 };
  services = mockServices({
    ...{ routines, body, workout: mockWorkout(store, body) },
    plan: mockPlan({ plan: { ...plan, mode: "in-order", weekday: {} } }, store),
  });
  drawScreen(Train, { Workout: () => <Text>Workout is open</Text> }, services);
  await moment();
}
const later = () => jest.setSystemTime(Date.now() + 1000);
/** No time passes, as for the second of two quick taps. */
const atOnce = async (label: string) => {
  fireEvent.press(screen.getByLabelText(label));
  await moment();
};

test.each([
  ["tired", "Do Pull first", "Start Pull"],
  ["hurt", "No, it is gone", "Start Push"],
  ["hurt", "Yes, still", "Start Push"],
] as const)("a second quick tap after %s: %s starts nothing", async (given, answer, row) => {
  await draw(given);
  later();
  await atOnce(answer);
  await atOnce("Start");
  expect(services.workout.running()).toBeNull();
  await atOnce(row);
  expect(services.workout.running()).toBeNull();
  later();
  await act(async () => {});
  await atOnce("Start");
  expect(services.workout.running()).not.toBeNull();
});
