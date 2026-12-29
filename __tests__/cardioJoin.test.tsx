/** The screens of cardio as a part of the app. */
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { CardioRun } from "../src/cardio/screens/CardioRun";
import { Cardio } from "../src/cardio/screens/Cardio";
import { PROGRAMS, sessionById } from "../src/cardio/core";
import type { Routine } from "../src/core/routineTypes";
import { LINKING } from "../src/navigation";
import { Saved } from "../src/screens/Saved";
import { Train } from "../src/screens/Train";
import { Workout } from "../src/screens/Workout";
import { WorkoutBar } from "../src/screens/WorkoutBar";
import { liveAppCardio } from "../src/services/cardioApp";
import { mockBody } from "../src/services/mockBody";
import { mockRoutines } from "../src/services/mockRoutines";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen } from "./helpers/drawScreen";

import { plus, startMuscles } from "./helpers/plus";
import { Ready } from "../src/screens/Ready";
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-28T10:00:00") }));
afterEach(() => jest.useRealTimers());

const Tab = createBottomTabNavigator();
const Tabs = () => (
  <Tab.Navigator tabBar={() => <WorkoutBar onHeight={() => {}} />}>
    <Tab.Screen name="Train" component={Train} />
  </Tab.Navigator>
);

const push: Routine = {
  ...{ id: "r1", name: "Push", folder: null, sport: "lift" },
  exercises: [
    {
      ...{ catalogId: "barbell-bench-press", name: "Bench press", sets: 3 },
      ...{ repsMin: 8, repsMax: 12, restSeconds: 90, stepKg: 2.5 },
    } as never,
  ],
};

const wait = async (ms = 600) => {
  await act(() => jest.advanceTimersByTimeAsync(ms));
};
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await wait();
};
const bar = () => screen.queryByTestId("workout bar", { includeHiddenElements: true });

async function draw(store = mockStore()) {
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  const services = { body, workout, cardio, routines: mockRoutines({ routines: [push] }) };
  drawScreen(Tabs, { Ready, Workout, Cardio, CardioRun, Saved }, services);
  await wait();
  return { cardio, workout, store };
}

/** From Train to a running treadmill, by taps. */
async function toRunning() {
  await plus("Cardio", "Ready-made routines");
  await press("Treadmill");
  await press("Start");
  await wait();
}

/** The addresses of the notifications that were planned. */
const urls: unknown[] = [];

/** Android, with what it was told to show later. Nobody has been asked for the permission. */
function phone(granted = false) {
  const planned = new Map<string, number>();
  urls.length = 0;
  const answer = (granted: boolean) => ({ granted, canAskAgain: true }) as never;
  jest.mocked(Notifications.getPermissionsAsync).mockImplementation(async () => answer(granted));
  jest.mocked(Notifications.requestPermissionsAsync).mockImplementation(async () => {
    granted = true;
    return answer(granted);
  });
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async (given) => {
    planned.set(given.identifier!, (given.trigger as { date: number }).date);
    urls.push(given.content.data?.url);
    return given.identifier!;
  });
  jest.mocked(Notifications.cancelScheduledNotificationAsync).mockImplementation(async (id) => {
    planned.delete(id);
  });
  jest
    .mocked(Notifications.getAllScheduledNotificationsAsync)
    .mockImplementation(async () =>
      [...planned.keys()].map((identifier) => ({ identifier }) as never),
    );
  /** The times that are still to come. With the screen off only these vibrate. */
  return () => [...planned.values()].filter((date) => date > Date.now()).sort((a, b) => a - b);
}

