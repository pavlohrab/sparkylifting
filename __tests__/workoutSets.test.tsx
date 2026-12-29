import { act, fireEvent, screen } from "@testing-library/react-native";
import { ScrollView, Text } from "react-native";
import { byId, CATALOG } from "../src/catalog/types";
import { type Injury, momentOf } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { Train } from "../src/screens/Train";
import { WhySheet } from "../src/screens/WhySheet";
import { Workout } from "../src/screens/Workout";
import { WorkoutBar } from "../src/screens/WorkoutBar";
import * as card from "../src/screens/WorkoutExercise";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import { mockSettings } from "../src/services/mockSettings";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { Effort } from "../src/services/settingsTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

const BENCH = "barbell-bench-press";
const INCLINE = "barbell-incline-bench-press";
const PRESS = "barbell-overhead-press";

const lift = (id: string) => routineExercise(byId(id)!);
const routineOf = (...exercises: ReturnType<typeof lift>[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});

const daysAgo = (days: number) => momentOf(new Date(Date.now() - days * 86_400_000)).day;

/** `id` at 40 kg for 10, 9 and 9. */
function done(id: string, days: number): WorkoutRecord {
  const date = daysAgo(days);
  const asked = [10, 9, 9].map((reps) => ({ kg: 40, reps, seconds: null }));
  const sets = asked.map((set) => ({
    ...set,
    ...{ warmup: false, setType: null, meters: null, restSeconds: null },
    ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
  }));
  return {
    ...{ id: `${id} ${date}`, date, name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    ...{ feel: "ok", pain: false },
    exercises: [
      {
        ...{ entryId: `${id} ${date}`, key: id, name: id, supersetGroup: null, pain: null },
        ...{ state: null, program: false, planned: 3, asked, full: asked, sets },
      },
    ],
  };
}

const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
  ...{ from: { day: daysAgo(1), at: `${daysAgo(1)}T10:00:00.000Z` }, to: null },
};

let workout: WorkoutServices;
let store: ReturnType<typeof mockStore>;

async function draw(
  routine: Routine,
  body: { injuries?: Injury[] } = {},
  workouts: WorkoutRecord[] = [],
  effort: Effort = "words",
) {
  store = mockStore();
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  const services = mockBody(body, { workouts });
  for (const value of workouts) await store.write([{ kind: "workout", id: value.id, value }]);
  workout = mockWorkout(store, services);
  // The bar above the tabs is the way back to a running workout
  const Tab = () => (
    <>
      <Train />
      <WorkoutBar onHeight={() => {}} />
    </>
  );
  drawScreen(
    Tab,
    { Workout, Exercise: () => <Text>How to is open</Text> },
    {
      ...{ routines: liveRoutines(store), plan: mockPlan({}, store), body: services, workout },
      settings: mockSettings({ training: { effort } }),
    },
  );
  await moment();
}

const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const start = () => press("Start Upper");
const tickBox = (name: string) => screen.getByRole("checkbox", { name });
const sets = () => workout.running()!.session.exercises[0]!.sets;

test("Start on Train opens the workout", async () => {
  await draw(routineOf(lift(BENCH)), {}, [done(BENCH, 3)]);
  await start();
  expect(workout.running()?.session.name).toBe("Upper");
  expect(screen.getByText("0 of 3")).toBeOnTheScreen();
  expect(tickBox("Barbell Bench Press, set 1 done")).not.toBeChecked();
});

test("a tick turns the row green, and a second tap undoes it", async () => {
  await draw(routineOf(lift(BENCH)), {}, [done(BENCH, 3)]);
  await start();
  const row = () => screen.getByTestId(`set ${sets()[0]!.id}`);
  const before = row();
  expect(before).not.toHaveStyle({ backgroundColor: "#dcf0cf" });

  fireEvent.press(tickBox("Barbell Bench Press, set 1 done"));
  expect(sets()[0]!.completedAt).not.toBeNull();
  expect(row()).toHaveStyle({ backgroundColor: "#dcf0cf" });
  expect(tickBox("Barbell Bench Press, set 1 done")).toBeChecked();
  expect(screen.getByText("1 of 3")).toBeOnTheScreen();

  fireEvent.press(tickBox("Barbell Bench Press, set 1 done"));
  expect(sets()[0]!.completedAt).toBeNull();
  expect(row()).not.toHaveStyle({ backgroundColor: "#dcf0cf" });
});

test("a plank shows seconds in place of reps", async () => {
  await draw(routineOf(lift("plank")));
  await start();
  expect(screen.getByText("Sec")).toBeOnTheScreen();
  expect(screen.queryByText("Reps")).toBeNull();
  expect(screen.queryByText("kg")).toBeNull();
  expect(screen.getAllByLabelText(/^30 seconds$/)).toHaveLength(3);
});

