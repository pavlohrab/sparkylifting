/** A finished cardio workout in Progress and on Saved. */
import { fireEvent, screen } from "@testing-library/react-native";
import { dayBefore, momentOf } from "../src/core/body";
import { numbersOf } from "../src/core/lookingBack";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Progress } from "../src/screens/Progress";
import { Saved } from "../src/screens/Saved";
import { liveAppCardio } from "../src/services/cardioApp";
import { liveHistory } from "../src/services/liveHistory";
import { mockBody } from "../src/services/mockBody";
import { mockExercises } from "../src/services/mockExercises";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const TODAY = momentOf(new Date()).day;

const walk = {
  ...{ uid: "walk", id: "tread-walk-20m", machine: "tread", name: "Flat walk", date: TODAY },
  ...{ startedAt: `${TODAY}T08:00:00.000Z`, finishedAt: `${TODAY}T08:20:00.000Z` },
  ...{ day: Date.parse(TODAY) / 86_400_000, planned: 1200, done: 1200, hill: false },
  steps: [{ sec: 1200, effort: 3 }],
  all: [{ sec: 1200, effort: 3 }],
};
const run = {
  ...walk,
  ...{ uid: "run", id: "run", machine: "run", name: "Long run" },
  steps: [{ sec: 1200, effort: 4, run: true }],
  all: [{ sec: 1200, effort: 4, run: true }],
};
const lift: WorkoutRecord = {
  ...{ id: "lift", date: TODAY, name: "Push", sport: "lift", routineId: null, feel: "ok" },
  ...{ startedAt: `${TODAY}T10:00:00.000Z`, finishedAt: `${TODAY}T10:45:00.000Z`, pain: false },
  exercises: [
    {
      ...{ entryId: "e", key: "barbell-bench-press", name: "Bench press", supersetGroup: null },
      ...{ pain: null, state: null, program: false, planned: 1, asked: null, full: null },
      sets: [
        {
          ...{ kg: 60, reps: 8, seconds: null, meters: null, warmup: false, setType: null },
          ...{ rir: null, rpe: null, restSeconds: 90, startedAt: null, completedAt: null },
        },
      ],
    },
  ],
};
const liftRow = { kind: "workout" as const, id: lift.id, value: lift };
/** A day before this week. */
const LONG_AGO = dayBefore(TODAY, 14);
const oldLift = { ...liftRow, value: { ...lift, date: LONG_AGO } };

async function draw(records: (typeof walk)[], rows: (typeof liftRow)[] = []) {
  const store = mockStore(rows);
  if (records.length) {
    await store.write(records.map((value) => ({ kind: "cardio" as never, id: value.uid, value })));
  }
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  const swims = mockSwims({ on: true }, store, body, workout);
  const history = liveHistory(store, mockExercises());
  drawScreen(Progress, {}, { body, workout, cardio, swims, history });
  await moment();
  return { store, cardio };
}
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const button = (name: string) => screen.queryByRole("button", { name });
const fill = (region: string) =>
  (screen.getByTestId(region).props.fill as { payload: number }).payload;

test("someone with only cardio sees its muscles, without sets", async () => {
  await draw([run]);
  expect(screen.queryByText("Your first workout fills this in")).toBeNull();
  expect(fill("front quads")).not.toBe(fill("front forearms"));
  expect(button("Everything")).toBeNull();
  expect(screen.queryByText("Sets this week")).toBeNull();
  expect(screen.queryByText(/muscles got/)).toBeNull();
});

test("someone with only cardio has no Strength tab and no sets in Workouts", async () => {
  await draw([walk]);
  expect(screen.queryByRole("tab", { name: "Strength" })).toBeNull();
  fireEvent.press(screen.getByRole("tab", { name: "Workouts" }));
  await moment();
  expect(screen.getByLabelText("1 workout this week")).toBeTruthy();
  expect(screen.queryByLabelText(/sets? this week$/)).toBeNull();
});

test("a new week does not take the lifting sets from someone who does cardio too", async () => {
  await draw([run], [oldLift]);
  expect(button("Lifting")).not.toBeNull();
  expect(screen.getByText("Sets this week")).toBeTruthy();
});

test("cardio of an earlier week keeps Progress about cardio", async () => {
  await draw([{ ...run, date: LONG_AGO, day: Date.parse(LONG_AGO) / 86_400_000 }]);
  expect(screen.queryByText("Sets this week")).toBeNull();
  expect(screen.queryByText(/muscles got/)).toBeNull();
});

