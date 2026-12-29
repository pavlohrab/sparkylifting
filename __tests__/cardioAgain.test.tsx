/** Signals, the phone clock and empty workouts, as the second review found them. */
import { useNavigation } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { Cardio } from "../src/cardio/screens/Cardio";
import { CardioRun } from "../src/cardio/screens/CardioRun";
import { CardioSheet } from "../src/cardio/screens/Detail";
import type { Machine } from "../src/cardio/core";
import { readCardio } from "../src/screens/cardioEntries";
import { Saved } from "../src/screens/Saved";
import { StartSheets, useStart } from "../src/screens/TrainWorkout";
import { cardioRoutines } from "../src/services/liveRoutines";
import { liveAppCardio } from "../src/services/cardioApp";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import type { LiftingServices } from "../src/services/types";
import { mockStore } from "../src/services/store/mockStore";
import { Button } from "../src/ui/Button";
import { drawScreen } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const DAY = "2026-12-28";
beforeEach(() => jest.useFakeTimers({ now: new Date("2026-12-28T10:00:00") }));
afterEach(() => jest.useRealTimers());

const wait = (ms = 600) => act(() => jest.advanceTimersByTimeAsync(ms));
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await wait();
};

function setup() {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const make = () => liveAppCardio(store, { body, workout });
  return { store, body, workout, make, cardio: make() };
}
type App = ReturnType<typeof setup>;

function open({ body, workout, cardio }: App, name: "Cardio" | "CardioRun", params?: object) {
  const Start = () => {
    const navigation = useNavigation<{ navigate: (name: string, params?: object) => void }>();
    useEffect(() => navigation.navigate(name, params), [navigation]);
    return null;
  };
  drawScreen(Start, { Cardio, CardioRun, Saved }, { body, workout, cardio });
  return wait();
}

/** Android: what is planned, and what it has shown. */
function phone() {
  const planned = new Map<string, { date: number; title: string }>();
  const shown = new Map<string, string>();
  const fired: { at: number; title: string }[] = [];
  const granted = { granted: true, canAskAgain: true } as never;
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(granted);
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async (given) => {
    const { date } = given.trigger as { date: number };
    planned.set(given.identifier!, { date, title: given.content.title! });
    return given.identifier!;
  });
  const cancel = jest.mocked(Notifications.cancelScheduledNotificationAsync);
  cancel.mockImplementation(async (id) => void planned.delete(id));
  const all = jest.mocked(Notifications.getAllScheduledNotificationsAsync);
  all.mockImplementation(async () =>
    [...planned.keys()].map((id) => ({ identifier: id }) as never),
  );
  const present = jest.mocked(Notifications.getPresentedNotificationsAsync);
  present.mockImplementation(async () =>
    [...shown.keys()].map((id) => ({ request: { identifier: id } }) as never),
  );
  const dismiss = jest.mocked(Notifications.dismissNotificationAsync);
  dismiss.mockImplementation(async (id) => void shown.delete(id));
  /** Shows what is due. */
  const ring = () => {
    for (const [id, { date, title }] of planned) {
      if (date > Date.now()) continue;
      planned.delete(id);
      shown.set(id, title);
      fired.push({ at: date, title });
    }
  };
  return { planned, shown, fired, ring };
}

describe("signals", () => {
  test("the one of the end still comes when Finish opened just before it, and Save takes it away", async () => {
    const android = phone();
    const app = setup();
    await app.cardio.start({ id: "tread-walk-10m" }, DAY);
    await open(app, "CardioRun");
    await wait(600_000);
    expect(screen.getByText("Finish Walk")).toBeOnTheScreen();
    expect([...android.planned.values()].map((one) => one.title)).toContain("Walk is done");
    android.ring();
    await wait();
    expect([...android.shown.values()]).toContain("Walk is done");
    await press(/^Save/);
    await wait();
    expect(android.planned.size + android.shown.size).toBe(0);
  });

  test("come back when the phone dropped them with the app", async () => {
    const android = phone();
    const app = setup();
    await app.cardio.start({ id: "tread-walk-10m" }, DAY);
    await wait(90_000);
    const before = [...android.planned.values()];
    expect(before.length).toBeGreaterThan(0);
    android.planned.clear();
    await app.make().running();
    await wait();
    expect([...android.planned.values()]).toEqual(before);
  });

  test("one for each new part and one for the end, whatever is tapped on the way", async () => {
    for (let seed = 1; seed <= 25; seed++) {
      let a = seed * 7919;
      const roll = (n: number) => (a = (a * 48271) % 2147483647) % n;
      const android = phone();
      const { cardio } = setup();
      const isFree = seed % 2 === 0;
      await cardio.start(isFree ? { empty: "tread" } : { id: "tread-walk-10m" }, DAY);
      if (isFree) {
        for (const machine of ["bike", "ellip"] as const)
          await cardio.addPart(machine, 1 + roll(3));
        await cardio.nextPart();
      }
      await wait(1000);
      let part = (await cardio.running())!.part;
      const expected: number[] = [];
      for (let i = 0; i < 2000; i++) {
        await wait(1000);
        android.ring();
        const view = (await cardio.running())!;
        if (view.over) {
          expected.push(Date.now());
          break;
        }
        if (view.part !== part) expected.push(Date.now());
        part = view.part;
        if (roll(60) === 0) {
          await cardio.pause();
          await wait(roll(50) * 1000);
          android.ring();
          await cardio.change(roll(2) ? 1 : -1);
          await cardio.goOn();
        }
        if (isFree && roll(80) === 0) await cardio.setNumber("level", 1 + roll(9));
      }
      expect(android.fired).toHaveLength(expected.length);
      android.fired.forEach(({ at }, i) =>
        expect(Math.abs(at - expected[i]!)).toBeLessThanOrEqual(1500),
      );
      await cardio.discard();
      await wait();
      expect(android.planned.size + android.shown.size).toBe(0);
    }
  }, 60_000);
});

