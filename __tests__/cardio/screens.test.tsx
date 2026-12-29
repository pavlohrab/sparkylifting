import { act, fireEvent, screen } from "@testing-library/react-native";
import { BackHandler, Linking, Text } from "react-native";
import { Cardio } from "../../src/cardio/screens/Cardio";
import { CardioRun } from "../../src/cardio/screens/CardioRun";
import { mockCardio } from "../../src/cardio/services/mock";
import type { AppCardio } from "../../src/services/cardioApp";
import { planOpen, PROGRAMS, SESSIONS, sessionById } from "../../src/cardio/core";
import { sentKcal } from "../../src/cardio/services/record";
import { useKeepAwake } from "expo-keep-awake";
import { useNavigation } from "@react-navigation/native";
import { useEffect } from "react";
import { Saved } from "../../src/screens/Saved";
import { drawScreen } from "../helpers/drawScreen";
import { momentOf } from "../../src/core/body";

jest.mock("../../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

let cardio: AppCardio;
const appCardio = (): AppCardio => ({
  ...mockCardio(),
  onChange: () => () => {},
});
let first: "Cardio" | "CardioRun";
/** As Train: the screen of cardio is opened over it. */
function Home() {
  const navigation = useNavigation<any>();
  useEffect(() => navigation.navigate(first), [navigation]);
  return <Text>This is Train</Text>;
}
const Done = () => null;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-28T10:00:00") });
  cardio = appCardio();
  first = "Cardio";
});
afterEach(() => jest.useRealTimers());

