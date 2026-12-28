import { act, fireEvent, screen } from "@testing-library/react-native";
import { BackHandler } from "react-native";
import { Cardio } from "../../src/cardio/screens/Cardio";
import { CardioContext } from "../../src/cardio/screens/context";
import { mockCardio } from "../../src/cardio/services/mock";
import type { CardioServices } from "../../src/cardio/services/types";
import { Saved } from "../../src/screens/Saved";
import { drawScreen } from "../helpers/drawScreen";

jest.mock("../../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

let cardio: CardioServices;
const Flow = () => (
  <CardioContext.Provider value={cardio}>
    <Cardio />
  </CardioContext.Provider>
);
const Done = () => null;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-28T10:00:00") });
  cardio = mockCardio();
});
afterEach(() => jest.useRealTimers());

/** Longer than a second tap. */
const wait = async (ms = 600) => {
  await act(() => jest.advanceTimersByTimeAsync(ms));
};
const press = async (name: string) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await wait();
};
const draw = async () => {
  drawScreen(Flow, { Saved: Done }, {});
  await wait();
};
const toRunning = async () => {
  await draw();
  await press("Treadmill");
  await press("Start");
  await wait();
};

test("a machine opens its workout and Start goes straight to the clock", async () => {
  await draw();
  await press("Treadmill");
  expect(screen.getByRole("button", { name: "10 min" })).toBeSelected();
  expect(screen.getByRole("button", { name: "Programs" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "All workouts" })).toBeOnTheScreen();
  await press("Start");
  expect(screen.getByRole("button", { name: "Pause" })).toBeOnTheScreen();
  expect((await cardio.running())?.paused).toBe(false);
});

test("the length is a choice that is kept", async () => {
  await draw();
  await press("Treadmill");
  await press("20 min");
  expect((await cardio.you()).len.tread).toBe(20);
});

test("the clock is right after time away and the screen opens on the running workout", async () => {
  await toRunning();
  screen.unmount();
  jest.setSystemTime(Date.now() + 120_000);
  await draw();
  const view = (await cardio.running())!;
  expect(view.done).toBeGreaterThanOrEqual(120);
  expect(screen.getByRole("button", { name: "Pause" })).toBeOnTheScreen();
  const left = Math.ceil(view.left);
  expect(
    screen.getByText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`),
  ).toBeOnTheScreen();
});

test("a second tap on Pause does not go on", async () => {
  await toRunning();
  fireEvent.press(screen.getByRole("button", { name: "Pause" }));
  await wait(50);
  fireEvent.press(screen.getByRole("button", { name: "Go on" }));
  await wait();
  expect((await cardio.running())?.paused).toBe(true);
  await press("Go on");
  expect((await cardio.running())?.paused).toBe(false);
});

test("Easier changes the workout", async () => {
  await toRunning();
  await wait(5000);
  await press("Pause");
  const numbers = () => screen.getByText(/km\/h/).props.children;
  const before = numbers();
  await press("Easier");
  expect((await cardio.running())?.running.notch).toBe(-1);
  // Paused says what was changed
  expect(numbers()).not.toBe(before);
});

test("on a bike without levels there is no Easier that does nothing", async () => {
  await draw();
  await press("Bike");
  await press("Start");
  await wait();
  await press("Pause");
  expect(screen.queryByRole("button", { name: "Easier" })).toBeNull();
});

test("it hurts marks the place and goes on easier", async () => {
  const hurt = jest.spyOn(cardio, "hurt");
  await toRunning();
  await press("Pause");
  await press("It hurts");
  await press("Shoulder");
  await press("Go on easier");
  expect(hurt).toHaveBeenCalledWith("shoulder", "little");
  expect((await cardio.running())?.paused).toBe(false);
});

test("it hurts and Finish goes to the finish screen", async () => {
  await toRunning();
  await wait(90_000);
  await press("Pause");
  await press("It hurts");
  await press("Knee");
  await press("Finish");
  await wait();
  expect(screen.getByRole("button", { name: "Save workout" })).toBeOnTheScreen();
  // It was said already, so it stands and is not asked again
  expect(screen.getByRole("button", { name: "Knee" })).toBeSelected();
  expect((await cardio.running())?.running.hurt).toBe("knee");
});

test("the chest gives the stop card and closes cardio", async () => {
  await toRunning();
  await wait(90_000);
  await press("Pause");
  await press("It hurts");
  await press("Chest pain or pressure");
  expect(screen.getByText("Stop. Call emergency services now.")).toBeOnTheScreen();
  expect((await cardio.you()).warning).not.toBeNull();
  await press("Close");
  expect(screen.getByText(/No more training today/)).toBeOnTheScreen();
  expect(screen.queryByText("Did something hurt?")).toBeNull();
});

test("Save keeps the workout without an answer about pain, once", async () => {
  await toRunning();
  await wait(90_000);
  await press("Pause");
  await press("Finish");
  await press("Something else");
  fireEvent.press(screen.getByRole("button", { name: "Save workout" }));
  fireEvent.press(screen.getByRole("button", { name: "Save workout" }));
  await wait();
  const saved = await cardio.list();
  expect(saved).toHaveLength(1);
  expect(saved[0]!.hurt).toBe("other");
});

test("under a minute there is nothing to save", async () => {
  await toRunning();
  await press("Pause");
  await press("Finish");
  expect(screen.getByText("A workout under one minute isn’t saved.")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Save workout" })).toBeNull();
});

test("the menu discards after one question", async () => {
  await toRunning();
  await press("Workout menu");
  await press("Discard workout");
  await press("Discard workout");
  expect(await cardio.running()).toBeNull();
});

test("Back leaves the workout running", async () => {
  await toRunning();
  await press("Back");
  expect(await cardio.running()).not.toBeNull();
});

test("the hardware back goes from a machine to the machines", async () => {
  const listen = jest.spyOn(BackHandler, "addEventListener");
  await draw();
  await press("Treadmill");
  await wait();
  // As the phone does it: the last one first, until one takes it
  await act(
    async () => void [...listen.mock.calls].reverse().some(([, call]) => (call as () => boolean)()),
  );
  expect(screen.getByRole("button", { name: "Bike" })).toBeOnTheScreen();
});

test("a program is followed with one tap and can be stopped", async () => {
  await draw();
  await press("Elliptical");
  await press("Programs");
  const name = "ellip-1";
  const { PROGRAMS } = require("../../src/cardio/core");
  await press(`${PROGRAMS[name].name}, ${PROGRAMS[name].weeks.length} weeks`);
  await press("Use this plan");
  expect((await cardio.you()).plan?.id).toBe(name);
  // On to the workout of the plan, where Start is
  expect(screen.getByRole("button", { name: "Start" })).toBeOnTheScreen();
  await press("Programs");
  await press(`${PROGRAMS[name].name}, Your plan`);
  await press("Stop this plan");
  expect((await cardio.you()).plan).toBeNull();
});

test("Saved shows the minutes of the cardio workout", async () => {
  drawScreen(Flow, { Saved }, {});
  await wait();
  await press("Treadmill");
  await press("Start");
  await wait(90_000);
  await press("Pause");
  await press("Finish");
  await press("Save workout");
  await wait();
  expect(screen.getByRole("image", { name: /2 minutes/ })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Done" })).toBeOnTheScreen();
});