test("the buttons still work when the phone clock was set back an hour", async () => {
  const app = setup();
  await app.cardio.start({ id: "tread-walk-10m" }, DAY);
  await open(app, "CardioRun");
  await wait(60_000);
  await press("Pause");
  await press("Go on");
  jest.setSystemTime(Date.now() - 3_600_000);
  await press("Pause");
  const view = (await app.cardio.running())!;
  expect(view.paused).toBe(true);
  expect(view.position).toBeGreaterThan(60);
  expect(view.position).toBeLessThan(65);
});

/** An empty workout of an earlier day, saved. */
async function emptyOne({ cardio }: App, machine: Machine, minutes = 10) {
  const got = await cardio.start({ empty: machine }, DAY);
  if (got.state !== "started") throw new Error(got.state);
  await wait(minutes * 60_000);
  await cardio.finish(got.uid, { feel: "ok", hurt: null });
  return got.uid;
}

describe("an empty workout before", () => {
  test("leaves the lengths of the machine and the lit one as they were", async () => {
    const app = setup();
    await emptyOne(app, "row");
    await open(app, "Cardio", { machine: "row" });
    expect(screen.getByRole("button", { name: "10 min" })).toBeSelected();
  });

  test("opens a plan once its minutes were done", async () => {
    const app = setup();
    await open(app, "Cardio", { machine: "bike" });
    const closed = () => screen.queryAllByText(/^Not open yet/).length;
    const before = closed();
    expect(before).toBeGreaterThan(0);
    await emptyOne(app, "bike", 20);
    await wait();
    expect(closed()).toBe(before);
    await emptyOne(app, "bike", 30);
    await wait();
    expect(closed()).toBe(before - 1);
  });
});

test("a pain that closes the machine makes the waiting parts lighter too", async () => {
  const { cardio } = setup();
  await cardio.start({ empty: "row" }, DAY);
  await cardio.addPart("bike", 5);
  await wait(60_000);
  expect(await cardio.hurt("shoulder", "little")).toBe("stop");
  const { steps } = (await cardio.running())!.running;
  expect(steps.at(-1)).toMatchObject({ machine: "bike", effort: 2 });
});

test("after a pain that closed the rower, the treadmill that waited has no Incline", async () => {
  const app = setup();
  await app.cardio.start({ empty: "row" }, DAY);
  await app.cardio.addPart("tread", 5);
  await wait(60_000);
  await app.cardio.hurt("shoulder", "little");
  await app.cardio.nextPart();
  await open(app, "CardioRun");
  expect(screen.getByText("Speed")).toBeOnTheScreen();
  expect(screen.queryByText("Incline")).toBeNull();
});

test("the row of a routine says what starts today, and not the length that the body cuts", async () => {
  const { store, cardio, body } = setup();
  const own = cardioRoutines(store);
  await own.save({
    ...{ id: "r1", name: "Evening walk", folder: null, sport: "cardio" },
    ...{ machine: "tread", workout: "tread-walk-30m" },
  });
  const row = async () =>
    (await readCardio({ cardio, cardioRoutines: own } as unknown as LiftingServices))[0];
  expect(await row()).toMatchObject({ size: "Treadmill, 30 min" });
  await body.addInjury({
    ...{ area: "knee", side: "left", cleared: null },
    from: { day: DAY, at: new Date().toISOString() },
  });
  expect(await row()).toMatchObject({
    size: "Treadmill, 10 min",
    line: "Your knee is injured, so this is easier.",
  });
  await cardio.start({ id: "tread-walk-30m" }, DAY);
  expect((await cardio.running())!.running.planned).toBe(600);
});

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
  [226, "You did 4 minutes."],
  [20, "You did 20 seconds."],
])("the question names no length for an empty workout, at %i s", async (sec, said) => {
  const { body, workout, cardio } = setup();
  await cardio.start({ empty: "bike" }, DAY);
  await wait(sec * 1000);
  await cardio.pause();
  drawScreen(Starter, {}, { body, workout, cardio });
  await wait();
  await press("Go");
  expect(screen.getByText(new RegExp(said.replace(".", "\\.")))).toBeOnTheScreen();
});

test("the stair climber to its end, then changed, deleted and brought back", async () => {
  const app = setup();
  const { cardio, body, workout } = app;
  await cardio.start({ machine: "climb" }, DAY);
  const { running } = (await cardio.running())!;
  await open(app, "CardioRun");
  await wait(running.planned * 1000 + 600);
  await wait();
  const minutes = Math.round(running.planned / 60);
  expect(screen.getByText(`${minutes}`)).toBeOnTheScreen();
  await press(/^Save/);
  await wait();
  expect(JSON.stringify(screen.toJSON())).toContain(`"${minutes}`);
  const before = await cardio.get(running.uid);
  expect(before!.done).toBe(running.planned);
  screen.unmount();

  const Sheet = () => <CardioSheet uid={running.uid} onClose={() => {}} onDone={() => {}} />;
  drawScreen(Sheet, {}, { body, workout, cardio });
  await wait();
  await press("Change minutes");
  fireEvent.changeText(screen.getByLabelText("Minutes"), "25");
  await press("Save changes");
  expect((await cardio.get(running.uid))!.done).toBe(1500);
  await press("Undo");
  expect(await cardio.get(running.uid)).toEqual(before);
  await press("Cancel");
  await press("Delete workout");
  await press("Delete workout");
  expect(await cardio.get(running.uid)).toBeNull();
  await press("Undo");
  expect(await cardio.get(running.uid)).toEqual(before);
});
