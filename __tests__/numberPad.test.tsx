import { act, fireEvent, screen } from "@testing-library/react-native";
import { BackHandler } from "react-native";
import { byId } from "../src/catalog/types";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { Workout } from "../src/screens/Workout";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

const BENCH = "barbell-bench-press";
const BENCH_SET = "Barbell Bench Press, set";

const lift = (id: string) => ({
  ...routineExercise(byId(id)!),
  repsMin: 8,
  repsMax: 12,
});

let workout: WorkoutServices;
let listeners: Parameters<typeof BackHandler.addEventListener>[1][];

beforeEach(() => {
  listeners = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
    listeners.push(listener);
    return { remove: () => void listeners.splice(listeners.indexOf(listener), 1) };
  });
});
afterEach(() => jest.restoreAllMocks());

async function draw(exercise: ReturnType<typeof lift>) {
  const routine: Routine = {
    ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises: [exercise] },
  };
  const store = mockStore();
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  workout = mockWorkout(store, mockBody());
  await workout.start(routine, "2026-03-02", []);
  drawScreen(Workout, {}, { workout });
  await moment();
}

const sets = () => workout.running()!.session.exercises[0]!.sets;
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
/** The field of a set, such as `cell(1, "kg")`. */
const cell = (set: number, kind: "kg" | "reps" | "seconds") =>
  screen.getByRole("button", {
    name: new RegExp(
      `set ${set}, (${kind === "kg" ? "Weight not set|[\\d.]+ kg" : `([\\d]+|no) ${kind}`})$`,
    ),
  });
const open = async (set: number, kind: "kg" | "reps" | "seconds") => {
  fireEvent.press(cell(set, kind));
  await moment();
};
/** By label, because a field that reads "9" has the same text as the key. */
const type = async (keys: string) => {
  for (const key of keys) {
    fireEvent.press(screen.getByLabelText(key === "." ? "Decimal point" : key));
    await moment();
  }
};
const tickSet = async (set: number) => {
  fireEvent.press(screen.getByRole("checkbox", { name: `${BENCH_SET} ${set} done` }));
  await moment();
};
/** Types a weight and the reps of set 1, and ticks it with the pad. */
const doFirstSet = async (kg: string, reps: string) => {
  await open(1, "kg");
  await type(kg);
  await press("Next");
  await type(reps);
  await press("Set done");
};

test("a weight of set 1 fills the later open sets and leaves done sets alone", async () => {
  await draw(lift(BENCH));
  await tickSet(2);
  await open(1, "kg");
  await type("42.5");
  expect(sets().map(({ kg }) => kg)).toEqual([42.5, 0, 42.5]);
  expect(cell(1, "kg")).toHaveTextContent("42.5");
  // The grey word of a done set without a weight
  expect(cell(2, "kg")).toHaveTextContent("kg");
});