// The first test of the file: the app asks only once in each run
test("each new part vibrates at its time with the screen off, none after Pause or Discard", async () => {
  const later = phone();
  const { cardio } = await draw();
  await toRunning();
  const { steps, since } = (await cardio.running())!.running;
  const starts = steps.map(
    (_, i) => since! + steps.slice(0, i).reduce((a, s) => a + s.sec, 0) * 1000,
  );
  expect(starts.length).toBeGreaterThan(2);
  const end = since! + steps.reduce((a, s) => a + s.sec, 0) * 1000;
  expect(later()).toEqual([...starts.slice(1), end]);
  // A tap on one opens the running workout, as the one of a rest does
  expect(new Set(urls)).toEqual(new Set(["sparkylifting://cardio"]));
  expect(LINKING.config?.screens).toMatchObject({ CardioRun: "cardio" });
  await press("Pause");
  expect(later()).toEqual([]);
  await press("Go on");
  expect(later()).toHaveLength(starts.length);
  // The phone slept into the second part: only those still to come are planned
  await wait(steps[0]!.sec * 1000);
  expect(later()).toHaveLength(starts.length - 1);
  await act(() => cardio.discard());
  await wait();
  expect(later()).toEqual([]);
});

test("a part behind one without a length vibrates too, also after a new speed", async () => {
  // The app has asked before
  const later = phone(true);
  const { cardio } = await draw();
  await act(async () => {
    await cardio.start({ empty: "tread" }, "2026-12-28");
    await cardio.addPart("bike", 5);
    await cardio.addPart("row", null);
  });
  await wait();
  expect(later()).toEqual([]);
  await act(() => cardio.setNumber("speed", 5));
  await wait(60_000);
  await act(() => cardio.setNumber("speed", 6));
  await act(() => cardio.nextPart());
  await wait();
  expect(later()).toHaveLength(1);
});

test("from Train to a running workout, back to Train, and again by the bar to Finish", async () => {
  const { cardio } = await draw();
  await toRunning();
  expect(screen.getByRole("button", { name: "Pause" })).toBeOnTheScreen();
  await wait(90_000);
  // Back goes to Train, where the person came from, and no card is there
  await press("Back");
  expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  expect(screen.queryByText(/is running$/)).toBeNull();
  const { name } = (await cardio.running())!.running.session;
  await press(`Back to ${name}`);
  await press("Pause");
  await press("Back");
  expect(screen.getByText("Paused")).toBeOnTheScreen();
  await press(`Back to ${name}`);
  await press("Finish");
  await press("Save workout");
  await wait();
  expect(await cardio.list()).toHaveLength(1);
  expect(bar()).toBeNull();
});

test("paused cardio keeps the time left", async () => {
  await draw();
  await toRunning();
  await press("Pause");
  expect(screen.getByText("Paused")).toBeTruthy();
  expect(screen.getByText("left")).toBeTruthy();
});

test("what was said at Finish stands after Back to the workout", async () => {
  const { cardio } = await draw();
  await toRunning();
  await wait(90_000);
  await press("Pause");
  await press("Finish");
  await press("Too hard");
  await press("Did something hurt?");
  await press("Something else");
  // The arrow. "Back" is a chip for the place too
  fireEvent.press(screen.getAllByRole("button", { name: "Back" })[0]!);
  await wait();
  await press("Finish");
  await press("Save workout");
  await wait();
  expect(await cardio.list()).toEqual([expect.objectContaining({ feel: "hard", hurt: "other" })]);
});

test("Do as planned that can't be saved says so", async () => {
  const { cardio } = await draw();
  jest.spyOn(cardio, "doAsPlanned").mockRejectedValue(new Error("full"));
  const real = cardio.today;
  jest.spyOn(cardio, "today").mockImplementation(async (...given) => {
    const offer = await real(...given);
    return offer.state === "offer" ? { ...offer, line: "Easier today", can: true } : offer;
  });
  await plus("Cardio", "Ready-made routines");
  await press("Treadmill");
  await press("Do as planned");
  expect(screen.getByText("That couldn’t be changed. Try again.")).toBeOnTheScreen();
});

test("a running lift gives the sheet of the app, and no toast", async () => {
  const { cardio, workout } = await draw();
  await act(async () => void (await workout.start(push, "2026-12-28", [])));
  await toRunning();
  expect(screen.getByText("Push is still running")).toBeOnTheScreen();
  expect(await cardio.running()).toBeNull();
  await press(/^Discard Push and start /);
  await wait();
  expect(await cardio.running()).not.toBeNull();
  expect(workout.running()).toBeNull();
});

