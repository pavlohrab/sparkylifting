import { useNavigation } from "@react-navigation/native";
import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { momentOf } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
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

it("removes a set from the options, and Undo brings it back", async () => {
  await draw();
  const before = sets();
  await options();
  await press("Remove set");
  expect(screen.getByText(`Set 3 of ${NAME} removed.`)).toBeOnTheScreen();
  expect(sets()).toHaveLength(2);
  await press("Undo");
  expect(sets()).toEqual(before);
});

it("removes an exercise with its ticked sets, and Undo brings it back", async () => {
  await draw();
  await tickSet(1);
  const before = sets();
  await options();
  await press("Remove exercise");
  expect(screen.getByText(`${NAME} removed.`)).toBeOnTheScreen();
  expect(sets()).toHaveLength(0);
  expect(screen.getByRole("button", { name: "Add exercise" })).toBeOnTheScreen();
  await press("Undo");
  expect(sets()).toEqual(before);
});

it("does not offer Remove set when every set is ticked", async () => {
  await draw();
  for (const n of [1, 2, 3]) await tickSet(n);
  await options();
  expect(screen.queryByRole("button", { name: "Remove set" })).toBeNull();
  expect(screen.getByRole("button", { name: "Remove exercise" })).toBeOnTheScreen();
});

it("says kg in the empty weight field of a ticked set", async () => {
  await draw();
  expect(screen.queryByText("kg", { exact: true })).not.toBeNull();
  const words = () => screen.queryAllByText("kg").length;
  const atStart = words();
  await tickSet(1);
  expect(words()).toBe(atStart + 1);
});
