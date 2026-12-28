import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { Text } from "react-native";
import * as Reanimated from "react-native-reanimated";
import * as SafeArea from "react-native-safe-area-context";
import { App } from "../src/App";
import { byId } from "../src/catalog/types";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { Train } from "../src/screens/Train";
import { Workout } from "../src/screens/Workout";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import type { RestAlarm } from "../src/services/restAlarm";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-navigation-bar", () => ({ setStyle: jest.fn() }));
jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/services/liveConnection", () => ({
  ...jest.requireActual("../src/services/liveConnection"),
  liveConnection: () => ({ onStart: async () => {}, account: async () => null }),
}));

const BENCH = "barbell-bench-press";
const INCLINE = "barbell-incline-bench-press";

const lift = (id: string, supersetGroup: number | null = null) => ({
  ...routineExercise(byId(id)!),
  supersetGroup,
});
const routineOf = (...exercises: ReturnType<typeof lift>[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});

let workout: WorkoutServices;
const alarm: jest.Mocked<RestAlarm> = {
  set: jest.fn<Promise<void>, [string | null]>(async () => {}),
  exact: jest.fn(async () => true),
  openExactSettings: jest.fn(async () => {}),
};

// The file of the app has loaded once, before any test.
const handler = jest.mocked(Notifications.setNotificationHandler).mock.calls[0]?.[0];

beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const press = async (name: string) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};

async function draw(routine: Routine) {
  const store = mockStore();
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  const body = mockBody();
  workout = mockWorkout(store, body, alarm);
  drawScreen(
    Train,
    { Workout, Exercise: () => <Text>How to is open</Text> },
    { routines: liveRoutines(store), plan: mockPlan({}, store), body, workout },
  );
  await moment();
  await press("Start Upper");
  return { store, body };
}

const tickBox = (set: number, name = "Barbell Bench Press") =>
  screen.getByRole("checkbox", { name: `${name}, set ${set} done` });
const tick = (set: number, name?: string) => fireEvent.press(tickBox(set, name));
const restBar = () => screen.queryByTestId("rest");
const session = () => workout.running()!.session;
const pass = (ms: number) => act(async () => void jest.advanceTimersByTime(ms));
const length = () => session().rest!.seconds;
const clockOf = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

test("ticking a set shows the rest bar, and ticking it again takes it away", async () => {
  await draw(routineOf(lift(BENCH)));
  expect(restBar()).toBeNull();
  jest.useFakeTimers();
  tick(1);
  expect(restBar()).toBeOnTheScreen();
  expect(screen.getByText(clockOf(length()))).toBeOnTheScreen();
  expect(screen.getByText("Rest, then your next set")).toBeOnTheScreen();
  await pass(2000);
  expect(screen.getByText(clockOf(length() - 2))).toBeOnTheScreen();
  tick(1);
  expect(restBar()).toBeNull();
});

test("one tap gives 15 seconds more or less, and one tap skips", async () => {
  await draw(routineOf(lift(BENCH)));
  jest.useFakeTimers();
  tick(1);
  const whole = length();
  fireEvent.press(screen.getByRole("button", { name: "15 seconds more" }));
  expect(screen.getByText(clockOf(whole + 15))).toBeOnTheScreen();
  fireEvent.press(screen.getByRole("button", { name: "15 seconds less" }));
  expect(screen.getByText(clockOf(whole))).toBeOnTheScreen();
  fireEvent.press(screen.getByRole("button", { name: "Skip rest" }));
  expect(restBar()).toBeNull();
  expect(session().rest).toBeNull();
  expect(alarm.set).toHaveBeenLastCalledWith(null);
});

test("a superset starts the rest after its last exercise", async () => {
  await draw(routineOf(lift(BENCH, 1), lift(INCLINE, 1)));
  tick(1);
  expect(restBar()).toBeNull();
  tick(1, "Barbell Incline Bench Press");
  expect(restBar()).toBeOnTheScreen();
  expect(screen.getByText("Rest, then Barbell Bench Press")).toBeOnTheScreen();
});

test("the end of the rest takes the bar away and leaves its notification", async () => {
  await draw(routineOf(lift(BENCH)));
  jest.useFakeTimers();
  tick(1);
  const ms = length() * 1000;
  alarm.set.mockClear();
  await pass(ms - 1000);
  expect(restBar()).toBeOnTheScreen();
  await pass(1500);
  expect(restBar()).toBeNull();
  expect(session().rest).toBeNull();
  // Cancelling now would take the sound of an alarm that comes a moment late
  expect(alarm.set).not.toHaveBeenCalled();
});

test("the countdown follows the clock, also after the phone slept", async () => {
  await draw(routineOf(lift(BENCH)));
  jest.useFakeTimers();
  tick(1);
  const whole = length();
  jest.setSystemTime(Date.now() + 40_000);
  await pass(250);
  expect(screen.getByText(clockOf(whole - 40))).toBeOnTheScreen();
});

test("after resume in the middle of a rest, the bar has the time that is left", async () => {
  const { store, body } = await draw(routineOf(lift(BENCH)));
  tick(1);
  await moment();
  const { rest } = session();
  screen.unmount();

  jest.useFakeTimers({ now: Date.parse(rest!.endsAt) - 30_000 });
  workout = mockWorkout(store, body, alarm);
  await workout.resume();
  drawScreen(Workout, {}, { workout });
  await pass(0);
  expect(screen.getByText("0:30")).toBeOnTheScreen();
  expect(screen.getByText("Rest, then your next set")).toBeOnTheScreen();
  expect(session().rest).toEqual(rest);
});