test("an injury says Do it anyway and asks once first", async () => {
  const { cardio } = await draw();
  const session = sessionById("tread-walk-10m");
  const planned = jest.spyOn(cardio, "doAsPlanned");
  jest.spyOn(cardio, "today").mockResolvedValue({
    ...{ state: "offer", session, min: 10, line: "Easy today" },
    ...{ eased: true, can: true, injury: true },
  });
  await plus("Cardio", "Ready-made routines");
  await press("Treadmill");
  expect(screen.queryByRole("button", { name: "Do as planned" })).toBeNull();
  await press("Do it anyway");
  expect(planned).not.toHaveBeenCalled();
  // The safe one is at the bottom, as in every other question
  const labels = screen.getAllByRole("button").map((each) => each.props.accessibilityLabel);
  expect(labels.slice(-2)).toEqual(["Do it anyway", "Not today"]);
  await press("Not today");
  expect(planned).not.toHaveBeenCalled();
  await press("Do it anyway");
  await press("Do it anyway");
  expect(planned).toHaveBeenCalledTimes(1);
});

test("a finished program says so on the machine and takes the next only on the tap", async () => {
  const { cardio } = await draw();
  const [first, after] = [PROGRAMS["ellip-1"]!, PROGRAMS["tread-1"] ?? Object.values(PROGRAMS)[0]!];
  await cardio.follow("ellip-1");
  jest.spyOn(cardio, "plan").mockResolvedValue({
    ...{ id: "ellip-1", name: first.name, week: first.weeks.length, weeks: first.weeks.length },
    ...{ workouts: [], next: null, over: true, then: after.id },
  });
  await plus("Cardio", "Ready-made routines");
  await press("Elliptical");
  expect(screen.getByText(`${first.name} is done. ${after.name} comes next.`)).toBeOnTheScreen();
  expect((await cardio.you()).plan?.id).toBe("ellip-1");
  await press("Use this plan");
  expect((await cardio.you()).plan?.id).toBe(after.id);
});

test("Saved after cardio names the next workout of the plan, never the lift", async () => {
  const { cardio } = await draw();
  await cardio.follow("ellip-1");
  const next = sessionById(PROGRAMS["ellip-1"]!.weeks[0]!.s[0]!);
  jest.spyOn(cardio, "plan").mockResolvedValue({
    ...{ id: "ellip-1", name: "x", week: 1, weeks: 4, workouts: [] },
    ...{ next: next.id, over: false, then: null },
  });
  await toRunning();
  await wait(90_000);
  await press("Pause");
  await press("Finish");
  await press("Save workout");
  await wait();
  expect(screen.getByText(`${next.name} is next`)).toBeOnTheScreen();
  // The day as after a lift or a swim
  expect(
    await screen.findByLabelText(
      /, \d+ (January|February|March|April|May|June|July|August|September|October|November|December), /,
    ),
  ).toBeOnTheScreen();
  expect(screen.queryByText(/Push is/)).toBeNull();
});

test("after a killed app the bar has it, and a lift starts right after Saved", async () => {
  const { store } = await draw();
  await toRunning();
  screen.unmount();
  jest.setSystemTime(Date.now() + 120_000);
  const { cardio, workout } = await draw(store);
  await press(`Back to ${(await cardio.running())!.running.session.name}`);
  await press("Pause");
  await press("Finish");
  await press("Save workout");
  await wait();
  await press("Done");
  await startMuscles();
  await wait();
  expect(screen.queryByText(/is still running/)).toBeNull();
  expect(workout.running()).not.toBeNull();
});

test("the bar counts no parts while there is only one", async () => {
  const { cardio } = await draw();
  await act(async () => void (await cardio.start({ empty: "tread" }, "2026-12-28")));
  await wait();
  expect(bar()).not.toBeNull();
  expect(screen.queryByText(/^part 1 of 1$/, { includeHiddenElements: true })).toBeNull();
});
