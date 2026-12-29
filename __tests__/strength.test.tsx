import { fireEvent, screen } from "@testing-library/react-native";
import { dayBefore, momentOf } from "../src/core/body";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { Progress } from "../src/screens/Progress";
import { liveHistory } from "../src/services/liveHistory";
import { mockExercises } from "../src/services/mockExercises";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const TODAY = momentOf(new Date()).day;

const set = (kg: number, reps = 10): DoneSet => ({
  ...{ kg, reps, seconds: null, warmup: false, meters: null, setType: "normal" },
  ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: null },
});
const done = (key: string, name: string, sets: DoneSet[]): DoneExercise => ({
  ...{ entryId: key, key, name, supersetGroup: null, pain: null, state: null, program: false },
  ...{ planned: sets.length, asked: null, full: null, sets },
});
const at = (ago: number, ...exercises: DoneExercise[]): WorkoutRecord => {
  const date = dayBefore(TODAY, ago);
  return {
    ...{ id: `w${ago}`, date, name: "w", sport: "lift", routineId: null, feel: null },
    ...{ pain: false, startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    exercises,
  };
};
const bench = (kg: number) => done("dumbbell-bench-press", "Dumbbell Bench Press", [set(kg)]);
const helped = (kg: number) => done("assisted-pull-up", "Assisted Pull-Up", [set(kg, 8)]);

const OWN = { id: "own-2", name: "Band press", equipment: [], metric: "weight" as const };
const own = [{ ...OWN, muscles: { main: ["chest" as const], helping: [] } }];

async function open(...all: WorkoutRecord[]) {
  const store = mockStore(all.map((value) => ({ kind: "workout" as const, id: value.id, value })));
  drawScreen(Progress, {}, { history: liveHistory(store, mockExercises({ own })) });
  await moment();
  fireEvent.press(screen.getByRole("tab", { name: "Strength" }));
  await moment();
}

/** A workout each week: 14 kg until two months ago, then 16. */
const WEEKLY = Array.from({ length: 30 }, (_, i) =>
  at(7 * i, bench(7 * i < 56 ? 16 : 14), ...(7 * i < 70 ? [helped(i ? 10 : 0)] : [])),
);

it("has a row for each muscle with the change and the newest set", async () => {
  await open(...WEEKLY);
  expect(screen.getByText("Your strength")).toBeTruthy();
  expect(screen.getByText("Last 3 months")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Chest, +14%, Dumbbell Bench Press, 16 kg each × 10" }),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Back, Assisted Pull-Up, No help × 8" })).toBeTruthy();
});

it("opens the exercises of a muscle with where they started", async () => {
  await open(...WEEKLY);
  fireEvent.press(screen.getByRole("button", { name: /^Chest/ }));
  await moment();
  expect(screen.getByText("14 kg each × 10 → 16 kg each × 10")).toBeTruthy();
  expect(
    screen.getByLabelText("Dumbbell Bench Press, 14 kg each × 10 to 16 kg each × 10"),
  ).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Close" }));
});

it("lists what has no muscle under Other exercises", async () => {
  const sled = (kg: number) => done("own-1", "Sled thing", [set(kg)]);
  await open(...WEEKLY, at(31, sled(30)), at(3, sled(40)));
  expect(screen.getByText("Other exercises")).toBeTruthy();
  // Also a new best above
  expect(screen.getAllByText("Sled thing").length).toBeGreaterThan(0);
  expect(screen.getByText("30 kg × 10 → 40 kg × 10")).toBeTruthy();
});

it("puts an own exercise with its muscle", async () => {
  await open(at(0, done("own-2", "Band press", [set(10)])));
  expect(screen.getByRole("button", { name: "Chest, Band press, 10 kg × 10" })).toBeTruthy();
});

it("says Same when a muscle stayed as it was", async () => {
  await open(...Array.from({ length: 30 }, (_, i) => at(7 * i, bench(16))));
  expect(screen.getByText("Same")).toBeTruthy();
});

it("says one set once when nothing changed", async () => {
  await open(...Array.from({ length: 4 }, (_, i) => at(7 * i, bench(16))));
  fireEvent.press(screen.getByRole("button", { name: /^Chest/ }));
  await moment();
  expect(screen.getByLabelText("Dumbbell Bench Press, 16 kg each × 10")).toBeTruthy();
  expect(screen.queryByText(/→/)).toBeNull();
});

it("says Same just under 5%", async () => {
  await open(...Array.from({ length: 30 }, (_, i) => at(7 * i, bench(7 * i < 56 ? 52.3 : 50))));
  expect(screen.getByText("Same")).toBeTruthy();
});

it("shows reps for a help that nobody filled in", async () => {
  await open(at(0, helped(0)));
  expect(screen.getByRole("button", { name: "Back, Assisted Pull-Up, 8 reps" })).toBeTruthy();
});

it("says that there was nothing for 3 months", async () => {
  await open(at(120, bench(16)));
  expect(screen.getByText("Nothing in the last 3 months.")).toBeTruthy();
  expect(screen.queryByText("Last 3 months")).toBeNull();
});

it("says what comes here before there is a set", async () => {
  await open(at(0, done("own-1", "Sled thing", [])));
  expect(screen.getByText("Your strength shows here after your first workout.")).toBeTruthy();
});
