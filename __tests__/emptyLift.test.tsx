/** A lifting workout that begins with no exercise. */
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { type Injury, momentOf } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import { tick } from "../src/core/running";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { ChooseExercise } from "../src/screens/ChooseExercise";
import { Ready } from "../src/screens/Ready";
import { Train } from "../src/screens/Train";
import { Workout } from "../src/screens/Workout";
import { WorkoutBar } from "../src/screens/WorkoutBar";
import { toHealthRecords } from "../src/services/healthRecords";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";
import { later, plus } from "./helpers/plus";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const PRESS = "barbell-overhead-press";
const BENCH = "barbell-bench-press";
const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
  from: { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" },
  to: null,
};

let store: LocalStore;
let workout: WorkoutServices;

const Tab = createBottomTabNavigator();
const Tabs = () => (
  <>
    <Tab.Navigator screenOptions={{ headerShown: false }}>
      <Tab.Screen name="Train" component={Train} />
    </Tab.Navigator>
    <WorkoutBar onHeight={() => {}} />
  </>
);

async function draw(injuries: Injury[] = [], given?: WorkoutServices) {
  const body = mockBody({ injuries });
  workout = given ?? mockWorkout(store, body);
  await drawScreen(
    Tabs,
    { Ready, Workout, ChooseExercise, Finish: () => <Text>Finish</Text> },
    { body, workout },
  );
  await moment();
}

const press = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole("button", { name }));
  await act(moment);
};
const startEmpty = () => plus("Lifting", "Start an empty workout");
const keys = () => workout.running()?.session.exercises.map((e) => e.key);
async function add(name: string) {
  later();
  await press("Add exercise");
  await fireEvent.changeText(screen.getByLabelText("Search exercises"), name);
  await act(moment);
  later();
  await fireEvent.press(screen.getByRole("checkbox", { name: new RegExp(`^${name},`) }));
  await act(moment);
  await press("Add 1 exercise");
}
const run = (ids: string[]) =>
  act(async () => {
    const exercises = ids.map((id) => routineExercise(byId(id)!));
    const routine = { id: "r1", name: "Upper", folder: null, sport: "lift" as const, exercises };
    await workout.start(routine, momentOf(new Date()).day, []);
  });

beforeEach(() => {
  store = mockStore();
});

test("Start an empty workout opens it at once, with one sentence and Add exercise", async () => {
  await draw();
  await startEmpty();
  expect(workout.running()?.session.name).toBe("Workout");
  expect(keys()).toEqual([]);
  expect(screen.getByText("No exercises yet.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add exercise" })).toBeTruthy();
  expect(screen.queryByText("0 of 0")).toBeNull();
  expect(screen.getByText("Time")).toBeTruthy();
});

test("the bar at the bottom shows an empty workout", async () => {
  await draw();
  await act(async () => {
    const routine = { id: "x", name: "Workout", folder: null, sport: "lift" as const };
    await workout.start({ ...routine, exercises: [] }, momentOf(new Date()).day, []);
  });
  expect(screen.getByRole("button", { name: /^Workout/ })).toBeTruthy();
  expect(screen.getByText("No exercises yet")).toBeTruthy();
});

test("an empty workout is there again after the app was killed", async () => {
  await draw();
  await startEmpty();
  const again = mockWorkout(store, mockBody());
  await again.resume();
  expect(again.running()?.session).toEqual(workout.running()!.session);
});

test("the first exercise comes from the full list, with several marked", async () => {
  await draw();
  await startEmpty();
  await add("Barbell Bench Press");
  expect(keys()).toEqual([BENCH]);
  expect(screen.queryByText("No exercises yet.")).toBeNull();
});

test("the first exercise asks about an injured shoulder before it comes in", async () => {
  await draw([shoulder]);
  await startEmpty();
  await add("Barbell Overhead Press");
  expect(keys()).toEqual([]);
  expect(screen.getByText("Not today. It loads your left shoulder.")).toBeTruthy();
  later();
  await press("Do as planned");
  expect(keys()).toEqual([]);
  later();
  await press("Leave it out");
  expect(keys()).toEqual([]);
  await add("Barbell Overhead Press");
  later();
  await press("Do as planned");
  later();
  await press("Do it anyway");
  expect(keys()).toEqual([PRESS]);
});

test("while another one runs it asks at once, and one tap replaces it", async () => {
  await draw();
  await run([BENCH]);
  await startEmpty();
  expect(screen.getByRole("header", { name: "Upper is still running" })).toBeTruthy();
  expect(workout.running()?.session.name).toBe("Upper");
  await press("Discard Upper and start Lifting");
  expect(workout.running()?.session.name).toBe("Workout");
  expect(keys()).toEqual([]);
});

test("another start says that an empty one has no exercises yet", async () => {
  await draw();
  await act(async () => {
    const routine = { id: "x", name: "Workout", folder: null, sport: "lift" as const };
    await workout.start({ ...routine, exercises: [] }, momentOf(new Date()).day, []);
  });
  await startEmpty();
  expect(screen.getByText("You haven’t added any exercises.")).toBeTruthy();
});

test("a workout that began empty is saved and sent like any other", async () => {
  await draw();
  await startEmpty();
  await add("Barbell Bench Press");
  const set = workout.running()!.session.exercises[0]!.sets[0]!;
  await act(async () => {
    await workout.change((r) => ({
      ...r,
      session: tick(r.session, set.id, new Date().toISOString()),
    }));
    await workout.finish({ feel: null, hurt: null, repeat: [] }, momentOf(new Date()).day);
  });
  const [record] = await store.workoutsSince("2000-01-01");
  expect(record).toMatchObject({
    ...{ name: "Workout", sport: "lift", routineId: null },
    exercises: [{ key: BENCH }],
  });
  expect(toHealthRecords(record as WorkoutRecord, 1, "Europe/Warsaw").session).toBeTruthy();
});