test("a set without a known weight has an empty weight field, and it can be ticked", async () => {
  await draw(routineOf(lift(BENCH)));
  await start();
  expect(screen.getAllByLabelText("Weight not set")).toHaveLength(3);
  // It shows where to type, before any tick
  expect(screen.getAllByLabelText("Weight not set")[0]).toHaveTextContent("kg");
  expect(screen.queryByText("0")).toBeNull();
  fireEvent.press(tickBox("Barbell Bench Press, set 1 done"));
  expect(sets()[0]!.completedAt).not.toBeNull();
});

test("Add set adds an open set", async () => {
  await draw(routineOf(lift(BENCH)), {}, [done(BENCH, 3)]);
  await start();
  await press("Add set to Barbell Bench Press");
  expect(sets()).toHaveLength(4);
  expect(tickBox("Barbell Bench Press, set 4 done")).not.toBeChecked();
});

test("a running workout is on Train, and one tap goes back", async () => {
  await draw(routineOf(lift(BENCH)));
  await start();
  await press("Back");
  // Only the bar says it, and leads back
  expect(screen.queryByText("Upper is running")).toBeNull();
  expect(screen.getByText("0 of 3 sets")).toBeOnTheScreen();
  expect(screen.getAllByRole("button", { name: "Back to Upper" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Start Upper" })).toBeNull();
  await press("Back to Upper");
  expect(tickBox("Barbell Bench Press, set 1 done")).toBeOnTheScreen();
  expect(workout.running()).not.toBeNull();
});

test("a lighter exercise shows its reason above the sets, and a tap says why", async () => {
  await draw(routineOf(lift(BENCH)), { injuries: [shoulder] }, [done(BENCH, 3)]);
  await start();
  const why = workout.running()!.day.targets[BENCH]!.why;
  expect(why).toMatch(/left shoulder/);
  await press("Lighter today");
  expect(screen.getByRole("header", { name: "Why this target" })).toBeOnTheScreen();
  expect(screen.queryByText(/left shoulder/i)).toBeNull();
  expect(screen.queryByText("How to is open")).toBeNull();
});

test("unknown muscles during an injury show their reason above the sets", async () => {
  const own = { ...lift(BENCH), catalogId: null, ownId: "own-1", name: "Cable thing" };
  await draw(routineOf({ ...own, muscles: null }), { injuries: [shoulder] });
  await start();
  expect(screen.getByRole("button", { name: /^We don’t know which muscles/ })).toBeOnTheScreen();
});

test("two lighter exercises each say only that", async () => {
  const past = [done(BENCH, 3), done(INCLINE, 3)];
  await draw(routineOf(lift(BENCH), lift(INCLINE)), { injuries: [shoulder] }, past);
  await start();
  const { changes, items } = workout.running()!.day;
  expect(changes).toHaveLength(2);
  expect(items[0]!.because).toBe(items[1]!.because);
  expect(screen.queryByText(new RegExp(items[0]!.because!))).toBeNull();
  expect(screen.getAllByText("Lighter today")).toHaveLength(2);
  // Each says it itself, so no list repeats it
  expect(screen.queryByRole("button", { name: "Changed for today" })).toBeNull();
});

test("what is left out of a workout stands under Changed for today", async () => {
  await draw(routineOf(lift(BENCH), lift(PRESS)), { injuries: [shoulder] });
  await start();
  await press("Changed for today");
  expect(screen.getByText("Barbell Overhead Press")).toBeOnTheScreen();
});

test("a lift that is lighter after a long break has Do as planned, which asks nothing", async () => {
  await draw(routineOf(lift(BENCH)), {}, [done(BENCH, 90)]);
  await start();
  const lighter = sets()[0]!.kg;
  expect(lighter).toBeLessThan(40);
  await press("Do Barbell Bench Press as planned");
  expect(sets().map(({ kg }) => kg)).toEqual([40, 40, 40]);
  expect(workout.running()!.asPlanned).toEqual([BENCH]);
  expect(screen.queryByRole("button", { name: "Do Barbell Bench Press as planned" })).toBeNull();
});

test("Do as planned in a workout with fewer sets adds no set that counts as missed", async () => {
  await draw(routineOf(lift(BENCH)), {}, [done(BENCH, 90)]);
  const at = `${daysAgo(2)}T10:00:00.000Z`;
  await store.write([
    { kind: "setting", id: "review", value: { lighter: { routineId: "r1", at } } },
  ]);
  await start();
  expect(sets()).toHaveLength(2);
  await press("Do Barbell Bench Press as planned");
  expect(sets().map(({ kg }) => kg)).toEqual([40, 40]);
  const target = workout.running()!.day.targets[BENCH]!;
  expect(target.sets).toHaveLength(2);
  expect(target.left).toBe(1);
});

test("an exercise that is lighter for the body has no Do as planned", async () => {
  await draw(routineOf(lift(BENCH)), { injuries: [shoulder] }, [done(BENCH, 3)]);
  await start();
  expect(screen.queryByRole("button", { name: /as planned/ })).toBeNull();
});

test("left-out shows what is left out and why", async () => {
  await draw(routineOf(lift(PRESS)), { injuries: [shoulder] });
  await start();
  expect(workout.running()).toBeNull();
  expect(screen.getByRole("header", { name: "Left out today" })).toBeOnTheScreen();
  expect(screen.getByText("Barbell Overhead Press")).toBeOnTheScreen();
  expect(screen.getByText(/left shoulder/)).toBeOnTheScreen();
});

test("the screen follows a change from somewhere else", async () => {
  await draw(routineOf(lift(BENCH)));
  await start();
  await act(() => workout.discard());
  expect(screen.queryByRole("checkbox")).toBeNull();
});

test("Back takes touches on 48", async () => {
  await draw(routineOf(lift(BENCH)));
  await start();
  const { hitSlop, style } = screen.getByRole("button", { name: "Back" }).props;
  const { height, width } = Object.assign({}, ...[style].flat(9));
  expect(height + hitSlop.top + hitSlop.bottom).toBeGreaterThanOrEqual(48);
  expect(width + hitSlop.left + hitSlop.right).toBeGreaterThanOrEqual(48);
});

test("Do as planned is under the sets, so they don't move with the last tick", async () => {
  await draw(routineOf(lift(BENCH)), {}, [done(BENCH, 90)]);
  await start();
  const drawn = JSON.stringify(screen.toJSON());
  expect(drawn.indexOf("Do Barbell Bench Press as planned")).toBeGreaterThan(
    drawn.indexOf("Barbell Bench Press, set 3 done"),
  );
});

test("a new second doesn't redraw the exercises", async () => {
  await draw(routineOf(lift(BENCH), lift(INCLINE)));
  await start();
  const drawn = jest.spyOn(card, "WorkoutExercise");
  await act(() => new Promise((next) => setTimeout(next, 2100)));
  expect(drawn).not.toHaveBeenCalled();
  drawn.mockRestore();
});

test("Train is at the top after a start, where the way back is", async () => {
  const { prototype } = ScrollView as unknown as { prototype: { scrollTo(to: object): void } };
  const scrolled = jest.spyOn(prototype, "scrollTo");
  await draw(routineOf(lift(BENCH)));
  await start();
  expect(scrolled).toHaveBeenCalledWith({ y: 0, animated: false });
  scrolled.mockRestore();
});

test("How it works talks of seconds for a weight that is held", () => {
  const held = CATALOG.find(
    ({ metrics }) => !metrics.includes("reps") && metrics.includes("weight"),
  )!;
  const exercise = routineExercise(held);
  const Sheets = () => <WhySheet why={{ exercise, reason: "Why." }} onClose={() => {}} />;
  drawScreen(Sheets);
  expect(screen.getByText(/seconds\. Then the weight goes up/)).toBeOnTheScreen();
  expect(screen.queryByText(/reps/)).toBeNull();
});

test("the reps you had left are noted on the set, and a second tap takes them back", async () => {
  await draw(routineOf(lift(BENCH)), {}, [done(BENCH, 3)]);
  await start();
  fireEvent.press(screen.getAllByRole("button", { name: /^\d+ reps$/ })[0]!);
  await moment();
  await press("2 reps left");
  expect(sets()[0]!.rir).toBe(2);
  await press("2 reps left");
  expect(sets()[0]!.rir).toBeNull();
});

test("with effort after a set off, the number keys ask nothing", async () => {
  await draw(routineOf(lift(BENCH)), {}, [done(BENCH, 3)], "off");
  await start();
  fireEvent.press(screen.getAllByRole("button", { name: /^\d+ reps$/ })[0]!);
  await moment();
  expect(screen.getByRole("button", { name: "Hide" })).toBeOnTheScreen();
  expect(screen.queryByText("Reps you had left")).toBeNull();
});

test("a number that was typed is noted on the set, also when it is the same", async () => {
  await draw(routineOf(lift(BENCH)), {}, [done(BENCH, 3)]);
  await start();
  fireEvent.press(screen.getAllByRole("button", { name: /^\d+ reps$/ })[0]!);
  await moment();
  for (const key of ["1", "0"]) {
    fireEvent.press(screen.getAllByRole("button", { name: key }).at(-1)!);
    await moment();
  }
  expect(sets()[0]!.typed).toBe(true);
});
