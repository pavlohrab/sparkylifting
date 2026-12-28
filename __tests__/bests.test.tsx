import { fireEvent, screen } from "@testing-library/react-native";
import { dayBefore, momentOf } from "../src/core/body";
import type { DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { Exercise } from "../src/screens/Exercise";
import { Progress } from "../src/screens/Progress";
import { liveHistory } from "../src/services/liveHistory";
import { mockExercises } from "../src/services/mockExercises";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const TODAY = momentOf(new Date()).day;

const set = (kg: number, reps = 1): DoneSet => ({
  ...{ kg, reps, seconds: null, warmup: false, meters: null, setType: "normal" },
  ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: null },
});
const workout = (id: string, date: string, kg: number): WorkoutRecord => ({
  ...{ id, date, name: id, sport: "lift", routineId: null, feel: null, pain: false },
  ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T10:45:00.000Z` },
  exercises: [
    {
      ...{ entryId: "e", key: "barbell-bench-press", name: "Bench press", supersetGroup: null },
      ...{ pain: null, state: null, program: false, planned: 1, asked: null, full: null },
      sets: [set(kg)],
    },
  ],
});

async function draw(...all: WorkoutRecord[]) {
  const store = mockStore(all.map((value) => ({ kind: "workout" as const, id: value.id, value })));
  drawScreen(Progress, { Exercise }, { history: liveHistory(store, mockExercises()) });
  await moment();
}
const open = async (part: string) => {
  fireEvent.press(screen.getByRole("tab", { name: part }));
  await moment();
};

const bench = [workout("old", dayBefore(TODAY, 40), 60), workout("new", TODAY, 62.5)];

it("opens the exercise of a new best", async () => {
  await draw(...bench);
  await open("Strength");
  expect(screen.getByText("New bests this month")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Bench press, 62.5 kg, 1 rep" }));
  await moment();
  expect(screen.queryByText("New bests this month")).toBeNull();
});

it("says the numbers and the kg of each week, and draws the equipment in a row", async () => {
  await draw(...bench);
  await open("Workouts");
  expect(screen.getByLabelText("1 workout this week")).toBeTruthy();
  expect(screen.getByLabelText("1 set this week")).toBeTruthy();
  expect(screen.getByLabelText(/^Kg lifted each week.* 62.5 kg$/)).toBeTruthy();
  expect(screen.getAllByTestId("gear-bar", { includeHiddenElements: true })).toHaveLength(2);
});
