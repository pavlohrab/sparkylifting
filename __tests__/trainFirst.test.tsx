import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { momentOf } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { Train } from "../src/screens/Train";
import { mockHistory } from "../src/services/mockHistory";
import { mockRoutines } from "../src/services/mockRoutines";
import { mockSwims } from "../src/services/mockSwims";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const press = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole("button", { name }));
  await act(moment);
};
const Cardio = () => <Text>Cardio screen</Text>;
const Swim = () => <Text>Swim screen</Text>;

test("Start an empty workout asks what for", async () => {
  const swims = mockSwims({ on: true });
  const startEmpty = jest.fn(async () => ({ state: "started" }) as const);
  await drawScreen(Train, { Swim, Cardio }, { swims: { ...swims, startEmpty } });
  await act(moment);
  await press("Start an empty workout");
  expect(screen.getByRole("button", { name: "Lifting" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Cardio" })).toBeTruthy();
  await press("Pool");
  expect(startEmpty).toHaveBeenCalled();
  expect(screen.getByText("Swim screen")).toBeTruthy();
});

test("Without a plan the first card has the routine that was never done", async () => {
  const lift = (name: string): Routine => ({
    ...{ id: name, name, folder: null, sport: "lift" },
    exercises: [routineExercise(byId("barbell-bench-press")!)],
  });
  const routines = mockRoutines();
  await routines.save(lift("Push"));
  await drawScreen(Train, {}, { routines });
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
  await drawScreen(Train, {}, { routines, history: { ...history, past, onDay } });
  await act(moment);
  await press(/^Workouts of /);
  expect(onDay).toHaveBeenCalledWith(today);
});
