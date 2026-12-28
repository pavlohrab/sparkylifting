import { fireEvent, screen } from "@testing-library/react-native";
import { readHevy } from "../src/core/hevyCsv";
import { ImportHevy } from "../src/screens/ImportHevy";
import { Settings } from "../src/screens/Settings";
import { liveHevy } from "../src/services/liveHevy";
import type { HevyServices } from "../src/services/hevyTypes";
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

async function draw(text: string, slow: Partial<HevyServices> = {}, store = mockStore()) {
  const routines = liveRoutines(store);
  const hevy = { ...liveHevy(store, routines), pick: async () => readHevy(text), ...slow };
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
  screen.getByText("This isn’t a workout export from Hevy.");
  screen.getByRole("button", { name: "Choose the file" });
  expect(await store.rows()).toEqual([]);
});

test("says that it reads, and no file is chosen twice", async () => {
  const pick = jest.fn(() => new Promise<null>(() => {}));
  await draw(TWICE, { pick });
  fireEvent.press(screen.getByRole("button", { name: "Reading the file…" }));
  expect(pick).toHaveBeenCalledTimes(1);
});

test("Back while it saves leaves the person on Settings, with the toast", async () => {
  const store = mockStore();
  const live = liveHevy(store, liveRoutines(store));
  let go = () => {};
  const held = new Promise<void>((done) => (go = done));
  const bring = jest.fn(async (...args: Parameters<HevyServices["bring"]>) => {
    await held;
    return live.bring(...args);
  });
  await draw(TWICE, { bring }, store);
  fireEvent.press(screen.getByRole("button", { name: "Import 2 workouts" }));
  fireEvent.press(screen.getByRole("button", { name: "Importing…" }));
  fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await moment();
  const errors = jest.spyOn(console, "error").mockImplementation(() => {});
  go();
  await moment();
  screen.getByText("2 workouts imported.");
  screen.getByRole("button", { name: "Import from Hevy" });
  expect(bring).toHaveBeenCalledTimes(1);
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});

test("adds the routines when all workouts are here", async () => {
  const store = mockStore();
  const read = readHevy(TWICE);
  if ("problem" in read) throw new Error(read.problem);
  const live = liveHevy(store, liveRoutines(store));
  await live.bring(await live.look(read.workouts), []);
  const { routines } = await draw(TWICE, {}, store);
  screen.getByText("All of them are already here.");
  expect(screen.queryByText("2 are already here.")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Add 1 routine" }));
  await moment();
  expect(await routines.list()).toHaveLength(1);
  expect(await store.list("workout")).toHaveLength(2);
  screen.getByText("1 routine added.");
});
