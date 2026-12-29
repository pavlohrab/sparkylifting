import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { PARTS } from "../src/core/poolParts";
import type { Routine } from "../src/core/routineTypes";
import { LevelGate } from "../src/screens/LevelGate";
import { Settings } from "../src/screens/Settings";
import { Train } from "../src/screens/Train";
import { liveRoutines } from "../src/services/liveRoutines";
import { liveSwims } from "../src/services/liveSwims";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import { mockSwims } from "../src/services/mockSwims";
import { mockStore } from "../src/services/store/mockStore";
import type { SwimSettings } from "../src/services/swimsTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const swim: Routine = {
  id: "swim",
  name: "Pool day",
  folder: null,
  sport: "swim",
  parts: [PARTS.steady.usual],
};

const go = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const settingsWith = async (start: Partial<SwimSettings>) => {
  const store = mockStore();
  await store.write([{ kind: "routine", id: swim.id, value: swim }]);
  const swims = mockSwims({ on: true, ...start }, store);
  drawScreen(Settings, {}, { swims });
  await moment();
  return { swims, routines: liveRoutines(store) };
};
const times = async (t200: string, t400: string) => {
  await go(/^Steady pace/);
  fireEvent.changeText(screen.getByLabelText("200 m"), t200);
  fireEvent.changeText(screen.getByLabelText("400 m"), t400);
  await go("Use this pace");
};

test("No ball today is still on after opening the store again, and off the next day", async () => {
  const store = mockStore();
  expect((await liveSwims(store, mockBody()).settings()).on).toBe(true);
  await liveSwims(store, mockBody()).set({ noBallOn: "2026-12-28" });
  const { noBallOn } = await liveSwims(store, mockBody()).settings();
  expect(noBallOn === "2026-12-28").toBe(true);
  expect(noBallOn === "2026-12-29").toBe(false);
});

test("swimming that an earlier build stored as off is on", async () => {
  const store = mockStore();
  await store.write([{ kind: "setting", id: "swim", value: { on: false, level: 400 } }]);
  const settings = await liveSwims(store, mockBody()).settings();
  expect(settings).toMatchObject({ on: true, level: 400 });
});

test("the level is asked before a swim, and only once", async () => {
  const swims = mockSwims({ on: true });
  const Today = () => (
    <LevelGate>
      <Text>Your swim</Text>
    </LevelGate>
  );
  const first = drawScreen(Today, {}, { swims });
  await moment();
  expect(screen.queryByText("Your swim")).toBeNull();
  await go("100 m");
  expect(screen.getByText("Your swim")).toBeTruthy();
  first.unmount();
  drawScreen(Today, {}, { swims });
  await moment();
  expect(screen.getByText("Your swim")).toBeTruthy();
});

test("a shorter level changes the saved pool routines only after yes", async () => {
  const { swims, routines } = await settingsWith({ level: 400 });
  await go(/^Your level/);
  await go("100 m");
  expect(screen.getByRole("header", { name: "Make your pool routines shorter too?" })).toBeTruthy();
  await go("Keep them");
  expect((await swims.settings()).level).toBe(100);
  expect(await routines.list()).toEqual([swim]);
  await go(/^Your level/);
  await go("50 m");
  await go("Make them shorter");
  const [changed] = await routines.list();
  expect(changed).toMatchObject({ parts: [{ part: "steady", meters: 25 }] });
});

test("below 400 m there is no pace and no word about talking", async () => {
  await settingsWith({ level: 200, pace: 118 });
  expect(screen.queryByText(/per 100 m/)).toBeNull();
  expect(screen.queryByText(/talk/i)).toBeNull();
});

test("the pool length is 25 m until 50 m is chosen", async () => {
  const { swims } = await settingsWith({ level: 200 });
  await go(/^Pool length, 25 m/);
  await go("50 m");
  expect((await swims.settings()).poolMeters).toBe(50);
  expect(await screen.findByText("50 m")).toBeTruthy();
});

test("3:40 and 7:36 give a pace of 1:58 per 100 m", async () => {
  const { swims } = await settingsWith({ level: 400 });
  await times("3:40", "7:36");
  expect((await swims.settings()).pace).toBe(118);
  // The row is readable again when the sheet has slid out
  expect(await screen.findByText("1:58 per 100 m")).toBeTruthy();
});

test("a 400 m time that is not more than twice the 200 m time is not used", async () => {
  const { swims } = await settingsWith({ level: 400 });
  await times("3:40", "7:20");
  expect(
    screen.getByText("Your 400 m time has to be more than twice your 200 m time."),
  ).toBeTruthy();
  expect((await swims.settings()).pace).toBeNull();
});

test("two times that give a pace nobody swims are not used", async () => {
  const { swims } = await settingsWith({ level: 400 });
  await times("3:40", "17:36");
  expect(screen.getByText("These two times don’t fit together. Check them.")).toBeTruthy();
  expect((await swims.settings()).pace).toBeNull();
});

test("an unsaved pool routine gets shorter too", async () => {
  const { routines } = await settingsWith({ level: 400 });
  await routines.keepDraft(swim);
  await go(/^Your level/);
  await go("50 m");
  await go("Make them shorter");
  const [draft] = await routines.drafts();
  expect(draft).toMatchObject({ parts: [{ part: "steady", meters: 25 }] });
});

test("with swimming off, Train skips a pool routine that would be next", async () => {
  const store = mockStore();
  const plan = mockPlan({}, store);
  const routines = liveRoutines(store);
  await store.write([{ kind: "routine", id: swim.id, value: swim }]);
  await routines.save({ id: "gym", name: "Gym day", folder: null, sport: "lift", exercises: [] });
  await plan.write({
    start: "2026-12-01",
    order: ["swim", "gym"],
    daysPerWeek: 2,
    mode: "in-order",
    weekday: {},
  });
  drawScreen(Train, {}, { plan, routines, swims: mockSwims() });
  await moment();
  expect(screen.getByRole("header", { name: "Gym day is next" })).toBeTruthy();
  expect(screen.queryByText(/Pool day/)).toBeNull();
});
