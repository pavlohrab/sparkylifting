import { fireEvent, screen } from "@testing-library/react-native";
import { readHevy } from "../src/core/hevyCsv";
import { ImportHevy } from "../src/screens/ImportHevy";
import { Settings } from "../src/screens/Settings";
import { liveHevy } from "../src/services/liveHevy";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";
import { hevyCsv } from "./helpers/hevyFile";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `id-${++mockIds}` }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));

const TWICE = hevyCsv({}, { start: "20 Dec 2026, 10:00" });

async function draw(text: string) {
  const store = mockStore();
  const routines = liveRoutines(store);
  const hevy = { ...liveHevy(store, routines), pick: async () => readHevy(text) };
  drawScreen(Settings, { ImportHevy }, { hevy, routines });
  fireEvent.press(await screen.findByRole("button", { name: "Import from Hevy" }));
  await moment();
  return { store, routines };
}

test("shows the file, then imports it and can undo it", async () => {
  const { store, routines } = await draw(TWICE);
  screen.getByText("2 workouts, 20 Dec to 27 Dec");
  expect(await store.rows()).toEqual([]);
  fireEvent.press(screen.getByRole("button", { name: "Import 2 workouts" }));
  await moment();
  expect(await store.list("workout")).toHaveLength(2);
  expect(await routines.list()).toHaveLength(1);
  fireEvent.press(screen.getByRole("button", { name: "Undo" }));
  await moment();
  expect(await store.list("workout")).toEqual([]);
  expect(await routines.list()).toEqual([]);
});

test("leaves out a routine whose switch is off", async () => {
  const { routines } = await draw(TWICE);
  fireEvent.press(screen.getByRole("switch", { name: "Push day, 1 exercise" }));
  fireEvent.press(screen.getByRole("button", { name: "Import 2 workouts" }));
  await moment();
  expect(await routines.list()).toEqual([]);
});

test("says what is wrong with another file", async () => {
  const { store } = await draw("date,steps\n1,2\n");
  screen.getByText("This isn't a workout export from Hevy.");
  screen.getByRole("button", { name: "Choose the file" });
  expect(await store.rows()).toEqual([]);
});