test("Next goes from weight to reps, and Set done ticks the set", async () => {
  await draw(lift(BENCH));
  await open(1, "kg");
  expect(screen.getByText("Weight, set 1")).toBeOnTheScreen();
  await type("40");
  await press("Next");
  expect(screen.getByText("Reps, set 1")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Decimal point" })).toBeDisabled();
  await type("10");
  await press("Set done");
  expect(sets()[0]).toMatchObject({ kg: 40, reps: 10 });
  expect(sets()[0]!.completedAt).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Set done" })).toBeNull();
});

test("a plank has one field with seconds", async () => {
  await draw(routineExercise(byId("plank")!) as ReturnType<typeof lift>);
  expect(screen.queryByRole("button", { name: /kg$|Weight not set$/ })).toBeNull();
  await open(1, "seconds");
  expect(screen.getByText("Seconds, set 1")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  await type("45");
  await press("Set done");
  expect(sets()[0]).toMatchObject({ seconds: 45 });
  expect(sets()[0]!.completedAt).not.toBeNull();
});

test("a field that is opened and left stays empty, and an erased one is empty, not 0", async () => {
  await draw(lift(BENCH));
  await open(1, "kg");
  expect(cell(1, "kg")).toHaveTextContent("");
  await press("Hide");
  expect(sets()[0]!.kg).toBe(0);
  await open(1, "reps");
  await press("Delete");
  await press("Delete");
  expect(sets()[0]!.reps).toBeNull();
  expect(cell(1, "reps")).toHaveTextContent("");
});

test("a weight stays from 0 to 1000 with two decimals, and reps up to 1000", async () => {
  await draw(lift(BENCH));
  await open(1, "kg");
  await type("10001");
  expect(sets()[0]!.kg).toBe(1000);
  await press("More");
  expect(sets()[0]!.kg).toBe(1000);
  await press("Hide");
  await open(1, "kg");
  await type(".255.");
  expect(sets()[0]!.kg).toBe(0.25);
  await press("Next");
  await type("99999");
  expect(sets()[0]!.reps).toBe(999);
});

test("More and Less step the weight by the step of the exercise", async () => {
  await draw({ ...lift(BENCH), stepKg: 2.5 });
  await open(1, "kg");
  await type("40");
  await press("More");
  expect(sets()[0]!.kg).toBe(42.5);
  await press("Less");
  await press("Less");
  expect(sets().map(({ kg }) => kg)).toEqual([37.5, 37.5, 37.5]);
});

test("the Back button of the phone closes the pad first", async () => {
  await draw(lift(BENCH));
  await open(1, "kg");
  await act(async () => {
    expect(listeners.at(-1)!({ type: "hardwareBackPress", timeStamp: 0 })).toBe(true);
  });
  expect(screen.queryByText("Weight, set 1")).toBeNull();
});

test("too few reps offer a lighter weight for the sets that are left, with one tap", async () => {
  await draw({ ...lift(BENCH), stepKg: 2.5 });
  await doFirstSet("40", "6");
  expect(screen.getByText("Use 35 kg for the sets that are left?")).toBeOnTheScreen();
  expect(sets().map(({ kg }) => kg)).toEqual([40, 40, 40]);
  await press("Use 35 kg");
  expect(sets().map(({ kg }) => kg)).toEqual([40, 35, 35]);
  expect(screen.queryByText(/sets that are left/)).toBeNull();
});

test("Keep the weight puts the offer away", async () => {
  await draw({ ...lift(BENCH), stepKg: 2.5 });
  await doFirstSet("40", "6");
  await press("Keep the weight");
  expect(screen.queryByText(/sets that are left/)).toBeNull();
  expect(sets().map(({ kg }) => kg)).toEqual([40, 40, 40]);
});

test("an assisted machine says kg of help, and offers more of it", async () => {
  await draw({ ...lift("assisted-pull-up"), stepKg: 5 });
  await open(1, "kg");
  expect(screen.getByText("kg of help, set 1")).toBeOnTheScreen();
  await type("30");
  await press("Next");
  await type("6");
  await press("Set done");
  expect(screen.getByText("Use 35 kg of help for the sets that are left?")).toBeOnTheScreen();
  await press("Use 35 kg");
  expect(sets().map(({ kg }) => kg)).toEqual([30, 35, 35]);
});

test("with an empty bar nothing lighter is offered", async () => {
  await draw({ ...lift(BENCH), stepKg: 2.5 });
  await doFirstSet("20", "6");
  expect(screen.queryByText(/sets that are left/)).toBeNull();
});

test("an erased weight leaves the later sets their weights", async () => {
  await draw(lift(BENCH));
  await open(1, "kg");
  await type("40");
  await press("Hide");
  await open(1, "kg");
  await press("Delete");
  await press("Delete");
  await press("Hide");
  expect(sets().map(({ kg }) => kg)).toEqual([0, 40, 40]);
});

test("More on a bar without a weight gives the empty bar", async () => {
  await draw({ ...lift(BENCH), stepKg: 2.5 });
  await open(1, "kg");
  await press("More");
  expect(sets()[0]!.kg).toBe(20);
});

test("Less never takes the weight away", async () => {
  await draw({ ...lift(BENCH), stepKg: 2.5 });
  await open(1, "kg");
  await type("2.5");
  await press("Less");
  expect(sets().map(({ kg }) => kg)).toEqual([2.5, 2.5, 2.5]);
});

test("Keep the weight stays when the screen is opened again", async () => {
  await draw({ ...lift(BENCH), stepKg: 2.5 });
  await doFirstSet("40", "6");
  await press("Keep the weight");
  screen.unmount();
  drawScreen(Workout, {}, { workout });
  await moment();
  expect(screen.queryByText(/sets that are left/)).toBeNull();
});

test("with the pad open the rest bar is one row, so the set stays in view", async () => {
  await draw(lift(BENCH));
  await tickSet(1);
  expect(screen.getByText(/^Rest, then/)).toBeOnTheScreen();
  await open(2, "kg");
  expect(screen.queryByText(/^Rest, then/)).toBeNull();
  expect(screen.getByRole("button", { name: "Skip rest" })).toBeOnTheScreen();
});

test("a weight typed after the tick goes to the open sets that held the same one", async () => {
  await draw(lift(BENCH));
  await open(1, "kg");
  await type("40");
  await press("Hide");
  await open(3, "kg");
  await press("Delete");
  await press("Delete");
  await type("30");
  await press("Hide");
  await tickSet(1);
  await open(1, "kg");
  await press("Delete");
  await press("Delete");
  await type("56");
  expect(sets().map(({ kg }) => kg)).toEqual([56, 56, 30]);
});

test("a ticked set without a weight passes on the one that is typed later", async () => {
  await draw(lift(BENCH));
  await tickSet(1);
  await open(1, "kg");
  await type("56");
  expect(sets().map(({ kg }) => kg)).toEqual([56, 56, 56]);
});

test("after the tick, a set that was typed by hand stays, also at the same weight", async () => {
  await draw(lift(BENCH));
  await open(1, "kg");
  await type("40");
  await press("Hide");
  // The same number, typed into the second set itself
  await open(2, "kg");
  await type("40");
  await press("Hide");
  // The third set has its weight from the second one, so it stays with it
  expect(sets().map(({ kg }) => kg)).toEqual([40, 40, 40]);
  await tickSet(1);
  await open(1, "kg");
  await type("56");
  expect(sets().map(({ kg }) => kg)).toEqual([56, 40, 40]);
});

test("a weight that comes from the set before is not typed by hand any more", async () => {
  await draw(lift(BENCH));
  await open(2, "kg");
  await type("30");
  await press("Hide");
  await open(1, "kg");
  await type("40");
  await press("Hide");
  await tickSet(1);
  await open(1, "kg");
  await type("56");
  expect(sets().map(({ kg }) => kg)).toEqual([56, 56, 56]);
});

test("after a pain, the corrected weight of a done set makes no open set heavier", async () => {
  await draw(lift(BENCH));
  await doFirstSet("40", "8");
  const { entryId } = workout.running()!.session.exercises[0]!;
  await act(async () => {
    await workout.hurts(entryId, "shoulder", "2026-03-02", () => {});
  });
  await tickSet(2);
  const [, second, third] = sets();
  expect(third!.kg).toBe(second!.kg);
  await open(2, "kg");
  await type("60");
  expect(sets()[2]!.kg).toBe(third!.kg);
});

test("the weight of two dumbbells is said for each, in the head, the field and the pad", async () => {
  await draw(lift("dumbbell-bench-press"));
  expect(screen.getByText("kg each")).toBeOnTheScreen();
  fireEvent.press(screen.getAllByRole("button", { name: /Weight not set$/ })[0]!);
  await moment();
  expect(screen.getByText("Each dumbbell, set 1")).toBeOnTheScreen();
  await type("20");
  expect(screen.getByRole("button", { name: /set 1, 20 kg each$/ })).toBeOnTheScreen();
});

test("a lunge with two dumbbells says kg each too", async () => {
  await draw(lift("dumbbell-walking-lunge"));
  expect(screen.getByText("kg each")).toBeOnTheScreen();
});
