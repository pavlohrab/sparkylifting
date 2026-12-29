/** Faults that were found on the phone. */
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { CardioRun } from "../src/cardio/screens/CardioRun";
import { Cardio } from "../src/cardio/screens/Cardio";
import { easyVersion } from "../src/cardio/core/rules/adapt";
import type { Routine } from "../src/core/routineTypes";
import { Ready } from "../src/screens/Ready";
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
import { plus } from "./helpers/plus";
import { Shape } from "../src/cardio/screens/parts";
import { StyleSheet } from "react-native";
import { StartSheets, useStart } from "../src/screens/TrainWorkout";
import { Button } from "../src/ui/Button";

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

async function draw(store = mockStore(), body = mockBody()) {
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  const services = { body, workout, cardio, routines: mockRoutines({ routines: [push] }) };
  drawScreen(Tabs, { Workout, Ready, Cardio, CardioRun, Saved }, services);
  await wait();
  return { body, cardio, workout, store };
}

/** From Train to a running treadmill, by taps. */
async function toRunning() {
  await plus("Cardio", "Ready-made routines");
  await press("Treadmill");
  await press("Start");
  await wait();
}

/** The addresses of the notifications that were planned. */

const injureKnee = async (body: ReturnType<typeof mockBody>) =>
  body.addInjury({
    ...{ area: "knee", side: "left", cleared: null },
    from: { day: "2026-12-28", at: new Date().toISOString() },
  });
const length = async (cardio: Awaited<ReturnType<typeof draw>>["cardio"]) =>
  (await cardio.running())!.running.steps.reduce((sum, step) => sum + step.sec, 0);
const chip = (min: number) => screen.queryByRole("button", { name: `${min} min` });

test("with an injured knee only lengths that start are offered, and the lit one starts", async () => {
  const { cardio, body } = await draw();
  await injureKnee(body);
  await cardio.setLength("tread", 30);
  await plus("Cardio", "Ready-made routines");
  await press("Treadmill");
  expect(chip(10)).toBeSelected();
  expect(chip(20)).toBeNull();
  expect(chip(30)).toBeNull();
  // and the page names the injury
  expect(screen.getByText("Your knee is injured, so this is easier.")).toBeOnTheScreen();
  await press("Do it anyway");
  expect(screen.getByRole("button", { name: "Not today" })).toBeOnTheScreen();
  expect(screen.getByText("Your knee is injured, so this is easier.")).toBeOnTheScreen();
  await press("Not today");
  await press("Start");
  await wait();
  expect(await length(cardio)).toBe(600);
});

test("an easy day that takes the stairs to the treadmill says so before Start", async () => {
  const { cardio } = await draw();
  const read = cardio.today;
  jest.spyOn(cardio, "today").mockImplementation(async (...asked) => {
    const found = await read(...asked);
    return found.state === "offer" ? { ...found, session: easyVersion(found.session) } : found;
  });
  await plus("Cardio", "Ready-made routines");
  await press("Stair climber");
  expect(screen.getByText(/^Easy walk on the treadmill, \d+ min$/)).toBeOnTheScreen();
});

test("without an injury all three lengths are offered", async () => {
  const { cardio } = await draw();
  await plus("Cardio", "Ready-made routines");
  await press("Treadmill");
  await press("30 min");
  expect(chip(10)).not.toBeSelected();
  expect(chip(20)).not.toBeSelected();
  expect(chip(30)).toBeSelected();
  await press("Start");
  await wait();
  expect(await length(cardio)).toBe(1800);
});

test("quick taps on Easier and Harder all count, but not one right after Pause", async () => {
  const { cardio } = await draw();
  await toRunning();
  const quick = async (name: string) => {
    fireEvent.press(screen.getByRole("button", { name }));
    await wait(100);
  };
  const notch = async () => (await cardio.running())!.running.notch;
  await quick("Pause");
  await quick("Easier");
  expect(await notch()).toBe(0);
  await wait();
  await quick("Easier");
  await quick("Easier");
  await quick("Easier");
  expect(await notch()).toBe(-3);
  await quick("Harder");
  await quick("Harder");
  expect(await notch()).toBe(-1);
  // Another button right after them still takes no tap
  await quick("It hurts");
  expect(screen.queryByRole("button", { name: "Knee" })).toBeNull();
});

