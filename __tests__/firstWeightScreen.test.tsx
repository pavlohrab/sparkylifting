/** The guess on the workout screen: a grey number until it is ticked or typed, and its line. */
import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { byId } from "../src/catalog/types";
import { firstWeight } from "../src/core/firstWeight";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Workout } from "../src/screens/Workout";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

const SOURCE = "barbell-bench-press";
const PAIRS = ["dumbbell-bench-press", "dumbbell-incline-bench-press"];

const lift = (id: string) => ({ ...routineExercise(byId(id)!), repsMin: 8, repsMax: 12 });
const done = { kg: 60, reps: 8, seconds: null, warmup: false };
const past = {
  ...{ id: "w0", date: "2026-02-23", name: "Push", sport: "lift", routineId: "r0" },
  ...{ startedAt: "2026-02-23T10:00:00.000Z", finishedAt: "2026-02-23T11:00:00.000Z" },
  ...{ feel: "ok", pain: false },
  exercises: [
    {
      ...{ entryId: "e0", key: SOURCE, name: SOURCE, supersetGroup: null, pain: null },
      ...{ state: null, program: false, planned: 1, asked: null, full: null, sets: [done] },
    },
  ],
} as unknown as WorkoutRecord;

async function draw() {
  const routine: Routine = {
    ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises: PAIRS.map(lift) },
  };
  const store = mockStore();
  await store.write([
    { kind: "routine", id: routine.id, value: routine },
    { kind: "workout", id: past.id, value: past },
  ]);
  const workout = mockWorkout(store, mockBody());
  await workout.start(routine, "2026-03-02", []);
  drawScreen(Workout, {}, { workout });
  await moment();
}

const [first] = PAIRS;
const { kg } = firstWeight(
  { key: first!, repsMin: 8, stepKg: lift(first!).stepKg },
  [past],
  "2026-03-02",
)!;
const NAME = byId(first!)!.name;
const field = (said: string) => `${NAME}, set 1, ${said}`;
const color = (said: string) =>
  StyleSheet.flatten(screen.getAllByLabelText(said)[0]!.props.style).color as string;

test("the guess is read as one, and each exercise says where it comes from", async () => {
  await draw();
  expect(screen.getByRole("button", { name: field(`${kg} kg each, a guess`) })).toBeTruthy();
  const line = `First time. A light guess from your ${byId(SOURCE)!.name}.`;
  expect(screen.getAllByRole("button", { name: line })).toHaveLength(2);
});

test("the guess is a number as usual after a tick", async () => {
  await draw();
  const grey = color(`${kg} kg each, a guess`);
  fireEvent.press(screen.getByRole("checkbox", { name: `${NAME}, set 1 done` }));
  await moment();
  expect(screen.queryByRole("button", { name: field(`${kg} kg each, a guess`) })).toBeNull();
  expect(screen.getByRole("button", { name: field(`${kg} kg each`) })).toBeTruthy();
  expect(color(`${kg} kg each`)).not.toBe(grey);
});

test("a typed weight is no guess", async () => {
  await draw();
  fireEvent.press(screen.getByRole("button", { name: field(`${kg} kg each, a guess`) }));
  await moment();
  fireEvent.press(screen.getByLabelText("3"));
  await moment();
  expect(screen.getByRole("button", { name: field("3 kg each") })).toBeTruthy();
  expect(screen.queryByRole("button", { name: `${NAME}, set 2, 3 kg each, a guess` })).toBeNull();
});
