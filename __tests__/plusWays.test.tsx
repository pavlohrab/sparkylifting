/** The ways through the plus on Train that a person can take wrong, too quickly or in between. */
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Button, StyleSheet, Text } from "react-native";
import { momentOf } from "../src/core/body";
import { PARTS } from "../src/core/poolParts";
import { Plans } from "../src/screens/Plans";
import { PoolRoutine } from "../src/screens/PoolRoutine";
import { Ready } from "../src/screens/Ready";
import { Train } from "../src/screens/Train";
import { WorkoutBar } from "../src/screens/WorkoutBar";
import { mockBody } from "../src/services/mockBody";
import { mockRoutines } from "../src/services/mockRoutines";
import { mockStore } from "../src/services/store/mockStore";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { drawScreen, moment } from "./helpers/drawScreen";
import { later, openPlus, plus, startMuscles } from "./helpers/plus";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const press = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole("button", { name }));
  await act(moment);
};
const header = (name: string) => screen.queryByRole("header", { name });
const named = (name: string) => {
  const Named = () => <Text>{`${name} screen`}</Text>;
  return Named;
};

test("the second of two quick taps on the plus neither chooses a row nor closes the sheet", async () => {
  await drawScreen(Train, { Ready, Builder: named("Builder") });
  await act(moment);
  later();
  await press("Start or add");
  await press("New empty routine");
  expect(screen.queryByText("Builder screen")).toBeNull();
  await fireEvent.press(screen.getByTestId("beside", { includeHiddenElements: true }));
  await act(moment);
  expect(header("Start or add")).toBeTruthy();
  later();
  await press("New empty routine");
  expect(screen.getByText("Builder screen")).toBeTruthy();
});

test("a second quick tap on New empty routine chooses no machine", async () => {
  await drawScreen(Train, { Ready, CardioRoutine: named("Cardio routine") });
  await act(moment);
  await openPlus();
  await fireEvent.press(
    screen.queryByRole("tab", { name: "Cardio" }) ?? screen.getByRole("button", { name: "Cardio" }),
  );
  await act(moment);
  await press("New empty routine");
  await press("Treadmill");
  expect(screen.queryByText("Cardio routine screen")).toBeNull();
});

test("two quick taps open a ready-made plan once", async () => {
  await drawScreen(Train, { Ready, Plans: named("Plan") });
  await act(moment);
  await plus("Lifting", "Ready-made routines");
  const [plan] = screen.getAllByRole("button", { name: /days a week/ });
  await act(async () => {
    fireEvent.press(plan!);
    fireEvent.press(plan!);
  });
  await act(moment);
  expect(screen.getAllByText("Plan screen", { includeHiddenElements: true })).toHaveLength(1);
});

test("an empty pool training asks about the running workout, as lifting does", async () => {
  const swims = mockSwims({ on: true });
  const startEmpty = async () => ({ state: "running", name: "Push" }) as const;
  await drawScreen(Train, { Ready }, { swims: { ...swims, startEmpty } });
  await act(moment);
  await plus("Pool", "Start an empty workout");
  expect(header("Push is still running")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Discard Push and start Pool" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Back to Push" })).toBeTruthy();
});

test("a pool training with a part is never said to have none", async () => {
  const [store, body] = [mockStore(), mockBody()];
  const workout = mockWorkout(store, body);
  const swims = mockSwims({ on: true }, store, body, workout);
  await swims.startEmpty(momentOf(new Date()).day);
  await swims.addPart(PARTS.steady.usual);
  const [card] = (await swims.running(momentOf(new Date()).day))!;
  // As a part that the body closes
  const running = async () => [{ ...card!, of: 0 }];
  const WithBar = () => (
    <>
      <Train />
      <WorkoutBar onHeight={() => {}} />
    </>
  );
  await drawScreen(WithBar, { Ready }, { swims: { ...swims, running }, body, workout });
  await act(moment);
  expect(screen.queryByText("No parts yet")).toBeNull();
  await plus("Lifting", "Start an empty workout");
  expect(screen.getByText("You haven’t ticked any parts.")).toBeTruthy();
});

const sportColor = () =>
  (StyleSheet.flatten(screen.getByTestId("sport").props.style) as { backgroundColor: string })
    .backgroundColor;

test("a water polo part makes the new pool routine water polo, and the parts keep their order", async () => {
  const routines = mockRoutines();
  const swims = mockSwims({ on: true, level: 400 });
  await drawScreen(Train, { Ready, PoolRoutine }, { routines, swims });
  await act(moment);
  await plus("Pool", "New empty routine");
  expect(header("New pool routine")).toBeTruthy();
  const before = sportColor();
  await press("Add parts");
  await press(/^Eggbeater hold, /);
  await press(/^Add \d/);
  // Done under the finger takes no second quick tap
  await act(() => new Promise((done) => setTimeout(done, 600)));
  expect(header("From water polo")).toBeTruthy();
  await press("Done");
  expect(sportColor()).not.toBe(before);
  await fireEvent.changeText(screen.getByLabelText("Routine name"), "Legs");
  await press("Save");
  expect(await routines.list()).toMatchObject([
    { name: "Legs", sport: "polo", folder: "Water polo", parts: [{ part: PARTS.egg.usual.part }] },
  ]);
});

test("a new routine from the ready-made ones is saved and shows on Train", async () => {
  const routines = mockRoutines();
  const swims = mockSwims({ on: true, level: 400 });
  await drawScreen(Train, { Ready, PoolRoutine }, { routines, swims });
  await act(moment);
  await plus("Pool", "Ready-made routines");
  await press("Save as routine");
  await press("Save");
  expect(header("Ready-made routines")).toBeNull();
  expect(header("Train")).toBeTruthy();
  expect(await routines.list()).toHaveLength(1);
});

test("a plan of which nothing is left today leads to the ready-made routines", async () => {
  const start = async () => ({ state: "left-out", items: [] }) as never;
  const workout = { ...mockWorkout(mockStore()), start };
  await drawScreen(Plans, { Plans, Ready }, { workout });
  await act(moment);
  await fireEvent.press(screen.getAllByRole("button", { name: /days a week/ })[0]!);
  await act(moment);
  await press("Start");
  expect(header("Left out today")).toBeTruthy();
  await press("Ready-made routines");
  expect(header("Ready-made routines")).toBeTruthy();
});

test("Back from a workout that began in the ready-made ones leads to Train", async () => {
  const Workout = ({ navigation }: { navigation: { goBack: () => void } }) => (
    <Button title="Back from the workout" onPress={navigation.goBack} />
  );
  await drawScreen(Train, { Ready, Workout });
  await act(moment);
  await startMuscles();
  await press("Back from the workout");
  expect(header("Ready-made routines")).toBeNull();
  expect(header("Train")).toBeTruthy();
});
