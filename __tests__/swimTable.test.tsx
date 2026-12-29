import { act, fireEvent, screen } from "@testing-library/react-native";
import { PARTS } from "../src/core/poolParts";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Swim } from "../src/screens/Swim";
import { Train } from "../src/screens/Train";
import { momentOf } from "../src/core/body";
import { SwimDone } from "../src/screens/SwimSheetParts";
import { mockBody } from "../src/services/mockBody";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { SwimServices } from "../src/services/swimsTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { toSession } from "../src/sync/workouts";
import { drawScreen, moment } from "./helpers/drawScreen";
import { later, plus, sportTab } from "./helpers/plus";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const today = () => momentOf(new Date()).day;
let store: ReturnType<typeof mockStore>;
let workout: WorkoutServices;
let body: ReturnType<typeof mockBody>;
let swims: SwimServices;

beforeEach(async () => {
  store = mockStore();
  body = mockBody();
  workout = mockWorkout(store, body);
  swims = mockSwims({ on: true, level: 400 }, store, body, workout);
  drawScreen(Train, { Swim }, { swims, body, workout });
  await moment();
  if (expect.getState().currentTestName?.startsWith("after the swim")) return;
  await plus("Pool", "Start an empty workout");
  await press("Add part");
});

const press = async (name: string | RegExp, at = 0) => {
  fireEvent.press(screen.getAllByRole("button", { name })[at]!);
  await moment();
};
const tick = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("checkbox", { name }));
  await moment();
};
const type = async (digits: string) => {
  // A set number is read as its digit too, so the key is the one labelled so
  for (const key of digits) {
    fireEvent.press(screen.getByLabelText(key, { exact: true }));
    await moment();
  }
};
const has = (text: string | RegExp) => screen.queryAllByText(text).length > 0;
/** Adds a freestyle of so many sets as the sheet offers them. */
const addFreestyle = async (less: number) => {
  await press(/^Freestyle, /);
  for (let i = 0; i < less; i++) await press("Less sets");
  await press(/^Add \d/);
  await act(() => new Promise((done) => setTimeout(done, 600)));
  await press("Done");
};
const finish = () => swims.finish({ feel: "ok", hurt: "no", repeat: [] }, today());
const record = async () => (await store.list<WorkoutRecord>("workout"))[0]!;

test("after the swim: from the plus to 2 × 4 lengths, 70%, 5:00, saved, opened and sent", async () => {
  let taps = 0;
  const tap = async (name: string | RegExp) => {
    taps++;
    await press(name);
  };
  later();
  await tap("Start or add");
  later();
  taps++;
  await sportTab("Pool");
  await tap("Start an empty workout");
  // Empty, as a lifting workout is
  expect(screen.queryByRole("button", { name: /^Freestyle, / })).toBeNull();
  await tap("Add part");
  await tap(/^Freestyle, /);
  taps++;
  await fireEvent.press(screen.getByLabelText(/^Sets, 6/));
  await fireEvent.changeText(screen.getByLabelText("Sets"), "2");
  await fireEvent(screen.getByLabelText("Sets"), "submitEditing");
  await tap("Add 2 × 4 lengths (100 m)");
  await act(() => new Promise((done) => setTimeout(done, 600)));
  await tap("Done");
  taps++;
  await tick("Freestyle done");
  expect(taps).toBe(9);
  await press("Freestyle, time, not set");
  await type("5");
  await press("Done");
  expect(has("2 × 4 lengths (100 m), 70%, 5:00")).toBe(true);
  for (const set of [1, 2]) {
    const row = `Freestyle, set ${set}`;
    expect(screen.getByRole("button", { name: `${row}, 4 lengths` })).toBeTruthy();
    expect(screen.getByRole("button", { name: `${row}, 70 percent` })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: `${row} done` })).toBeChecked();
  }

  await act(finish);
  const saved = await record();
  expect(saved.exercises[0]).toMatchObject({ seconds: 300, planned: 2 });
  expect(saved.exercises[0]!.sets.map((set) => [set.meters, set.rpe])).toEqual([
    [100, 7],
    [100, 7],
  ]);
  // Longer than the clock, so the training took as long
  expect(Date.parse(saved.finishedAt) - Date.parse(saved.startedAt)).toBe(300_000);
  expect(toSession(saved, (key) => key, null).exercises![0]).toMatchObject({ duration_minutes: 5 });
  drawScreen(() => <SwimDone workout={saved} />);
  expect(screen.getByText("2 × 4 lengths (100 m), 70%, 5:00")).toBeTruthy();
});