test("someone who swims and does cardio has no Lifting chip", async () => {
  const set = { ...lift.exercises[0]!.sets[0]!, kg: 0, reps: null, meters: 100 };
  const swim: WorkoutRecord = {
    ...{ ...lift, id: "swim", sport: "swim" },
    exercises: [{ ...lift.exercises[0]!, key: "pool:steady", sets: [set] }],
  };
  await draw([run], [{ ...liftRow, id: "swim", value: swim }]);
  expect(button("Pool")).not.toBeNull();
  expect(button("Lifting")).toBeNull();
  expect(screen.queryByText(/muscles got/)).toBeNull();
  expect(screen.queryByText("Sets this week")).toBeNull();
});

test("with lifting and cardio the body shows Everything, Lifting or Cardio", async () => {
  await draw([run], [liftRow]);
  const nothing = fill("front forearms");
  expect(button("Pool")).toBeNull();
  await press("Lifting");
  expect(fill("front quads")).toBe(nothing);
  expect(screen.getByText("Sets this week")).toBeTruthy();
  await press("Cardio");
  expect(fill("front quads")).not.toBe(nothing);
  expect(fill("front chest")).toBe(nothing);
});

test("a person who only lifts sees Progress as before", async () => {
  await draw([], [liftRow]);
  expect(button("Everything")).toBeNull();
  expect(screen.getByRole("tab", { name: "Strength" })).toBeTruthy();
  fireEvent.press(screen.getByRole("tab", { name: "Workouts" }));
  await moment();
  expect(screen.queryByText("Cardio minutes each week")).toBeNull();
});

test("Workouts lists cardio, and it can be changed and deleted with Undo", async () => {
  const { cardio } = await draw([walk], [liftRow]);
  fireEvent.press(screen.getByRole("tab", { name: "Workouts" }));
  await moment();
  expect(screen.getByText("Cardio minutes each week")).toBeTruthy();
  expect(screen.getByLabelText(/week of .* 20 min$/)).toBeTruthy();
  await press(/^Flat walk, .*, 20 min$/);
  await press("Change minutes");
  fireEvent.changeText(screen.getByLabelText("Minutes"), "3000");
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  fireEvent.changeText(screen.getByLabelText("Minutes"), "30");
  await press("Save changes");
  expect((await cardio.get("walk"))?.done).toBe(1800);
  await press("Undo");
  expect((await cardio.get("walk"))?.done).toBe(1200);
  await press(/^Flat walk, /);
  await press("Delete workout");
  await press("Delete workout");
  expect(await cardio.get("walk")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Flat walk/ })).toBeNull();
  await press("Undo");
  expect(screen.getByRole("button", { name: /^Flat walk/ })).toBeTruthy();
});

test("cardio is never counted as meters or as lifting", () => {
  const cardio = [{ uid: "a", name: "Walk", date: TODAY, finishedAt: "", minutes: 20 }];
  const numbers = numbersOf([lift], TODAY, cardio);
  expect(numbers).toMatchObject({ workouts: 2, sets: 1 });
  expect(numbers.weeks.at(-1)).toMatchObject({ kg: 480, meters: 0, minutes: 20 });
  expect(numbersOf([], dayBefore(TODAY, -7), cardio).weeksInRow).toBe(1);
});

test("Saved shows the muscles of a cardio workout", async () => {
  const store = mockStore();
  await store.write([{ kind: "cardio" as never, id: "run", value: run }]);
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const summary = {
    ...{ sessionId: "run", sport: "cardio" as const, name: "Long run", date: TODAY },
    ...{ big: { value: 20, unit: "minutes" }, facts: [], equipment: [], parts: [], next: "" },
  };
  const Screen = (props: object) => (
    <Saved
      {...(props as React.ComponentProps<typeof Saved>)}
      route={{ params: { summary } } as never}
    />
  );
  drawScreen(Screen, {}, { body, workout, cardio: liveAppCardio(store, { body, workout }) });
  await moment();
  expect(screen.getByRole("image").props.accessibilityLabel).toMatch(/quads/i);
});

test("an effort that only a newer version knows fills no muscle", async () => {
  const newer = { ...run, uid: "newer", steps: [{ sec: 600, effort: 6, run: true }] };
  const store = mockStore();
  await store.write(
    [walk, newer].map((value) => ({ kind: "cardio" as never, id: value.uid, value })),
  );
  const week = await liveHistory(store, mockExercises()).week(7, TODAY);
  expect(week.cardio?.quads).toBe(1.2);
});

test("a swim that felt hard reaches the week as hard", async () => {
  const set = lift.exercises[0]!.sets[0]!;
  const swim: WorkoutRecord = {
    ...lift,
    ...{ id: "swim", sport: "swim", feel: "hard" },
    exercises: [
      { ...lift.exercises[0]!, key: "pool:steady", sets: [{ ...set, meters: 100, reps: null }] },
    ],
  };
  const store = mockStore([{ kind: "workout", id: swim.id, value: swim }]);
  const week = await liveHistory(store, mockExercises()).week(7, TODAY);
  expect(week.swims).toMatchObject([{ part: "steady", hard: true }]);
});
