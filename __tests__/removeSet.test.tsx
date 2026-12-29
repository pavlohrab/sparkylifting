import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { momentOf } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import { similar } from "../src/core/similar";
import { Workout } from "../src/screens/Workout";
import { liveBody } from "../src/services/liveBody";
import { mockExercises } from "../src/services/mockExercises";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

const BENCH = "barbell-bench-press";
const NAME = byId(BENCH)!.name;
const SQUAT = "barbell-overhead-press";

let workout: WorkoutServices;
let clock = 0;
beforeEach(() => {
  clock = Date.now();
  jest.spyOn(Date, "now").mockImplementation(() => clock);
});
afterEach(() => jest.restoreAllMocks());

function Home() {
  const navigation = useNavigation();
  return (
    <Text accessibilityRole="button" onPress={() => navigation.navigate("Workout" as never)}>
      Open
    </Text>
  );
}

const press = async (name: string | RegExp) => {
  clock += 500;
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};

async function draw() {
  const store = mockStore();
  const exercises = mockExercises();
  const body = liveBody(store, exercises);
  workout = mockWorkout(store, body);
  const routine = {
    ...{ id: "r1", name: "Upper", folder: null, sport: "lift" as const },
    exercises: [{ ...routineExercise(byId(BENCH)!), sets: 3 }],
  };
  await workout.start(routine, momentOf(new Date()).day, []);
  drawScreen(Home, { Workout }, { body, workout, exercises });
  await press("Open");
}
const sets = () => workout.running()!.session.exercises.flatMap((e) => e.sets);
const tickSet = async (number: number) => {
  fireEvent.press(screen.getByRole("checkbox", { name: `${NAME}, set ${number} done` }));
  await moment();
};
const options = () => press(`Options for ${NAME}`);

const number = (n: number) => press(`Options for ${NAME}, set ${n}`);
const remove = async () => {
  await options();
  await press("Remove exercise");
};

it("removes the set whose number was tapped, ticked or not, and Undo brings it back", async () => {
  await draw();
  await tickSet(1);
  const before = sets();
  await number(1);
  await press("Remove set");
  expect(screen.getByText(`Set 1 of ${NAME} removed.`)).toBeOnTheScreen();
  expect(sets().map((s) => s.id)).toEqual([before[1]!.id, before[2]!.id]);
  // A removed set isn't missing
  expect(workout.running()!.removed?.[BENCH]).toBe(1);
  await press("Undo");
  expect(sets()).toEqual(before);
  expect(workout.running()!.removed?.[BENCH]).toBe(0);
});

it("doesn't take the second of two quick taps on a number for Remove set", async () => {
  await draw();
  await number(1);
  fireEvent.press(screen.getByRole("button", { name: "Remove set" }));
  await moment();
  expect(sets()).toHaveLength(3);
  await press("Remove set");
  expect(sets()).toHaveLength(2);
});

it("removes an exercise with its ticked sets, and Undo brings it back", async () => {
  await draw();
  await tickSet(1);
  const before = sets();
  await remove();
  expect(screen.getByText(`${NAME} removed.`)).toBeOnTheScreen();
  expect(sets()).toHaveLength(0);
  expect(screen.getByRole("button", { name: "Add exercise" })).toBeOnTheScreen();
  await press("Undo");
  expect(sets()).toEqual(before);
});

it("moves an exercise down, and the next set follows", async () => {
  await draw();
  await press("Add exercise");
  await act(async () => {
    await workout.add(routineExercise(byId(SQUAT)!), momentOf(new Date()).day, false);
  });
  await options();
  expect(screen.getByRole("button", { name: "Move up" })).toBeDisabled();
  await press("Move down");
  expect(workout.running()!.session.exercises.map((e) => e.key)).toEqual([SQUAT, BENCH]);
});

it("says Added when a swap finds every set ticked", async () => {
  await draw();
  for (const n of [1, 2, 3]) await tickSet(n);
  await options();
  await press("Swap");
  const other = similar(BENCH, { injuries: [], marks: [], trained: {} } as never)[0]!;
  await press(new RegExp(`^${other.name}`));
  expect(screen.getByText("Added.")).toBeOnTheScreen();
});

it("says kg in the empty weight field of a ticked set", async () => {
  await draw();
  expect(screen.queryAllByText("kg", { exact: true })).not.toHaveLength(0);
  const words = () => screen.queryAllByText("kg").length;
  const atStart = words();
  await tickSet(1);
  // Every empty field says it, also before the tick
  expect(words()).toBe(atStart);
});