/** As a screen of cardio starts another one. */
function Starter() {
  const starting = useStart();
  return (
    <>
      <Button
        kind="main"
        label="Go"
        onPress={() => void starting.startCardio({ machine: "row" }, "Row")}
      />
      <StartSheets starting={starting} onOther={() => {}} />
    </>
  );
}

test.each([
  [226, "You did 4 of 10 minutes"],
  [40, "You did 40 seconds of 10 minutes"],
])("the question about another workout says what Finish says, at %i s", async (sec, said) => {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  await cardio.start({ id: "tread-walk-10m" }, "2026-12-28");
  await wait(sec * 1000);
  await cardio.pause();
  await drawScreen(Starter, {}, { body, workout, cardio });
  await wait();
  await press("Go");
  expect(screen.getByText(new RegExp(said))).toBeOnTheScreen();
});

test("the bar shows the time that has gone, also within a part", () => {
  const { getAllByTestId } = render(
    <Shape
      steps={[
        { sec: 60, effort: 1 },
        { sec: 480, effort: 2 },
        { sec: 60, effort: 1 },
      ]}
      at={240}
    />,
  );
  const green = getAllByTestId("done", { includeHiddenElements: true }).reduce((sum, block) => {
    const { width } = StyleSheet.flatten(block.props.style);
    return (
      sum + (parseFloat(width) / 100) * StyleSheet.flatten(block.parent!.parent!.props.style).flex
    );
  }, 0);
  expect(green / 600).toBeCloseTo(0.4);
});

/** Android, with what it was told to show later. */
function phone() {
  const planned = new Map<string, { date: number; title: string }>();
  const granted = { granted: true, canAskAgain: true } as never;
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(granted);
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async (given) => {
    planned.set(given.identifier!, {
      date: (given.trigger as { date: number }).date,
      title: given.content.title!,
    });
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
  return () => [...planned.values()].sort((a, b) => a.date - b.date);
}

test("with the screen off each part says what to do and the end is told too", async () => {
  const later = phone();
  const { cardio } = await draw();
  await act(async () => void (await cardio.start({ id: "tread-walk-10m" }, "2026-12-28")));
  await wait();
  const { steps, since } = (await cardio.running())!.running;
  const end = since! + (await length(cardio)) * 1000;
  expect(later().at(-1)).toEqual({ date: end, title: "Walk is done" });
  expect(later()).toHaveLength(steps.length);
  expect(later()[0]!.title).toMatch(/^[A-Z][a-z ]+, \d+\.\d km\/h/);
  // What Easier made of it is what the signal says
  const titles = later().map((signal) => signal.title);
  await act(() => cardio.pause());
  await act(() => cardio.change(-1));
  await wait();
  expect(later()).toEqual([]);
  await act(() => cardio.goOn());
  await wait();
  expect(later()).toHaveLength(steps.length);
  expect(later().map((signal) => signal.title)).not.toEqual(titles);
});

test("a signal says each thing once, in the words of the screen", async () => {
  const later = phone();
  const { cardio } = await draw();
  await act(async () => void (await cardio.start({ id: "bike-easy10" }, "2026-12-28")));
  await wait();
  const titles = later()
    .slice(0, -1)
    .map((signal) => signal.title.toLowerCase());
  expect(titles.length).toBeGreaterThan(0);
  for (const title of titles) {
    expect(title).toMatch(/, \d+ turns a minute$/);
    const said = title.split(", ");
    expect(new Set(said).size).toBe(said.length);
  }
});

test.each(["finish", "discard"] as const)("%s takes the planned signals back", async (way) => {
  const later = phone();
  const { cardio } = await draw();
  await act(async () => void (await cardio.start({ id: "tread-walk-10m" }, "2026-12-28")));
  await wait(90_000);
  expect(later().length).toBeGreaterThan(0);
  const { uid } = (await cardio.running())!.running;
  await act(async () => {
    if (way === "finish") await cardio.finish(uid, { feel: null, hurt: null });
    else await cardio.discard();
  });
  await wait();
  expect(later()).toEqual([]);
});

test("an empty workout signals its timed parts, and no end while a part is open", async () => {
  const later = phone();
  const { cardio } = await draw();
  await act(async () => void (await cardio.start({ empty: "tread" }, "2026-12-28")));
  await act(async () => void (await cardio.addPart("row", 5)));
  await act(async () => void (await cardio.addPart("bike", 10)));
  await wait();
  expect(later()).toEqual([]);
  await act(() => cardio.nextPart());
  await wait();
  expect(later().map((signal) => signal.title)).toEqual(["Bike", "Cardio is done"]);
});
