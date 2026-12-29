import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import { byId } from "../src/catalog/types";
import { momentOf } from "../src/core/body";
import { PARTS } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import { type PoolRoutine, type Routine, routineExercise } from "../src/core/routineTypes";
import type { LiftingStackParamList } from "../src/navigation";
import { ChooseExercise } from "../src/screens/ChooseExercise";
import { Swim } from "../src/screens/Swim";
import { Train } from "../src/screens/Train";
import { Workout } from "../src/screens/Workout";
import { WorkoutBar } from "../src/screens/WorkoutBar";
import type { BodyServices } from "../src/services/bodyTypes";
import type { SwimServices } from "../src/services/swimsTypes";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { Button } from "../src/ui/Button";
import { drawScreen, moment } from "./helpers/drawScreen";
import { openPlus } from "./helpers/plus";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const part = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});
const swimOf = (parts: PoolPart[], more: Partial<PoolRoutine> = {}): PoolRoutine => ({
  ...{ id: "s1", name: "Evening", folder: null, sport: "swim", place: "team", parts },
  ...more,
});
const HARD = swimOf([
  part("easy", { repeats: 2, meters: 50 }),
  part("steady", { repeats: 4, meters: 50 }),
  part("fly", { repeats: 4, meters: 25 }),
]);
const lift: Routine = {
  ...{ id: "l1", name: "Upper", folder: null, sport: "lift" },
  exercises: [routineExercise(byId("barbell-bench-press")!)],
};
const now = () => ({ day: momentOf(new Date()).day, at: new Date().toISOString() });

/** Only this moves the clock, so a busy computer can't make two quick taps slow. */
let clock = 0;
beforeEach(() => {
  clock = Date.now();
  jest.spyOn(Date, "now").mockImplementation(() => clock);
});
afterEach(() => jest.restoreAllMocks());
/** Long enough that the next tap isn't the second of two quick ones. */
const later = () => {
  clock += 500;
};

let workout: WorkoutServices;
let body: BodyServices;
let swims: SwimServices;

function Tabs() {
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  return (
    <>
      <Train />
      <WorkoutBar onHeight={() => {}} />
      <Button
        kind="quiet"
        label="Open the workout link"
        onPress={() => navigation.navigate("Workout")}
      />
    </>
  );
}

async function draw(...routines: Routine[]) {
  const store = mockStore();
  for (const routine of routines.length ? routines : [HARD]) {
    await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  }
  body = mockBody();
  workout = mockWorkout(store, body);
  swims = mockSwims({ on: true, level: 400 }, store, body, workout);
  drawScreen(
    Tabs,
    { Swim, Workout, ChooseExercise },
    {
      routines: liveRoutines(store),
      plan: mockPlan({}, store),
      swims,
      body,
      workout,
    },
  );
  await moment();
}

const press = async (name: string | RegExp, at = 0) => {
  fireEvent.press(screen.getAllByRole("button", { name })[at]!);
  await moment();
};
const has = (text: string | RegExp) => screen.queryAllByText(text).length > 0;
const button = (name: string | RegExp) => screen.queryAllByRole("button", { name }).length > 0;
const done = () => workout.running()?.pool?.done ?? {};
/** The first two parts of Evening are both freestyle, so `at` says which one. */
const tickOf = (name: string, at = 0) =>
  screen.getAllByRole("checkbox", { name: new RegExp(`${name}.* done$`) })[at]!;
const tick = async (name: string, at = 0) => {
  fireEvent.press(tickOf(name, at));
  await moment();
};
/** Leaves the swim, changes the body as another screen does, and comes back. */
async function away(change: () => Promise<unknown>) {
  await press("Back");
  await change();
  await press("Back to Evening");
}
const injure = (area: "shoulder" | "knee") =>
  body.addInjury({ area, side: "left", cleared: null, from: now() });

test("a swim starts from Train with the parts and meters of its row", async () => {
  await draw();
  expect(button(/^Evening, 400 m/)).toBe(true);
  await press("Start Evening");
  for (const name of ["Freestyle", "Butterfly"]) {
    expect(tickOf(name)).toBeOnTheScreen();
  }
  expect(has("4 × 50 m, 70%")).toBe(true);
  expect(has("0 of 400 m")).toBe(true);
  expect(has("0 of 4")).toBe(true);
  expect(has("4 of 4")).toBe(false);
});

