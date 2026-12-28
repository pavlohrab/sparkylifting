import { fireEvent, screen } from "@testing-library/react-native";
import { Appearance } from "react-native";
import { TrainingRows } from "../src/screens/TrainingRows";
import { mockReminders } from "../src/services/mockReminders";
import { mockSettings } from "../src/services/mockSettings";
import { mockWorkout } from "../src/services/mockWorkout";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const reminders = mockReminders();
const settings = mockSettings();
const workout = mockWorkout();

beforeEach(async () => {
  drawScreen(TrainingRows, {}, { reminders, settings, workout });
  await moment();
});

const press = async (name: string | RegExp, role: "button" | "switch" = "button") => {
  fireEvent.press(screen.getByRole(role, { name }));
  await moment();
};

test("Suggest the next weight is switched off, and the workout hears of it", async () => {
  const changed = jest.spyOn(workout, "suggestChanged");
  await press("Suggest the next weight", "switch");
  expect((await settings.training()).suggest).toBe(false);
  expect(changed).toHaveBeenCalled();
});

test("another way to note the effort is chosen", async () => {
  await press(/^Effort after a set/);
  await press(/^RPE/);
  expect((await settings.training()).effort).toBe("rpe");
});

test("a muscle is no longer watched", async () => {
  await press(/^Muscles to watch, 13 of 13/);
  await press("Calves");
  expect((await reminders.read()).watched).not.toContain("calves");
  expect(screen.getByText("12 of 13", { includeHiddenElements: true })).toBeOnTheScreen();
});

test("the weekly goal gets one set more", async () => {
  await press(/^Weekly goal for each muscle, 10 sets/);
  await press("More weekly goal");
  expect((await reminders.read()).goal).toBe(11);
});

test("Dark theme is switched on", async () => {
  const set = jest.spyOn(Appearance, "setColorScheme").mockImplementation(() => {});
  await press("Dark theme", "switch");
  expect(set).toHaveBeenCalledWith("dark");
  expect((await settings.training()).dark).toBe(true);
});

test("two muscles that are tapped one right after the other are both kept", async () => {
  await press(/^Muscles to watch/);
  fireEvent.press(screen.getByRole("button", { name: "Chest" }));
  fireEvent.press(screen.getByRole("button", { name: "Lats" }));
  await moment();
  const { watched } = await reminders.read();
  expect(watched).not.toContain("chest");
  expect(watched).not.toContain("lats");
});
