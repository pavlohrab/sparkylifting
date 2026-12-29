/** "New exercises" in the sheet of a muscle says the same weight as a workout would. */
import { fireEvent, screen, within } from "@testing-library/react-native";
import { Text } from "react-native";
import shares from "../src/catalog/firstWeight.json";
import { byId } from "../src/catalog/types";
import { dayBefore, momentOf } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { RoutineExercise } from "../src/core/routineTypes";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { Icon } from "../src/ui/Icon";
import { Progress } from "../src/screens/Progress";
import { guessFor, newExercises } from "../src/services/firstWeights";
import { liveBody, markChanges } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { liveSettings } from "../src/services/liveSettings";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = momentOf(new Date()).day;
const NOW = new Date().toISOString();

const set = (kg: number): DoneSet => ({
  ...{ kg, reps: 8, seconds: null, warmup: false, setType: null, meters: null, restSeconds: null },
  ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
});
const done = (key: string, kg: number): DoneExercise => ({
  ...{ entryId: key, key, name: byId(key)!.name, supersetGroup: null, pain: null, state: null },
  ...{ program: false, planned: 3, asked: null, full: null, sets: [set(kg), set(kg), set(kg)] },
});
const at = (ago: number, ...exercises: DoneExercise[]): WorkoutRecord => {
  const date = dayBefore(TODAY, ago);
  return {
    ...{ id: `w${ago}`, date, name: "w", sport: "lift", routineId: null, feel: "ok" },
    ...{ pain: false, startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    exercises,
  };
};
const BENCH = at(3, done("barbell-bench-press", 60));

function servicesOf(...all: WorkoutRecord[]) {
  const store = mockStore(all.map((value) => ({ kind: "workout" as const, id: value.id, value })));
  const exercises = mockExercises();
  const body = liveBody(store, exercises);
  const workout = liveWorkout(store, body, {
    ...{ set: async () => {}, exact: async () => true, openExactSettings: async () => {} },
  });
  return { store, workout, history: liveHistory(store, exercises, body) };
}
const ofEight = (id: string): RoutineExercise => ({
  ...routineExercise(byId(id)!),
  repsMin: 8,
});
const sore = () => {
  const from = { day: TODAY, at: NOW };
  const mark = { id: "m1", muscle: "front-delts" as const, kind: "sore" as const, from, to: null };
  return markChanges({ opened: [mark], closed: [] });
};

const FIVE = [
  "dumbbell-bench-press",
  "machine-chest-press",
  "dumbbell-shoulder-press",
  "barbell-overhead-press",
  "dumbbell-incline-bench-press",
];

it.each(["as usual", "with a sore shoulder", "with the suggestions off"])(
  "says the weight that the workout says, %s",
  async (how) => {
    const { store, workout } = servicesOf(BENCH, at(5, done("barbell-overhead-press", 40)));
    if (how === "with a sore shoulder") await store.write(sore());
    if (how === "with the suggestions off") {
      const settings = liveSettings(store);
      await settings.setTraining({ ...(await settings.training()), suggest: false });
    }
    const from = await workout.firstFrom(TODAY);
    const five = FIVE.map(ofEight);
    const routine = { id: "r1", name: "Upper", folder: null, sport: "lift" as const };
    await workout.start({ ...routine, exercises: five }, TODAY, []);
    const { exercises } = workout.running()!.session;
    for (const e of five) {
      // A done one has its own weight, and one that is left out is not in the workout
      if (e.catalogId === "barbell-overhead-press") continue;
      const inWorkout = exercises.find((one) => one.key === e.catalogId);
      expect([e.catalogId, guessFor(e, from)?.kg ?? 0]).toEqual([
        e.catalogId,
        inWorkout?.sets[0]!.kg ?? 0,
      ]);
    }
    for (const muscle of ["Chest", "Shoulders"]) {
      for (const one of newExercises(muscle, from)) {
        expect(one.kg).toBe(guessFor(ofEight(one.key), from)!.kg);
      }
    }
    if (how === "with the suggestions off") expect(newExercises("Chest", from)).toEqual([]);
    else expect(newExercises("Chest", from).length).toBe(3);
  },
);

it("lists the same move first, then the others, each by rank", async () => {
  const { workout } = servicesOf(at(3, done("lat-pulldown", 50)));
  const from = await workout.firstFrom(TODAY);
  const list = newExercises("Back", from);
  expect(list).toHaveLength(3);
  const all = shares as Record<string, { move: string }>;
  const order = list.map(({ key }) => [all[key]!.move === "pulldown" ? 0 : 1, -byId(key)!.rank]);
  expect(order).toEqual([...order].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!));
});

const Page = () => <Text>The page of the exercise</Text>;

async function sheet(muscle: string, ...all: WorkoutRecord[]) {
  const { workout, history } = servicesOf(...all);
  drawScreen(Progress, { Exercise: Page }, { history, workout });
  await moment();
  fireEvent.press(screen.getByRole("tab", { name: "Strength" }));
  await moment();
  fireEvent.press(screen.getByRole("button", { name: new RegExp(`^${muscle}`) }));
  await moment();
  return workout;
}

it("shows them under the exercises of a muscle, and a tap opens the page", async () => {
  const workout = await sheet("Chest", BENCH);
  const list = newExercises("Chest", await workout.firstFrom(TODAY));
  expect(screen.getByRole("header", { name: "New exercises" })).toBeTruthy();
  for (const { key, name, kg } of list) {
    const each = key.startsWith("dumbbell") ? " each" : "";
    expect(screen.getByRole("button", { name: `${name}, ${kg} kg${each} × 8` })).toBeTruthy();
  }
  expect(list.some(({ key }) => key.startsWith("dumbbell"))).toBe(true);
  expect(list.map(({ key }) => key)).not.toContain("barbell-bench-press");
  fireEvent.press(screen.getByRole("button", { name: new RegExp(`^${list[0]!.name},`) }));
  await moment();
  expect(screen.getByText("The page of the exercise")).toBeTruthy();
});

it("has no head when there is nothing to show", async () => {
  // A pain on the only day leaves nothing to guess from
  await sheet("Chest", { ...BENCH, pain: true });
  expect(screen.getByLabelText(/^Barbell Bench Press, /)).toBeTruthy();
  expect(screen.queryByText("New exercises")).toBeNull();
});

it("says each for the lunges too, as the workout does", async () => {
  await sheet("Quads", at(3, done("barbell-reverse-lunge", 60)));
  const lunges = screen.getAllByRole("button", { name: /^Dumbbell.*Lunge, / });
  for (const { props } of lunges)
    expect(props.accessibilityLabel).toMatch(/\u00a0kg\u00a0each\u00a0×\u00a08$/);
});

it("has an arrow on each row, and a set that stays on one line", async () => {
  await sheet("Chest", BENCH);
  const rows = screen.getAllByRole("button", { name: /\skg(\seach)?\s×\s8$/ });
  expect(rows.length).toBeGreaterThan(0);
  for (const one of rows) {
    expect(one.props.accessibilityLabel).toMatch(/\u00a0×\u00a08$/);
    expect(within(one).UNSAFE_getByType(Icon).props.name).toBe("chevron-right");
  }
});