test("a part is ticked, lowered and unticked", async () => {
  await draw();
  await press("Start Evening");
  await tick("Freestyle", 1);
  expect(done()[1]!.repeats).toBe(4);
  expect(has("4 of 4")).toBe(true);
  await press("Less done", 1);
  expect(done()[1]!.repeats).toBe(3);
  expect(has("3 of 4")).toBe(true);
  // The tick does all, and a second one takes all out
  await tick("Freestyle", 1);
  expect(done()[1]!.repeats).toBe(4);
  await tick("Freestyle", 1);
  expect(done()).toEqual({});
  expect(has("3 of 4")).toBe(false);
});

test("an injury marked in the middle changes the open parts, and the ticked one stays", async () => {
  await draw();
  await press("Start Evening");
  await tick("Freestyle");
  await away(() => injure("shoulder"));
  expect(screen.queryByRole("checkbox", { name: "Butterfly done" })).toBeNull();
  expect(has(/shoulder/i)).toBe(true);
  expect(done()[0]!.repeats).toBe(2);
  expect(has("2 of 2")).toBe(true);
  // Healed, it is back
  await away(() => body.healed("shoulder", "left", now()));
  expect(tickOf("Butterfly")).toBeOnTheScreen();
  expect(done()[0]!.repeats).toBe(2);
});

test("what was swum before the injury says that it is not for today", async () => {
  await draw();
  await press("Start Evening");
  await tick("Butterfly");
  await tick("Butterfly");
  expect(has("Not for today. Tick only what you swam.")).toBe(false);
  await away(() => injure("shoulder"));
  expect(has("0 of 4")).toBe(true);
  expect(has("Not for today. Tick only what you swam.")).toBe(true);
});

test("Do as planned asks for an injury, and Undo takes the yes back", async () => {
  await draw(swimOf([part("egg")]));
  await press("Start Evening");
  await away(() => injure("knee"));
  await press("Do as planned");
  expect(has("This loads your left knee. Do it anyway?")).toBe(true);
  later();
  await press("Not today");
  expect(workout.running()!.pool!.accepted).toEqual({});
  await press("Do as planned");
  later();
  await press("Do it anyway");
  expect(workout.running()!.pool!.accepted[0]).toHaveLength(1);
  await press("Undo");
  expect(workout.running()!.pool!.accepted).toEqual({});
  expect(button("Do as planned")).toBe(true);
});

test("Not possible here changes the part, says why, and can be taken back", async () => {
  await draw(swimOf([part("egg")], { place: "alone" }));
  await press("Start Evening");
  await press("Not possible here");
  expect(workout.running()!.pool!.noCornerFrom).toBe(0);
  expect(has("You stay in the lane today.")).toBe(true);
  // Where the tap was, so a second one puts it back as it was
  await press("Undo");
  expect(workout.running()!.pool!.noCornerFrom).toBeNull();
  expect(button("Not possible here")).toBe(true);
  // Later the way back is Do as planned
  await press("Not possible here");
  await away(async () => {});
  await press("Do as planned");
  expect(workout.running()!.pool!.asPlanned).toEqual([0]);
});

test("a running swim is shown as a swim on Train and in the bar, never as a lift", async () => {
  await draw();
  await press("Start Evening");
  await press("Back");
  // Only the bar says it, and leads back
  expect(has("Evening is running")).toBe(false);
  expect(screen.getAllByRole("button", { name: "Back to Evening" })).toHaveLength(1);
  expect(has("3 planned")).toBe(true);
  expect(has(/sets/)).toBe(false);
  await press("Back to Evening");
  await tick("Freestyle");
  await press("Back");
  expect(has("1 of 3 parts")).toBe(true);
});