test("a row has numbers of its own, and they go on to the rows after it", async () => {
  await addFreestyle(3);
  await press("Freestyle, set 2, 4 lengths");
  await type("2");
  await press("Next");
  await type("90");
  await press("Set done");
  const [card] = (await swims.running(today()))!;
  expect(card!.rows.map(({ part, done }) => [part.meters, part.intensity, done])).toEqual([
    [100, undefined, false],
    [50, 90, true],
    [50, 90, false],
  ]);
  await tick("Freestyle, set 1 done");
  await act(finish);
  const [first] = (await record()).exercises;
  expect(first!.planned).toBe(3);
  expect(first!.sets.map((set) => [set.meters, set.rpe])).toEqual([
    [100, 7],
    [50, 9],
  ]);
});

test("a set is added, and removed with a way back", async () => {
  await addFreestyle(5);
  await press("Add set");
  expect(screen.getAllByRole("checkbox", { name: /set \d done/ })).toHaveLength(2);
  await press("Options for Freestyle, set 2");
  await press("Remove set");
  expect(screen.getAllByRole("checkbox", { name: /set \d done/ })).toHaveLength(1);
  await press("Undo");
  expect(screen.getAllByRole("checkbox", { name: /set \d done/ })).toHaveLength(2);
});

test("the next training shows what was swum last time", async () => {
  await addFreestyle(5);
  await tick("Freestyle done");
  await act(finish);
  await swims.startEmpty(today());
  await swims.addPart(PARTS.steady.usual);
  drawScreen(Swim, {}, { swims, body, workout });
  await moment();
  expect(screen.getAllByText("4, 70%").length).toBeGreaterThan(0);
});

test("an old count of repeats opens unchanged, and a pain leaves what was swum", async () => {
  await addFreestyle(4);
  await swims.tick(0, 1, today());
  const [card] = (await swims.running(today()))!;
  expect(card!.rows.map(({ done }) => done)).toEqual([true, false]);
  expect(workout.running()!.pool!.sets).toBeUndefined();
});

test("with an injured knee an open row gets no harder than today", async () => {
  await addFreestyle(5);
  await act(() =>
    body.addInjury({
      area: "knee",
      side: "left",
      cleared: null,
      from: { day: today(), at: new Date().toISOString() },
    }),
  );
  await swims.changeRows(
    0,
    { kind: "value", at: 0, key: "intensity", value: 100, also: [] },
    today(),
  );
  const [card] = (await swims.running(today()))!;
  // The knee makes it the easy freestyle at 50%
  expect(card!.rows[0]!.part.intensity).toBe(50);
});

test("a speed part asks for the last one in seconds, and for no other time", async () => {
  await press("Done");
  await act(async () => {
    await swims.addPart({ part: "fast", repeats: 2, meters: 25, intensity: 100, restSeconds: 60 });
  });
  await moment();
  expect(screen.getByText("Last one")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Freestyle, time/i })).toBeNull();
  await press(/Freestyle, last one/i);
  await type("27");
  expect((await swims.running(today()))!.at(-1)!.time).toBe(27);
});

test("quick taps on More count each", async () => {
  await addFreestyle(4);
  await press("Freestyle, set 1, 4 lengths");
  for (let i = 0; i < 3; i++) fireEvent.press(screen.getByRole("button", { name: "More" }));
  await moment();
  expect((await swims.running(today()))![0]!.rows.map(({ part }) => part.meters)).toEqual([
    175, 175,
  ]);
  await press("Hide");
  await press("Freestyle, time, not set");
  for (let i = 0; i < 3; i++) fireEvent.press(screen.getByRole("button", { name: "More" }));
  await moment();
  expect((await swims.running(today()))![0]!.time).toBe(180);
});

test("a part of 20 sets is ticked at once, and one of them corrected", async () => {
  await swims.addPart({ ...PARTS.steady.usual, repeats: 20, meters: 25 });
  await press("Done");
  await tick("Freestyle done");
  await press("Freestyle, set 20, 1 length");
  await press("More");
  await press("Hide");
  expect(has("19 × 1 length (25 m), 70%; 2 lengths (50 m), 70%")).toBe(true);
});

test("a distance that passes a whole length while it is typed stays in meters", async () => {
  await swims.addPart({ ...PARTS.sprint.usual, repeats: 1, meters: 15 });
  await press("Done");
  await press(/set 1, 15$/);
  await type("250");
  expect((await swims.running(today()))![0]!.rows[0]!.part.meters).toBe(250);
});

test("a set that wasn't there last time has no previous one", async () => {
  await addFreestyle(5);
  await tick("Freestyle done");
  await act(finish);
  await swims.startEmpty(today());
  await swims.addPart({ ...PARTS.steady.usual, repeats: 2 });
  drawScreen(Swim, {}, { swims, body, workout });
  await moment();
  expect(screen.getAllByText("4, 70%")).toHaveLength(1);
  expect(screen.getAllByText("None")).toHaveLength(1);
});

test("the rest is said once", async () => {
  await addFreestyle(5);
  expect(has(/Rest \d:\d\d/)).toBe(false);
  expect(screen.getByRole("adjustable", { name: /^Rest, / })).toBeTruthy();
});
