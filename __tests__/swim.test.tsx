import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { fireEvent, screen } from "@testing-library/react-native";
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
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { Button } from "../src/ui/Button";
import { drawScreen, moment } from "./helpers/drawScreen";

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

let workout: WorkoutServices;
let body: BodyServices;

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
  drawScreen(
    Tabs,
    { Swim, Workout, ChooseExercise },
    {
      routines: liveRoutines(store),
      plan: mockPlan({}, store),
      swims: mockSwims({ on: true, level: 400 }, store, body, workout),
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
const tickOf = (name: string) => screen.getByRole("checkbox", { name: `${name} done` });
const tick = async (name: string) => {
  fireEvent.press(tickOf(name));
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
  for (const name of ["Easy freestyle", "Steady freestyle", "Butterfly"]) {
    expect(tickOf(name)).toBeOnTheScreen();
  }
  expect(has("4 × 50 m")).toBe(true);
  expect(has("400 m")).toBe(true);
  expect(has("4 planned")).toBe(true);
  expect(has("4 of 4")).toBe(false);
  // There is no way to finish a swim yet
  expect(button(/Finish/)).toBe(false);
});

test("a part is ticked, lowered and unticked", async () => {
  await draw();
  await press("Start Evening");
  await tick("Steady freestyle");
  expect(done()[1]!.repeats).toBe(4);
  expect(has("4 of 4")).toBe(true);
  await press("Less repeats", 1);
  expect(done()[1]!.repeats).toBe(3);
  expect(has("3 of 4")).toBe(true);
  await tick("Steady freestyle");
  expect(done()).toEqual({});
  expect(has("3 of 4")).toBe(false);
});

test("an injury marked in the middle changes the open parts, and the ticked one stays", async () => {
  await draw();
  await press("Start Evening");
  await tick("Easy freestyle");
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
  await press("Not today");
  expect(workout.running()!.pool!.accepted).toEqual({});
  await press("Do as planned");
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
  expect(has("Evening is running")).toBe(true);
  expect(has(/, 3 parts planned$/)).toBe(true);
  expect(has("3 planned")).toBe(true);
  expect(has(/sets/)).toBe(false);
  await press("Back to Evening", 1);
  await tick("Easy freestyle");
  await press("Back");
  expect(has("1 of 3 parts")).toBe(true);
});

test("a lift asked for while a swim runs names the swim", async () => {
  await draw(HARD, lift);
  await press("Start Evening");
  await tick("Easy freestyle");
  await press("Back");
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
  await tick("Easy freestyle");
  await press("Discard swim");
  expect(has("You ticked 1 part. It won’t be saved.")).toBe(true);
  await press("Keep going");
  expect(workout.running()).not.toBeNull();
  await press("Discard swim");
  await press("Discard swim");
  expect(workout.running()).toBeNull();
  expect(button("Start Evening")).toBe(true);
});

test("a swim with nothing left says why and starts nothing", async () => {
  await draw(swimOf([part("fly")]));
  await press("More for Evening");
  await press("Easy parts only");
  expect(has("Left out today")).toBe(true);
  expect(has("Only the easy parts today.")).toBe(true);
  expect(workout.running()).toBeNull();
});

test("Easy parts only starts the easy version", async () => {
  await draw();
  await press("More for Evening");
  await press("Easy parts only");
  expect(tickOf("Easy freestyle")).toBeOnTheScreen();
  expect(screen.queryByRole("checkbox", { name: "Butterfly done" })).toBeNull();
});