test("a lift asked for while a swim runs names the swim", async () => {
  await draw(HARD, lift);
  await press("Start Evening");
  await tick("Freestyle");
  await press("Back");
  await openPlus();
  await press("Start an empty workout");
  fireEvent.changeText(screen.getByLabelText("Search exercises"), "Barbell Bench Press");
  await moment();
  await press(/^Barbell Bench Press/);
  expect(has("Evening is still running")).toBe(true);
  expect(has("You ticked 1 of 3 parts. If you discard Evening, it won’t be saved.")).toBe(true);
  await press("Back to Evening");
  expect(tickOf("Butterfly")).toBeOnTheScreen();
});

test("the workout link opens the swim", async () => {
  await draw();
  await press("Start Evening");
  await press("Back");
  await press("Open the workout link");
  expect(tickOf("Butterfly")).toBeOnTheScreen();
});

test("discarding asks first", async () => {
  await draw();
  await press("Start Evening");
  await tick("Freestyle");
  expect(button("Discard swim")).toBe(false);
  await press("Workout menu");
  await press("Discard workout");
  expect(has("You ticked 1 part. It won’t be saved.")).toBe(true);
  later();
  await press("Keep going");
  expect(workout.running()).not.toBeNull();
  await press("Workout menu");
  await press("Discard workout");
  later();
  await press("Discard workout");
  expect(workout.running()).toBeNull();
  expect(button("Start Evening")).toBe(true);
});

test("a swim with nothing left says why and starts nothing", async () => {
  await draw(swimOf([part("fly")]));
  await press("More for Evening");
  await press("Light parts only");
  expect(has("Left out today")).toBe(true);
  expect(has("Only the light parts today.")).toBe(true);
  expect(workout.running()).toBeNull();
});

test("Light parts only starts the easy version", async () => {
  await draw();
  await press("More for Evening");
  await press("Light parts only");
  expect(tickOf("Freestyle")).toBeOnTheScreen();
  expect(screen.queryByRole("checkbox", { name: "Butterfly done" })).toBeNull();
});

test("the second of two quick taps answers no question", async () => {
  await draw(swimOf([part("egg")]));
  await press("Start Evening");
  await away(() => injure("knee"));
  await press("Do as planned");
  await press("Do it anyway");
  expect(workout.running()!.pool!.accepted).toEqual({});
});

test("a yes can be taken back after leaving the swim", async () => {
  await draw(swimOf([part("egg")]));
  await press("Start Evening");
  await away(() => injure("knee"));
  await press("Do as planned");
  later();
  await press("Do it anyway");
  await away(async () => {});
  await press("Do the lighter one");
  expect(workout.running()!.pool!.accepted).toEqual({});
  expect(button("Do as planned")).toBe(true);
});

test("a part that is closed now doesn't count as planned", async () => {
  await draw();
  await press("Start Evening");
  await tick("Butterfly");
  await tick("Butterfly");
  await away(() => injure("shoulder"));
  const cards = (await swims.running(now().day))!;
  const open = cards.filter((card) => !card.closed);
  const meters = open.reduce((sum, card) => sum + card.of * (card.now?.meters ?? 0), 0);
  expect(has(new RegExp(`of ${meters} m$`))).toBe(true);
  await press("Back");
  expect(has(`${open.filter((card) => card.of > 0).length} parts planned`)).toBe(false);
  expect(has(`${open.filter((card) => card.of > 0).length} planned`)).toBe(true);
});

test("the swim is read again when the app comes back to the front", async () => {
  const listeners: ((state: AppStateStatus) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    listeners.push(listener);
    return { remove: () => {} };
  });
  await draw();
  await press("Start Evening");
  await injure("shoulder");
  await act(async () => listeners.forEach((listener) => listener("active")));
  await moment();
  expect(screen.queryByRole("checkbox", { name: "Butterfly done" })).toBeNull();
});

test("the swim is read again when the day changes", async () => {
  jest.restoreAllMocks();
  jest.useFakeTimers({ now: new Date(2026, 11, 27, 23, 59, 55), advanceTimers: true });
  await draw();
  await press("Start Evening");
  const read = jest.spyOn(swims, "running");
  await act(() => jest.advanceTimersByTimeAsync(30_000));
  expect(read).toHaveBeenLastCalledWith("2026-12-28");
  jest.useRealTimers();
});