test("Discard workout is in the menu, and asks once", async () => {
  await draw(routineOf(lift(BENCH)));
  tick(1);
  await press("Workout menu");
  await press("Discard workout");
  expect(screen.getByRole("header", { name: "Discard this workout?" })).toBeOnTheScreen();
  expect(screen.getByText("You ticked 1 set. It won’t be saved.")).toBeOnTheScreen();
  await press("Keep going");
  expect(workout.running()).not.toBeNull();

  await press("Workout menu");
  await press("Discard workout");
  await press("Discard workout");
  expect(workout.running()).toBeNull();
  expect(screen.getByRole("button", { name: "Start Upper" })).toBeOnTheScreen();
});

test("the question says when no sets are ticked", async () => {
  await draw(routineOf(lift(BENCH)));
  await press("Workout menu");
  await press("Discard workout");
  expect(screen.getByText("You haven’t ticked any sets.")).toBeOnTheScreen();
});

test("a tick has a small burst, and none with reduced motion", async () => {
  await draw(routineOf(lift(BENCH)));
  const tap = (set: number) => {
    const at = { nativeEvent: { pageX: 300, pageY: 400 } };
    fireEvent(tickBox(set), "touchStart", at);
    tick(set);
  };
  const burst = () => screen.queryByTestId("burst", { includeHiddenElements: true });
  jest.useFakeTimers();
  tap(1);
  expect(burst()).toBeOnTheScreen();
  await pass(800);
  expect(burst()).toBeNull();

  jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
  tap(2);
  expect(burst()).toBeNull();
});

/** The app with a running workout in its file. */
async function app() {
  const store = await openStore(createRawTestDb());
  await store.write([{ kind: "setting", id: "started", value: true }]);
  await mockWorkout(store).start(routineOf(lift(BENCH)), "2026-01-05", []);
  jest.mocked(openFile).mockResolvedValue(store);
  render(<App />);
  await moment();
}

const tap = {
  notification: { request: { content: { data: { url: "sparkylifting://workout" } } } },
} as unknown as Notifications.NotificationResponse;
const inWorkout = () => screen.queryByRole("button", { name: "Workout menu" });

test("a running workout is a bar above the tabs on every tab, and one tap goes back", async () => {
  await app();
  for (const name of [/Train/, /Exercises/, /Progress/, /Settings/]) {
    fireEvent.press(screen.getByRole("button", { name }));
    await moment();
    expect(screen.getByTestId("workout bar")).toBeOnTheScreen();
  }
  expect(screen.getByText("0 of 3 sets")).toBeOnTheScreen();
  const bar = within(screen.getByTestId("workout bar"));
  fireEvent.press(bar.getByRole("button", { name: "Back to Upper" }));
  await moment();
  expect(inWorkout()).toBeOnTheScreen();
});

test("a tap on the notification opens the workout", async () => {
  await app();
  expect(inWorkout()).toBeNull();
  const [listen] = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock
    .lastCall!;
  await act(async () => listen(tap));
  await moment();
  expect(inWorkout()).toBeOnTheScreen();
});

test("a tap on the notification that started the app opens the workout", async () => {
  jest.mocked(Notifications.getLastNotificationResponse).mockReturnValueOnce(tap);
  await app();
  expect(inWorkout()).toBeOnTheScreen();
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
});

test("while the app is open, the notification only makes its sound", async () => {
  await expect(handler!.handleNotification({} as Notifications.Notification)).resolves.toEqual({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: true,
    shouldSetBadge: false,
  });
});

const notified = () =>
  jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.lastCall![0];

test("a tap on the notification from an exercise opens no second workout", async () => {
  await app();
  const listen = notified();
  await act(async () => listen(tap));
  await moment();
  await press("How to do Barbell Bench Press");
  await act(async () => listen(tap));
  await moment();
  expect(inWorkout()).toBeOnTheScreen();
  await press("Back");
  expect(screen.getByTestId("workout bar")).toBeOnTheScreen();
  expect(inWorkout()).toBeNull();
});

test("a tap on the notification of a discarded workout goes to Train", async () => {
  await app();
  const listen = notified();
  fireEvent.press(screen.getByRole("button", { name: /Progress/ }));
  await moment();
  await act(async () => listen(tap));
  await moment();
  await press("Workout menu");
  await press("Discard workout");
  await press("Discard workout");
  await act(async () => listen(tap));
  await moment();
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  expect(screen.getByRole("button", { name: /Train/, selected: true })).toBeOnTheScreen();
});

test("the burst of Set done starts at the button, not where the pad was opened", async () => {
  await draw(routineOf(lift(BENCH)));
  const at = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY } });
  const cell = screen.getByRole("button", { name: /set 1, (Weight not set|[\d.]+ kg)$/ });
  fireEvent(cell, "touchStart", at(120, 200));
  fireEvent.press(cell);
  await moment();
  await press("Next");
  jest.useFakeTimers();
  const done = screen.getByRole("button", { name: "Set done" });
  fireEvent(done, "touchStart", at(300, 700));
  fireEvent.press(done);
  expect(screen.getByTestId("burst", { includeHiddenElements: true })).toHaveStyle({
    left: 300,
    top: 700,
  });
});

test("with the number pad under it, the rest bar leaves no room for the system bar", async () => {
  const insets = { top: 0, bottom: 34, left: 0, right: 0 };
  jest.spyOn(SafeArea, "useSafeAreaInsets").mockReturnValue(insets);
  await draw(routineOf(lift(BENCH)));
  tick(1);
  await moment();
  expect(restBar()).toHaveStyle({ paddingBottom: 46 });
  await press(/set 2, (Weight not set|[\d.]+ kg)$/ as unknown as string);
  expect(restBar()).toHaveStyle({ paddingBottom: 6 });
});