/** Longer than a second tap. */
const wait = async (ms = 600) => {
  await act(() => jest.advanceTimersByTimeAsync(ms));
};
/** The row of a plan, and the one of the plan that is followed. */
const rowOf = (name: string) => new RegExp(`^${name}, `);
const yours = (name: string) => `Your plan, ${name}, week 1 of 8`;
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await wait();
};
const draw = async () => {
  drawScreen(Home, { Cardio, CardioRun, Saved: Done }, { cardio });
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
  expect(screen.getByText("Ready-made plans")).toBeOnTheScreen();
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

test("a suggested length between the three is lit, and comes back after another one", async () => {
  for (let i = 0; i < 2; i++) {
    const day = momentOf(new Date()).day;
    const started = await cardio.start({ machine: "tread" }, day);
    if (started.state !== "started") throw new Error(started.state);
    await wait(600_000);
    await cardio.finish(started.uid, { feel: "ok" });
    await wait(2 * 86_400_000);
  }
  await draw();
  await press("Treadmill");
  expect(screen.getByRole("button", { name: "12 min" })).toBeSelected();
  const why = "You finished everything, so it gets 2 minutes longer.";
  expect(screen.getByText(why)).toBeOnTheScreen();
  await press("20 min");
  expect((await cardio.you()).len.tread).toBe(20);
  await press("12 min");
  expect((await cardio.you()).len.tread).toBeUndefined();
});

test("the clock is right after time away and the screen opens on the running workout", async () => {
  await toRunning();
  screen.unmount();
  jest.setSystemTime(Date.now() + 120_000);
  first = "CardioRun";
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
  expect(hurt).toHaveBeenCalledWith("shoulder", "little", expect.any(Function));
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
  await press("Did something hurt?");
  // It was said already, so it stands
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
  await wait(560_000); // long enough for the muscles
  await press("Pause");
  await press("Finish");
  await press("Did something hurt?");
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
  // The same head, text and way back as after a lift and a swim
  expect(screen.getByText("Under one minute")).toBeOnTheScreen();
  expect(screen.getByText("Set the time to save it.")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Save workout" })).toBeNull();
  // Back belongs to the text, as after a lift, and only Discard stands at the bottom
  const back = screen.getByRole("button", { name: /^Back to / });
  let above = back.parent;
  while (above && !above.props.contentContainerStyle) above = above.parent;
  expect(above).not.toBeNull();
});

const typeTime = async (minutes: string) => {
  fireEvent.press(screen.getByRole("adjustable", { name: /^Time, / }));
  await wait();
  fireEvent.changeText(screen.getByLabelText("Time"), minutes);
  fireEvent(screen.getByLabelText("Time"), "submitEditing");
  await wait();
};

test("a run that was done without the phone is saved with its time", async () => {
  first = "CardioRun";
  await cardio.start({ empty: "run" }, momentOf(new Date()).day);
  await draw();
  await press("Finish");
  await typeTime("30");
  // Part of the workout, and asked like any other
  expect(screen.getByText("30:00")).toBeOnTheScreen();
  await press("Just right");
  expect(screen.getByRole("adjustable", { name: "Time, 30 min" })).toBeOnTheScreen();
  await press("Save workout");
  expect((await cardio.list())[0]).toMatchObject({ done: 1800, machine: "run", feel: "ok" });
});

test("the time at Finish can be corrected, and stays after the app was stopped", async () => {
  await toRunning();
  await wait(5 * 60_000);
  await press("Pause");
  await press("Finish");
  await press("More time");
  screen.unmount();
  first = "CardioRun";
  await draw();
  await press("Finish");
  expect(screen.getByRole("adjustable", { name: "Time, 6 min" })).toBeOnTheScreen();
  await press("Save workout");
  expect((await cardio.list())[0]!.done).toBe(360);
});

test("Save takes the time that is still in the field", async () => {
  await toRunning();
  await wait(5 * 60_000);
  await press("Pause");
  await press("Finish");
  fireEvent.press(screen.getByRole("adjustable", { name: /^Time, / }));
  await wait();
  fireEvent.changeText(screen.getByLabelText("Time"), "9");
  await press("Save workout");
  expect((await cardio.list())[0]!.done).toBe(540);
});

test("under a minute the plus begins with what was planned", async () => {
  await toRunning();
  await press("Pause");
  await press("Finish");
  await press("More time");
  expect(screen.getByRole("adjustable", { name: "Time, 10 min" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Save workout" })).toBeOnTheScreen();
});

test("a paused part keeps its name", async () => {
  first = "CardioRun";
  await cardio.start({ empty: "run" }, momentOf(new Date()).day);
  await cardio.pause();
  await draw();
  expect(screen.getByText("Run, paused")).toBeOnTheScreen();
});

test("Saved names every part of an empty workout", async () => {
  first = "CardioRun";
  await cardio.start({ empty: "tread" }, momentOf(new Date()).day);
  await cardio.addPart("bike", null);
  drawScreen(Home, { Cardio, CardioRun, Saved }, { cardio });
  await wait(4 * 60_000);
  await act(async () => cardio.nextPart());
  await wait(3 * 60_000);
  await press("Finish");
  await press("Save workout");
  expect(screen.getByRole("image", { name: /Treadmill.*4:0\d.*Bike.*3:0\d/s })).toBeOnTheScreen();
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
  const name = "ellip-1";
  const { PROGRAMS } = require("../../src/cardio/core");
  await press(rowOf(PROGRAMS[name].name));
  await press("Use this plan");
  expect((await cardio.you()).plan?.id).toBe(name);
  // On to the workout of the plan, where Start is
  expect(screen.getByRole("button", { name: "Start" })).toBeOnTheScreen();
  await press(yours(PROGRAMS[name].name));
  await press("Stop this plan");
  expect((await cardio.you()).plan).toBeNull();
});

test("another program and Stop this plan each say so and can be taken back", async () => {
  const listeners = new Set<() => void>();
  cardio.onChange = (f) => (listeners.add(f), () => void listeners.delete(f));
  const [one, two] = Object.values(PROGRAMS).filter((p) => p.machine === "ellip");
  await cardio.follow(one!.id);
  await cardio.follow(two!.id);
  await cardio.follow(one!.id);
  await draw();
  await press("Elliptical");
  await press(rowOf(two!.name));
  await press("Use this plan");
  expect(screen.getByText(`${two!.name} is your plan now.`)).toBeOnTheScreen();
  await press("Undo");
  expect((await cardio.you()).plan?.id).toBe(one!.id);
  await act(async () => listeners.forEach((tell) => tell()));
  await press(yours(one!.name));
  await press("Stop this plan");
  expect(screen.getByText("Plan stopped.")).toBeOnTheScreen();
  await press("Undo");
  expect((await cardio.you()).plan?.id).toBe(one!.id);
  await act(async () => listeners.forEach((tell) => tell()));
  expect(screen.getByRole("button", { name: "Stop this plan" })).toBeOnTheScreen();
});

test("a plan that can't be saved says so", async () => {
  jest.spyOn(cardio, "follow").mockRejectedValue(new Error("full"));
  await draw();
  await press("Elliptical");
  await press(rowOf(PROGRAMS["ellip-1"]!.name));
  await press("Use this plan");
  expect(screen.getByText("The plan couldn’t be saved. Try again.")).toBeOnTheScreen();
});

test("Saved shows the minutes of the cardio workout", async () => {
  drawScreen(Home, { Cardio, CardioRun, Saved }, { cardio });
  await wait();
  await press("Treadmill");
  await press("Start");
  await wait(90_000);
  await press("Pause");
  await press("Finish");
  await press("Save workout");
  await wait();
  expect(screen.getByRole("image", { name: /2 minutes/ })).toBeOnTheScreen();
  // The day as after a lift, such as "28 December"
  expect(screen.getByRole("image", { name: /, \d+ [A-Z][a-z]+, 2 minutes/ })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Done" })).toBeOnTheScreen();
});

/** The Back button of the phone: the last listener first, until one takes it. */
const phoneBack = async (listen: jest.SpyInstance) => {
  await act(
    async () => void [...listen.mock.calls].reverse().some(([, call]) => (call as () => boolean)()),
  );
  await wait();
};
const toPaused = async (ms = 0) => {
  await toRunning();
  if (ms) await wait(ms);
  await press("Pause");
};
const isThere = (name: string) => screen.queryByRole("button", { name }) !== null;

test("the six machines, and the machine page shows the suggested workout", async () => {
  await draw();
  for (const name of ["Treadmill", "Bike", "Elliptical", "Rower", "Run", "Stair climber"])
    expect(isThere(name)).toBe(true);
  await press("Treadmill");
  expect(screen.getByText(/, 10 min$/)).toBeOnTheScreen();
});

test("All workouts leaves the locked ones out and Start takes the chosen one", async () => {
  await draw();
  await press("Treadmill");
  await press("All workouts");
  const ids = Object.values(SESSIONS)
    .filter((s) => s.machine === "tread")
    .map((s) => s.id);
  const locked = await cardio.locked("2026-12-28", ids);
  const label = (id: string) => {
    const { name, line, min } = sessionById(id);
    return [name, line, `${min} min`].filter(Boolean).join(", ");
  };
  const open = ids.filter((id) => !/(-w\d+(-?[a-z])?|-\d+[a-z])$|-mini/.test(id));
  const shut = open.filter((id) => locked.includes(id));
  expect(shut.length).toBeGreaterThan(0);
  for (const id of shut)
    if (!open.some((o) => !locked.includes(o) && label(o) === label(id)))
      expect(isThere(label(id))).toBe(false);
  const last = open.filter((id) => !locked.includes(id)).at(-1)!;
  await press(label(last));
  await press("Start");
  expect((await cardio.running())?.running.session.id).toBe(last);
});

test("a ride of a plan names it, and a lighter one says why", async () => {
  await cardio.follow("bike-1");
  const session = sessionById("tread-walk-10m");
  const offer = { state: "offer" as const, session, min: 10, line: "You trained legs yesterday." };
  jest.spyOn(cardio, "today").mockResolvedValue({
    ...offer,
    eased: true,
    can: true,
    injury: false,
  });
  await draw();
  await press("Bike");
  expect(screen.getByRole("button", { name: yours("From zero to 30 minutes") })).toBeOnTheScreen();
  expect(screen.getByText("You trained legs yesterday.")).toBeOnTheScreen();
});

test("Do as planned and A doctor said yes reach cardio", async () => {
  const planned = jest.spyOn(cardio, "doAsPlanned");
  const session = sessionById("tread-walk-10m");
  const offer = { state: "offer" as const, session, min: 10, line: "Easy today" };
  jest
    .spyOn(cardio, "today")
    .mockResolvedValueOnce({ ...offer, eased: true, can: true, injury: false });
  await draw();
  await press("Treadmill");
  await press("Do as planned");
  expect(planned).toHaveBeenCalledWith("tread-walk-10m", "2026-12-28");
  await press("Back");
  await cardio.chestPain();
  await press("Treadmill");
  expect(isThere("Start")).toBe(false);
  await press("A doctor said yes");
  expect(isThere("Start")).toBe(true);
});

test("a second tap on a row opens nothing more", async () => {
  await draw();
  fireEvent.press(screen.getByRole("button", { name: "Treadmill" }));
  await wait(50);
  fireEvent.press(screen.getByRole("button", { name: "All workouts" }));
  await wait();
  expect(isThere("10 min")).toBe(true);
});

test("a second tap on Back goes back once", async () => {
  await draw();
  await press("Treadmill");
  await press("All workouts");
  fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await wait(50);
  fireEvent.press(screen.getByRole("button", { name: "Back" }));
  await wait();
  expect(isThere("10 min")).toBe(true);
});

test("a second tap on Start starts once", async () => {
  const start = jest.spyOn(cardio, "start");
  await draw();
  await press("Treadmill");
  fireEvent.press(screen.getByRole("button", { name: "Start" }));
  fireEvent.press(screen.getByRole("button", { name: "Start" }));
  await wait();
  expect(start).toHaveBeenCalledTimes(1);
});

test("a second tap on the plan button does not take it back", async () => {
  await draw();
  await press("Elliptical");
  await press(rowOf(PROGRAMS["ellip-1"]!.name));
  await press("Use this plan");
  await press(yours(PROGRAMS["ellip-1"]!.name));
  fireEvent.press(screen.getByRole("button", { name: "Stop this plan" }));
  await wait(50);
  fireEvent.press(screen.getByRole("button", { name: "Use this plan" }));
  await wait();
  expect((await cardio.you()).plan).toBeNull();
});

test("a finished program offers the next one and takes it only on the tap", async () => {
  const first = PROGRAMS["ellip-1"]!;
  const mine = first.weeks.flatMap((w) => w.s);
  const next = Object.values(PROGRAMS)
    .flatMap((p) => p.weeks[0]!.s)
    .find((id) => !mine.includes(id))!;
  const after = Object.values(PROGRAMS).find((p) => p.weeks.some((w) => w.s.includes(next)))!;
  await cardio.follow("ellip-1");
  jest.spyOn(cardio, "plan").mockResolvedValue({
    id: "ellip-1",
    name: first.name,
    week: first.weeks.length,
    weeks: first.weeks.length,
    workouts: [],
    over: true,
    then: after.id,
    next,
  });
  await draw();
  await press("Elliptical");
  await press(rowOf(first.name));
  expect((await cardio.you()).plan?.id).toBe("ellip-1");
  await press("Use this plan");
  expect((await cardio.you()).plan?.id).toBe(after.id);
});

test("a program that is not open can't be used", async () => {
  const use = jest.spyOn(cardio, "follow");
  await draw();
  const you = await cardio.you();
  const opening = { log: [], today: 0, me: you.me, opened: [], plan: null };
  const shut = Object.values(PROGRAMS).find((p) => !planOpen(p.id, opening))!;
  const names = { tread: "Treadmill", bike: "Bike", ellip: "Elliptical", row: "Rower" };
  await press({ ...names, run: "Run", climb: "Stair climber" }[shut.machine]);
  await press(new RegExp(`^${shut.name}, .*Not open yet`));
  expect(screen.getByRole("button", { name: "Use this plan" })).toBeDisabled();
  await press("Use this plan");
  expect(use).not.toHaveBeenCalled();
});

test("the screen stays on, shows what comes next, with Pause and Finish", async () => {
  await toRunning();
  expect(useKeepAwake).toHaveBeenCalled();
  expect(screen.getByText(/^(Next: |Then you are done)/)).toBeOnTheScreen();
  expect(isThere("Pause")).toBe(true);
  for (const name of ["It hurts", "Easier", "Go on"]) expect(isThere(name)).toBe(false);
});

test("a paused workout is not drawn again as the time passes", async () => {
  await toPaused(5000);
  const drawn = jest.mocked(useKeepAwake).mock.calls.length;
  // One step at a time, so that React can't draw them all at once
  for (let i = 0; i < 20; i++) await wait(500);
  expect(jest.mocked(useKeepAwake).mock.calls.length - drawn).toBeLessThanOrEqual(1);
});

test("a workout that ended while the screen was off opens its Finish", async () => {
  await toRunning();
  jest.setSystemTime(Date.now() + 3_600_000);
  await wait(1000);
  expect(isThere("Save workout")).toBe(true);
});

test("Harder and the number button change the workout", async () => {
  await toRunning();
  await wait(5000);
  await press("Pause");
  await press("Harder");
  expect((await cardio.running())?.running.notch).toBe(1);
  await cardio.discard();
  screen.unmount();
  await draw();
  await press("Bike");
  await press("Start");
  await wait();
  await press("Pause");
  await press("My bike shows levels");
  expect((await cardio.you()).me.knob).toBe(false);
});

test("Call 112 opens the dialer", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await toPaused();
  await press("It hurts");
  await press("Chest pain or pressure");
  await press("Call 112");
  expect(open).toHaveBeenCalledWith("tel:112");
});

test("the stop card stays and says so when the chest pain can't be written", async () => {
  jest.spyOn(cardio, "chestPain").mockRejectedValue(new Error("full"));
  await toPaused();
  await press("It hurts");
  await press("Chest pain or pressure");
  expect(screen.getByText("Stop. Call emergency services now.")).toBeOnTheScreen();
  expect(screen.getByText("That couldn’t be saved. Try again.")).toBeOnTheScreen();
});

test("under a minute after chest pain, Close is the one way to end it", async () => {
  await toPaused();
  await press("It hurts");
  await press("Chest pain or pressure");
  await press("Close");
  expect(screen.queryByRole("button", { name: "Discard workout" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Workout menu" })).toBeNull();
  await press("Close");
  expect(await cardio.running()).toBeNull();
  expect((await cardio.you()).warning).not.toBeNull();
});

test("the clock stands on Finish, and both Back buttons go to the paused workout", async () => {
  const listen = jest.spyOn(BackHandler, "addEventListener");
  await toRunning();
  await press("Pause");
  await press("Finish");
  await press("Back to " + (await cardio.running())!.running.session.name);
  expect(isThere("Go on")).toBe(true);
  await press("Go on");
  jest.setSystemTime(Date.now() + 90_000);
  await press("Pause");
  await press("Finish");
  const done = (await cardio.running())!.done;
  await wait(60_000);
  expect((await cardio.running())!.done).toBe(done);
  await phoneBack(listen);
  expect(isThere("Go on")).toBe(true);
});

test("how it felt and where it hurt are saved", async () => {
  await toPaused(90_000);
  await press("Finish");
  await press("Too hard");
  await press("Did something hurt?");
  await press("Knee");
  await press("Save workout");
  const saved = (await cardio.list())[0]!;
  expect(saved.feel).toBe("hard");
  expect(saved.hurt).toBe("knee");
});

test("a save that fails says so and can be tried again", async () => {
  const finish = jest.spyOn(cardio, "finish").mockRejectedValueOnce(new Error("full"));
  await toPaused(90_000);
  await press("Finish");
  await press("Save workout");
  expect(screen.getByText("Your workout wasn’t saved. Try again.")).toBeOnTheScreen();
  await press("Save workout");
  expect(finish).toHaveBeenCalledTimes(2);
  expect(await cardio.list()).toHaveLength(1);
});

test("a start that fails says so", async () => {
  jest.spyOn(cardio, "start").mockRejectedValue(new Error("full"));
  await draw();
  await press("Treadmill");
  await press("Start");
  expect(screen.getByText("The workout couldn’t be started. Try again.")).toBeOnTheScreen();
});

test("a running workout that can't be read still has a way back", async () => {
  await toRunning();
  screen.unmount();
  const run = (await cardio.running())!;
  jest
    .spyOn(cardio, "running")
    .mockResolvedValueOnce(run)
    .mockReturnValue(new Promise(() => {}));
  first = "CardioRun";
  await draw();
  expect(isThere("Back")).toBe(true);
});

test("Finish opens when the clock can't be stopped, and a failed Close says so", async () => {
  await toRunning();
  jest.spyOn(cardio, "pause").mockRejectedValue(new Error("full"));
  jest.spyOn(cardio, "discard").mockRejectedValue(new Error("full"));
  await cardio.chestPain();
  await wait(1000);
  await press("Close");
  expect(screen.getByText("The workout couldn’t be discarded. Try again.")).toBeOnTheScreen();
});

test("Discard under Save keeps what was said to hurt there", async () => {
  await toRunning();
  await wait(120_000);
  await press("Pause");
  await press("Finish");
  expect(screen.queryByRole("button", { name: "Workout menu" })).toBeNull();
  await press("Did something hurt?");
  await press("Knee");
  await press("Discard workout");
  expect(screen.getByText("It won’t be saved.")).toBeOnTheScreen();
  await press("Discard workout");
  expect(await cardio.running()).toBeNull();
  expect(await cardio.today("2026-12-28", "row")).toMatchObject({
    line: "Your knee hurts, so no rowing today.",
  });
});

test("Back does not leave Finish while the workout is being saved", async () => {
  await toRunning();
  await wait(120_000);
  await press("Pause");
  await press("Finish");
  jest.spyOn(cardio, "finish").mockReturnValue(new Promise(() => {}));
  await press("Save workout");
  expect(screen.getByRole("button", { name: "Save workout" })).toBeDisabled();
  await press("Back");
  expect(screen.getByRole("button", { name: "Save workout" })).toBeOnTheScreen();
});

test("what was said on Finish is still there after the app was stopped", async () => {
  await toRunning();
  await wait(120_000);
  await press("Pause");
  await press("Finish");
  await press("Too hard");
  await press("Did something hurt?");
  await press("Something else");
  screen.unmount();
  first = "CardioRun";
  await draw();
  await press("Finish");
  expect(screen.getByRole("button", { name: "Too hard" })).toBeSelected();
  expect(screen.getByRole("button", { name: "Something else" })).toBeSelected();
  await press("Save workout");
  expect((await cardio.list())[0]).toMatchObject({ feel: "hard", hurt: "other" });
});

test("a workout under a minute can be discarded from its Finish", async () => {
  await toRunning();
  await press("Pause");
  await press("Finish");
  await wait();
  await press("Discard workout");
  await press("Discard workout");
  expect(await cardio.running()).toBeNull();
});

test("Discard at Finish leads to Train and not to the screen of Start", async () => {
  await toRunning();
  await wait(120_000);
  await press("Pause");
  await press("Finish");
  await wait();
  await press("Discard workout");
  await press("Discard workout");
  expect(await cardio.running()).toBeNull();
  expect(screen.getByText("This is Train")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
});

/** The pains on the body and the numbers of the workout, after a tap on the knee. */
const afterKnee = async () => {
  jest.spyOn(BackHandler, "addEventListener");
  const hurt = jest.spyOn(cardio, "hurt");
  await toPaused(90_000);
  await press("It hurts");
  await press("Knee");
  return hurt;
};

test.each([
  ["its button", () => press("Close")],
  ["Back", () => phoneBack(jest.mocked(BackHandler.addEventListener))],
])("a tapped place is saved, also when the sheet is closed by %s", async (_, close) => {
  const hurt = await afterKnee();
  expect((await cardio.running())?.running.hurt).toBe("knee");
  await close();
  await wait();
  expect(hurt).toHaveBeenCalledTimes(1);
  expect((await cardio.running())?.paused).toBe(false);
  expect((await cardio.running())?.running).toMatchObject({ hurt: "knee", eased: true });
});

test("a tapped place is saved, also when the app is stopped", async () => {
  const hurt = await afterKnee();
  screen.unmount();
  expect(hurt).toHaveBeenCalledTimes(1);
  expect((await cardio.running())?.running).toMatchObject({ hurt: "knee", eased: true });
});

test("a second tap on a place does not make the workout easier again", async () => {
  await afterKnee();
  const steps = (await cardio.running())!.running.steps;
  await press("Shoulder");
  expect((await cardio.running())!.running.steps).toEqual(steps);
});

test("where the machine is closed for the place, the tap does not end the workout", async () => {
  await toPaused(90_000);
  await press("It hurts");
  await press("Head");
  await wait();
  expect((await cardio.running())?.running).toMatchObject({ hurt: "head", over: false });
  expect(screen.queryByRole("button", { name: /^Go on/ })).toBeNull();
  await press("Close");
  await wait();
  expect((await cardio.running())?.paused).toBe(true);
  expect((await cardio.running())?.over).toBe(false);
});

test("where the machine is closed, the button of the sheet finishes", async () => {
  await toPaused(90_000);
  await press("It hurts");
  await press("Head");
  await press("Finish");
  await wait();
  expect((await cardio.running())?.over).toBe(true);
  expect(screen.getByRole("button", { name: "Save workout" })).toBeOnTheScreen();
});

/* at 0.8 of a second the change cuts the part just after the clock */
test("Easier while paused shows the new speed at once", async () => {
  await toPaused(90_600);
  const speed = screen.getByText(/km\/h$/).props.children as string;
  await press("Easier");
  expect(screen.queryByText(speed)).toBeNull();
});

test.each(["Head", "Knee"])("Undo takes back %s and the workout stays paused", async (place) => {
  await toPaused(90_000);
  const before = (await cardio.running())!.running;
  await press("It hurts");
  await press(place);
  await press("Undo");
  await wait();
  const after = (await cardio.running())!;
  expect(after.paused).toBe(true);
  expect(screen.getByRole("button", { name: "Go on" })).toBeOnTheScreen();
  expect(after.running).toMatchObject({ hurt: null, eased: false, over: false });
  expect(after.running.steps).toEqual(before.steps);
  expect(after.running.session.name).toBe(before.session.name);
  expect((await cardio.you()).lost).toEqual([]);
});

test("Undo takes back the last place only, and a second tap on a place adds nothing", async () => {
  await toPaused(90_000);
  await press("It hurts");
  await press("Knee");
  await press("Knee");
  await press("Head");
  await press("Undo");
  expect((await cardio.running())?.running.hurt).toBe("knee");
  expect((await cardio.running())?.paused).toBe(true);
  await press("Undo");
  await wait();
  expect((await cardio.running())?.running.hurt).toBeNull();
});

test("Finish asks where at once, and keeps every place", async () => {
  const hurt = jest.spyOn(cardio, "hurt");
  await toPaused(90_000);
  await press("Finish");
  await press("Did something hurt?");
  await press("Knee");
  await press("Shoulder");
  expect(screen.getByRole("button", { name: "Something else" })).toBeOnTheScreen();
  await press("Save workout");
  expect(
    hurt.mock.calls
      .map(([area]) => area)
      .concat((await cardio.list())[0]!.hurt!)
      .sort(),
  ).toEqual(["knee", "shoulder"]);
});

test("a picked workout that will be easier says why above Start", async () => {
  const why = "You may not be rested yet, so do the easy version today.";
  const today = cardio.today;
  jest.spyOn(cardio, "today").mockImplementation(async (day, machine, id) => {
    const offer = await today(day, machine, id);
    return id && offer.state === "offer" ? { ...offer, line: why } : offer;
  });
  await draw();
  await press("Treadmill");
  await press("All workouts");
  await press(/^Gentle waves, .*20 min$/);
  expect(screen.getByText(why)).toBeOnTheScreen();
});

test("a picked workout that another one replaces shows that one, and can be done as planned", async () => {
  await cardio.start({ machine: "tread" }, momentOf(new Date()).day);
  await cardio.hurt("knee", "worse");
  await cardio.discard();
  const picked = sessionById("row-r3");
  await draw();
  await press("Rower");
  await press("All workouts");
  await press(new RegExp(`^${picked.name}, .*${Math.round(picked.min)} min$`));
  expect(screen.getByText("Your knee hurts, so no rowing today.")).toBeOnTheScreen();
  expect(screen.queryByText(`Rower, ${Math.round(picked.min)} min`)).toBeNull();
  await press("Do as planned");
  expect(screen.getByText(`Rower, ${Math.round(picked.min)} min`)).toBeOnTheScreen();
});

test("Finish and Saved say the same calories, those that are sent", async () => {
  first = "CardioRun";
  await cardio.start({ id: "tread-walk-20m" }, momentOf(new Date()).day);
  drawScreen(Home, { Cardio, CardioRun, Saved }, { cardio });
  await wait();
  await wait(10 * 60_000);
  await press("Finish");
  const said = screen.getByText(/^About \d+0 kcal$/).props.children as string;
  await press("Save workout");
  const entry = (await cardio.list())[0]!;
  expect(said).toBe(`About ${sentKcal(entry)} kcal`);
  expect(screen.getByRole("image", { name: new RegExp(said) })).toBeOnTheScreen();
});
