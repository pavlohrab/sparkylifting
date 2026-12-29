/** What can't be read or saved says so, and can be tried again. */
import { act, fireEvent, screen } from "@testing-library/react-native";
import { CardioRun } from "../src/cardio/screens/CardioRun";
import { MachinePage } from "../src/cardio/screens/Machines";
import { mockCardio } from "../src/cardio/services/mock";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { momentOf } from "../src/core/body";
import { Progress } from "../src/screens/Progress";
import type { AppCardio } from "../src/services/cardioApp";
import { liveHistory } from "../src/services/liveHistory";
import { mockExercises } from "../src/services/mockExercises";
import { mockReminders } from "../src/services/mockReminders";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

const full = new Error("full");
const LIST = "Your workouts couldn’t be opened.";
const ONE = "The workout couldn’t be opened.";
const AGAIN = "The workout couldn’t be opened. Try again.";
const TODAY = momentOf(new Date()).day;
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const appCardio = (): AppCardio => ({ ...mockCardio(), onChange: () => () => {} });

/** Progress with one workout of `sport`. */
function withOne(sport: "lift" | "swim" | "polo" | "cardio") {
  const at = { startedAt: `${TODAY}T10:00:00.000Z`, finishedAt: `${TODAY}T10:30:00.000Z` };
  const set = {
    ...{ kg: 20, reps: 8, seconds: null, meters: null, warmup: false, setType: null, rir: null },
    ...{ rpe: null, restSeconds: null, startedAt: at.startedAt, completedAt: at.startedAt },
  };
  const exercise = {
    ...{ entryId: "e", key: "catalog:row", name: "Row", supersetGroup: null, pain: null },
    ...{ state: null, program: false, planned: 1, asked: null, full: null, sets: [set] },
  };
  const lift = {
    ...{ id: "one", date: TODAY, name: "Monday", sport, routineId: null, feel: "ok" },
    ...{ pain: false, exercises: [exercise], ...at },
  } as WorkoutRecord;
  const walk = {
    ...{ uid: "one", date: TODAY, name: "Monday", kind: "timer", ex: "row", effort: 2 },
    ...{ sec: 600, done: 600, day: Date.parse(TODAY) / 86_400_000, ...at },
  };
  const store = mockStore(
    sport === "cardio"
      ? [{ kind: "cardio", id: "one", value: walk }]
      : [{ kind: "workout", id: "one", value: lift }],
  );
  return liveHistory(store, mockExercises());
}

test("workouts that can't be read say so, and Try again reads them", async () => {
  const history = withOne("lift");
  const past = jest.spyOn(history, "past").mockRejectedValueOnce(full);
  jest.spyOn(history, "week").mockRejectedValueOnce(full);
  drawScreen(Progress, {}, { history });
  await moment();
  expect(screen.getByText(LIST)).toBeOnTheScreen();
  await press("Try again");
  expect(screen.queryByText(LIST)).toBeNull();
  fireEvent.press(screen.getByText("Workouts"));
  await moment();
  expect(screen.getByText(LIST)).toBeOnTheScreen();
  await press("Try again");
  expect(past).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("button", { name: /^Monday, / })).toBeOnTheScreen();
});

test.each(["lift", "swim", "polo"] as const)("a %s that can't be opened says so", async (sport) => {
  const history = withOne(sport);
  const read = jest.spyOn(history, "workout").mockRejectedValueOnce(full);
  drawScreen(Progress, {}, { history });
  await moment();
  fireEvent.press(screen.getByText("Workouts"));
  await moment();
  await press(/^Monday, /);
  expect(screen.getByText(AGAIN)).toBeOnTheScreen();
  // One that is there and can't be read
  read.mockResolvedValueOnce(null);
  await press(/^Monday, /);
  expect(screen.getByText(AGAIN)).toBeOnTheScreen();
  await press(/^Monday, /);
  expect(screen.getByRole("button", { name: "Delete workout" })).toBeOnTheScreen();
});

test("a cardio workout that can't be opened says so, and a second tap reads it again", async () => {
  const cardio = appCardio();
  const get = jest.spyOn(cardio, "get").mockRejectedValue(full);
  drawScreen(Progress, {}, { history: withOne("cardio"), cardio });
  await moment();
  fireEvent.press(screen.getByText("Workouts"));
  await moment();
  await press(/^Monday, /);
  expect(screen.getByText(AGAIN)).toBeOnTheScreen();
  await press(/^Monday, /);
  expect(get).toHaveBeenCalledTimes(2);
});

test("a goal that can't be saved says so and goes back", async () => {
  const reminders = mockReminders();
  const { goal } = await reminders.read();
  jest.spyOn(reminders, "setGoal").mockRejectedValue(full);
  drawScreen(Progress, {}, { history: withOne("lift"), reminders });
  await moment();
  await press(/^More/);
  expect(screen.getByText("The goal couldn’t be saved. Try again.")).toBeOnTheScreen();
  expect(screen.getAllByText(new RegExp(`\\b${goal}\\b`)).length).toBeGreaterThan(0);
});

test("the running and the Finish screen of cardio say when they can't be read", async () => {
  const cardio = appCardio();
  await cardio.start({ machine: "tread" }, TODAY);
  const running = jest.spyOn(cardio, "running").mockRejectedValue(full);
  drawScreen(CardioRun, {}, { cardio });
  await moment();
  expect(screen.getByText(`${ONE} Go back and try again.`)).toBeOnTheScreen();
  running.mockRestore();
  await act(() => new Promise((done) => setTimeout(done, 700)));
  await press("Pause");
  // Finish takes no tap right after Pause
  await act(() => new Promise((done) => setTimeout(done, 700)));
  const again = jest.spyOn(cardio, "running").mockRejectedValue(full);
  await press("Finish");
  expect(screen.getByText(ONE)).toBeOnTheScreen();
  again.mockRestore();
  await press("Try again");
  expect(screen.getByText("A workout under one minute isn’t saved.")).toBeOnTheScreen();
});

test("a machine that can't be read says so, and so does a length that can't be saved", async () => {
  const cardio = appCardio();
  jest.spyOn(cardio, "today").mockRejectedValueOnce(full);
  jest.spyOn(cardio, "setLength").mockRejectedValue(full);
  const nothing = () => {};
  const Page = () => (
    <MachinePage
      {...{ machine: "tread", id: undefined, onBack: nothing, onStart: nothing }}
      {...{ onSave: nothing, onPrograms: nothing, onAll: nothing }}
    />
  );
  drawScreen(Page, {}, { cardio });
  await moment();
  expect(screen.getByText(ONE)).toBeOnTheScreen();
  await press("Try again");
  expect(screen.queryByText(ONE)).toBeNull();
  await press("20 min");
  expect(screen.getByText("That couldn’t be changed. Try again.")).toBeOnTheScreen();
});
