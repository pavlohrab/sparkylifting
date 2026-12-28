/** The body in Progress shows lifting and swimming of the week together. */
import { fireEvent, screen } from "@testing-library/react-native";
import { processColor, StyleSheet, useColorScheme } from "react-native";
import { dayBefore, momentOf } from "../src/core/body";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { Progress } from "../src/screens/Progress";
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { mockExercises } from "../src/services/mockExercises";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: jest.fn(() => "light"),
}));
beforeEach(() => jest.mocked(useColorScheme).mockReturnValue("light"));

const TODAY = momentOf(new Date()).day;
const LAST_WEEK = dayBefore(TODAY, 8);
const WAVE = /A wave means/;

const sets = (count: number, meters: number | null, reps: number | null): DoneSet[] =>
  Array.from({ length: count }, () => ({
    ...{ kg: 0, reps, seconds: null, meters, warmup: false, setType: null, rir: null, rpe: null },
    ...{ restSeconds: 30, startedAt: null, completedAt: `${TODAY}T10:01:00.000Z` },
  }));
const exercise = (key: string, done: DoneSet[]): DoneExercise => ({
  ...{ entryId: key, key, name: key, supersetGroup: null, pain: null, state: null },
  ...{ program: false, planned: done.length, asked: null, full: null, sets: done },
});
const workout = (sport: "lift" | "swim", exercises: DoneExercise[], date = TODAY) => {
  const value: WorkoutRecord = {
    ...{ id: `${sport} ${date}`, date, name: sport, sport, routineId: null, feel: "ok" },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T10:45:00.000Z` },
    ...{ pain: false, exercises },
  };
  return { kind: "workout" as const, id: value.id, value };
};

/** Twelve sets of squats, and nothing for the lats. */
const lifted = workout("lift", [exercise("barbell-back-squat", sets(12, null, 8))]);
/** Steady freestyle: main lats and chest, about 26 minutes. */
const swum = (date = TODAY) =>
  workout("swim", [exercise("pool:steady", sets(12, 100, null))], date);

async function draw(rows: ReturnType<typeof workout>[], on = true) {
  const store = mockStore(rows);
  const body = liveBody(store, mockExercises());
  drawScreen(
    Progress,
    {},
    {
      ...{ body, swims: mockSwims({ on }, store, body, mockWorkout(store, body)) },
      history: liveHistory(store, mockExercises()),
    },
  );
  await moment();
}
const fill = (region: string) =>
  (screen.getByTestId(region).props.fill as { payload: number }).payload;
const HIDDEN = { includeHiddenElements: true };
const choose = async (name: string) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const choice = () => screen.queryByRole("button", { name: "Everything" });

test.each([
  ["with swimming off", [lifted, swum()], false],
  ["without any swim", [lifted], true],
])("%s Progress stays as it was", async (_, rows, on) => {
  await draw(rows, on);
  expect(screen.getByText("10+ sets", HIDDEN)).toBeTruthy();
  expect(screen.getByText(/^muscles got \d+ sets or more/)).toBeTruthy();
  expect(choice()).toBeNull();
  expect(screen.queryByText("A little", HIDDEN)).toBeNull();
  expect(screen.queryByText(WAVE)).toBeNull();
  expect(screen.queryByLabelText(/in the pool/)).toBeNull();
});

test("the body shows Everything, Lifting or Pool", async () => {
  await draw([lifted, swum()]);
  expect(screen.getByText(/^muscles got \d+ lifting sets or more/)).toBeTruthy();
  const nothing = fill("front abs");
  const quads = fill("front quads");
  const lats = fill("back lats");
  expect(quads).not.toBe(nothing);
  expect(lats).not.toBe(nothing);
  await choose("Lifting");
  expect(fill("front quads")).toBe(quads);
  expect(fill("back lats")).toBe(nothing);
  await choose("Pool");
  expect(fill("front quads")).toBe(nothing);
  expect(fill("back lats")).toBe(lats);
});

test("in dark mode the four levels have four colors", async () => {
  jest.mocked(useColorScheme).mockReturnValue("dark");
  await draw([lifted, swum()]);
  const colors = ["Nothing", "A little", "Some", "A lot"].map(
    (name) =>
      StyleSheet.flatten(screen.getByTestId(`level ${name}`, HIDDEN).props.style).backgroundColor,
  );
  expect(new Set(colors).size).toBe(4);
  // Chest swam about 26 minutes, and the squats are a lot
  expect(fill("front chest")).toBe(processColor(colors[2] as string));
  expect(fill("front quads")).toBe(processColor(colors[3] as string));
});

test("the weekly sets stay sets", async () => {
  await draw([lifted, swum()]);
  expect(screen.getByLabelText("Lats, 0 of 10 sets, also used in the pool")).toBeTruthy();
  expect(screen.getByText("2 of 13")).toBeTruthy();
});

test("a muscle that only swam shows its swims", async () => {
  await draw([lifted, swum()]);
  expect(screen.getByLabelText(/^Lats, .*pool$/)).toBeTruthy();
  expect(screen.getAllByText("Some in the pool").length).toBeGreaterThan(0);
  expect(screen.queryByText(/No exercise has worked/)).toBeNull();
});

test("a wave shows that the pool used a muscle, and it is explained at the scale", async () => {
  await draw([lifted, swum()]);
  expect(screen.getAllByTestId("wave").length).toBeGreaterThan(0);
  expect(screen.getByText(WAVE)).toBeTruthy();
});

test("a week without a swim has the choice and no wave", async () => {
  await draw([lifted, swum(LAST_WEEK)]);
  expect(choice()).toBeTruthy();
  expect(screen.queryByTestId("wave")).toBeNull();
  expect(screen.queryByText(WAVE)).toBeNull();
});

test("someone who swims and never lifted sees no count of lifting sets", async () => {
  await draw([swum()]);
  expect(screen.queryByText(/muscles got/)).toBeNull();
  expect(screen.queryByText("Sets this week")).toBeNull();
  expect(screen.queryByRole("button", { name: "Lifting" })).toBeNull();
  expect(screen.getByText("A little", HIDDEN)).toBeTruthy();
});

test("equal muscles keep their places for someone who only lifts", async () => {
  // Forearms come first, and traps reach the same 4 sets
  const rows = [
    workout("lift", [
      exercise("barbell-wrist-curl", sets(2, null, 8)),
      exercise("barbell-shrug", sets(4, null, 8)),
    ]),
  ];
  await draw(rows, false);
  const names = screen
    .getAllByLabelText(/^(Forearms|Traps), 4 of 10/)
    .map((tile) => String(tile.props.accessibilityLabel).split(",")[0]);
  expect(names).toEqual(["Forearms", "Traps"]);
});
