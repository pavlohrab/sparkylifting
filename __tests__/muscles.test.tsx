import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as ReactNative from "react-native";
import { App } from "../src/App";
import type { DoneExercise, WorkoutRecord } from "../src/core/workoutTypes";
import { Progress } from "../src/screens/Progress";
import { liveHistory } from "../src/services/liveHistory";
import { mockExercises } from "../src/services/mockExercises";
import { mockReminders } from "../src/services/mockReminders";
import { mockStore } from "../src/services/store/mockStore";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-navigation-bar", () => ({ setStyle: jest.fn() }));
jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));

// A Monday, so the day before it is in the week before
const MONDAY = new Date(2026, 11, 28, 12);
const SUNDAY = "2026-12-27";

const set = (warmup = false) => ({ kg: 50, reps: 8, seconds: null, warmup });
const exercise = (key: string, sets: ReturnType<typeof set>[]) =>
  ({
    entryId: key,
    key,
    name: key,
    pain: null,
    planned: sets.length,
    sets,
  }) as unknown as DoneExercise;
const workout = (id: string, date: string, exercises: DoneExercise[]): WorkoutRecord => ({
  id,
  date,
  startedAt: `${date}T10:00:00Z`,
  finishedAt: `${date}T11:00:00Z`,
  name: "Push",
  sport: "lift",
  routineId: null,
  feel: null,
  pain: false,
  exercises,
});
const bench = (...sets: ReturnType<typeof set>[]) => exercise("barbell-bench-press", sets);

const own = [
  {
    id: "own-1",
    name: "Wrist roll",
    muscles: { main: ["forearms" as const], helping: [] },
    equipment: [],
    metric: "reps" as const,
  },
  { id: "own-2", name: "Unknown", muscles: null, equipment: [], metric: "reps" as const },
];

async function show(...workouts: WorkoutRecord[]) {
  const store = mockStore(
    workouts.map((value) => ({ kind: "workout" as const, id: value.id, value })),
  );
  const history = liveHistory(store, mockExercises({ own }));
  drawScreen(Progress, {}, { history });
  await moment();
}
const tile = (name: RegExp) => screen.queryByRole("button", { name });
const fillOf = (region: string) => screen.getByTestId(region).props.fill as string;

beforeEach(() => {
  jest.useFakeTimers({ now: MONDAY, advanceTimers: true });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("warm-ups don't count", async () => {
  await show(workout("a", "2026-12-28", [bench(set(true), set(), set(), set())]));
  expect(tile(/^Chest, 3 of 10 sets$/)).toBeTruthy();
});

test("an own exercise counts with its muscles, and one without them counts nothing", async () => {
  await show(
    workout("a", "2026-12-28", [exercise("own-1", [set(), set()]), exercise("own-2", [set()])]),
  );
  expect(tile(/^Forearms, 2 of 10 sets$/)).toBeTruthy();
  expect(screen.queryAllByRole("button", { name: /, [1-9][\d.]* of 10 sets$/ })).toHaveLength(1);
});

test("a workout on Sunday isn't in the week that starts the day after", async () => {
  await show(
    workout("a", SUNDAY, [bench(set(), set(), set())]),
    workout("b", "2026-12-28", [bench(set())]),
  );
  expect(tile(/^Chest, 1 of 10 sets$/)).toBeTruthy();
});

test("a muscle that got its goal says so", async () => {
  await show(workout("a", "2026-12-28", [bench(...Array.from({ length: 10 }, () => set()))]));
  expect(tile(/^Chest, 10 of 10 sets$/)).toBeTruthy();
  expect(screen.getByText("Goal reached")).toBeTruthy();
});

test("before the first workout it leads to Train", async () => {
  await show();
  expect(screen.getByText("Your first workout fills this in")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Go to Train" })).toBeTruthy();
});

test("in dark mode a trained and an untrained muscle have different colors", async () => {
  jest.spyOn(ReactNative, "useColorScheme").mockReturnValue("dark");
  await show(workout("a", "2026-12-28", [bench(set())]));
  expect(fillOf("front chest")).not.toBe(fillOf("front quads"));
});

test("tapping a muscle opens Exercises with that filter, and back returns", async () => {
  const listeners: (() => unknown)[] = [];
  jest.spyOn(ReactNative.BackHandler, "addEventListener").mockImplementation((_, listener) => {
    const own = () => listener({ type: "hardwareBackPress", timeStamp: 0 });
    listeners.push(own);
    return { remove: () => void listeners.splice(listeners.indexOf(own), 1) };
  });
  jest.useRealTimers();
  const db = createRawTestDb();
  const store = await openStore(db);
  await store.write([
    { kind: "setting", id: "started", value: true },
    {
      kind: "workout",
      id: "a",
      value: workout("a", new Date().toLocaleDateString("sv"), [bench(set())]),
    },
  ]);
  jest.mocked(openFile).mockImplementation(() => openStore(db));
  render(<App />);
  await screen.findByText("You have no routines yet.");
  const go = async (name: string | RegExp) => {
    fireEvent.press(screen.getByRole("button", { name }));
    await moment();
  };
  await go("Progress");
  await go(/^Chest, 1 of 10 sets$/);
  expect(screen.getByRole("button", { name: "Exercises", selected: true })).toBeTruthy();
  await go("Remove Chest");
  await go("Progress");
  await go(/^Chest, 1 of 10 sets$/);
  expect(screen.getByRole("button", { name: "Remove Chest" })).toBeTruthy();
  act(() => void listeners.toReversed().some((listener) => listener()));
  await moment();
  expect(screen.getByRole("button", { name: "Progress", selected: true })).toBeTruthy();
});

test("Progress counts the muscles that you watch", async () => {
  const reminders = mockReminders();
  await reminders.setWatched(["chest", "lats"]);
  const value = workout("one", "2026-12-28", [bench(set(), set())]);
  const store = mockStore([{ kind: "workout", id: value.id, value }]);
  const history = liveHistory(store, mockExercises({ own }));
  drawScreen(Progress, {}, { history, reminders });
  await moment();
  expect(screen.getByText("0 of 2")).toBeOnTheScreen();
});
