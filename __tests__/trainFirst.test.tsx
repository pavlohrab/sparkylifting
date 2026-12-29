import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { momentOf } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { Ready } from "../src/screens/Ready";
import { Train } from "../src/screens/Train";
import { mockHistory } from "../src/services/mockHistory";
import { mockRoutines } from "../src/services/mockRoutines";
import { mockSettings } from "../src/services/mockSettings";
import { mockSwims } from "../src/services/mockSwims";
import { drawScreen, moment } from "./helpers/drawScreen";

import { sportTab } from "./helpers/plus";
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const press = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole("button", { name }));
  await act(moment);
};
const Cardio = () => <Text>Cardio screen</Text>;
const Swim = () => <Text>Swim screen</Text>;

test("the plus starts an empty pool training in two taps and a tab", async () => {
  const swims = mockSwims({ on: true });
  const startEmpty = jest.fn(async () => ({ state: "started" }) as const);
  await drawScreen(Train, { Ready, Swim, Cardio }, { swims: { ...swims, startEmpty } });
  await act(moment);
  await press("Start or add");
  await sportTab("Pool");
  await press("Start an empty workout");
  expect(startEmpty).toHaveBeenCalled();
  expect(screen.getByText("Swim screen")).toBeTruthy();
});

test("the plus keeps the last tab, and an empty cardio workout asks for no plan", async () => {
  const settings = mockSettings({ training: { sport: "Cardio" } });
  await drawScreen(Train, { Ready, Cardio }, { settings });
  await act(moment);
  await press("Start or add");
  await press("Start an empty workout");
  expect(screen.getByText("Cardio screen")).toBeTruthy();
});

test("Ready-made routines of the plus opens them on the tab of the sheet", async () => {
  await drawScreen(Train, { Ready }, { swims: mockSwims({ on: true }) });
  await act(moment);
  await press("Start or add");
  await sportTab("Cardio");
  await press("Ready-made routines");
  expect(screen.getByRole("header", { name: "Ready-made routines" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Treadmill" })).toBeTruthy();
});

test("A new cardio routine asks for its machine", async () => {
  const CardioRoutine = () => <Text>Cardio routine screen</Text>;
  await drawScreen(Train, { Ready, CardioRoutine });
  await act(moment);
  await press("Start or add");
  await sportTab("Cardio");
  await press("New empty routine");
  await press("Treadmill");
  expect(screen.getByText("Cardio routine screen")).toBeTruthy();
});

test("Without a plan the first card has the routine that was never done", async () => {
  const lift = (name: string): Routine => ({
    ...{ id: name, name, folder: null, sport: "lift" },
    exercises: [routineExercise(byId("barbell-bench-press")!)],
  });
  const routines = mockRoutines();
  await routines.save(lift("Push"));
  await drawScreen(Train, { Ready }, { routines });
  await act(moment);
  expect(screen.getByRole("header", { name: "Push" })).toBeTruthy();
});

test("A tap on a day of the week opens its workouts", async () => {
  const today = momentOf(new Date()).day;
  const history = mockHistory();
  const onDay = jest.fn(async () => []);
  const past = async () => ({ ...(await history.past(1, today)), days: [today] });
  const routines = mockRoutines();
  await routines.save({
    ...{ id: "p", name: "Push", folder: null, sport: "lift" },
    exercises: [routineExercise(byId("barbell-bench-press")!)],
  });
  await drawScreen(Train, { Ready }, { routines, history: { ...history, past, onDay } });
  await act(moment);
  await press(/^Workouts of /);
  expect(onDay).toHaveBeenCalledWith(today);
});
