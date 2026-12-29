import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { type Injury, type Mark, momentOf } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { ChooseExercise } from "../src/screens/ChooseExercise";
import { Ready } from "../src/screens/Ready";
import { Train } from "../src/screens/Train";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";
import { later, openPlus } from "./helpers/plus";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";

const lift = (id: string) => routineExercise(byId(id)!);
const routineOf = (...ids: string[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises: ids.map(lift) },
});
const LONG = routineOf(
  BENCH,
  "barbell-back-squat",
  "barbell-bent-over-row",
  "barbell-curl",
  "machine-standing-calf-raise",
);

const since = () => {
  const day = momentOf(new Date(Date.now() - 86_400_000)).day;
  return { day, at: `${day}T10:00:00.000Z` };
};
const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
  ...{ from: since(), to: null },
};
const chest: Mark = { id: "chest", muscle: "chest", kind: "hurt", from: since(), to: null };

let workout: WorkoutServices;
let store: LocalStore;

// As in App.tsx, Train is in the tabs, and the parameter comes to the screen above them
const Tab = createBottomTabNavigator();
const Tabs = () => (
  <Tab.Navigator screenOptions={{ headerShown: false }}>
    <Tab.Screen name="Train" component={Train} />
  </Tab.Navigator>
);

async function draw(
  routine: Routine = routineOf(BENCH),
  body: { injuries?: Injury[]; marks?: Mark[] } = {},
) {
  store = mockStore();
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  const services = mockBody(body);
  workout = mockWorkout(store, services);
  drawScreen(
    Tabs,
    {
      ChooseExercise,
      Ready,
      Workout: () => <Text>The workout is open</Text>,
      Builder: ({ route }) => <Text>Builder of {route.params.start.name}</Text>,
    },
    { routines: liveRoutines(store), plan: mockPlan({}, store), body: services, workout },
  );
  await moment();
}

const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const running = () => workout.running()?.session;
const keys = () => running()?.exercises.map((e) => e.key);
const saved = () => store.get<Routine>("routine", "r1");
/** Choose muscles and time, with one of its quick choices. */
async function muscles(area = "Whole body") {
  await openPlus();
  await press("Ready-made routines");
  await press("Choose muscles and time");
  await press(area);
}
/** The first exercise of an empty workout, from the full list. */
/** `given`: the running workout is given up for it. */
async function chooseFirst(name: string, given = false) {
  await openPlus();
  await press("Start an empty workout");
  if (given) await press("Discard Upper and start Lifting");
  fireEvent.changeText(screen.getByLabelText("Search exercises"), name);
  await moment();
  later();
  await press(new RegExp(`^${name}`));
}

test("I have less time starts a shorter workout, and the routine stays", async () => {
  await draw(LONG);
  await press("More for Upper");
  await press("I have less time");
  await press(/^15 minutes/);
  expect(screen.getByText("The workout is open")).toBeOnTheScreen();
  expect(keys()!.length).toBeLessThan(5);
  expect(keys()![0]).toBe(BENCH);
  expect(await saved()).toEqual(LONG);
});

test("Chosen muscles start the chosen workout, and the routine stays", async () => {
  await draw();
  await muscles("Lower body");
  await press("Start");
  expect(running()?.name).toBe("Lower body");
  expect(keys()!.length).toBeGreaterThan(0);
  expect(keys()).not.toContain(BENCH);
  expect(await saved()).toEqual(routineOf(BENCH));
});

test("chosen muscles can be saved as a routine", async () => {
  await draw();
  await muscles();
  await press("Save as routine");
  expect(screen.getByText("Builder of Whole body")).toBeOnTheScreen();
  expect(running()).toBeUndefined();
});

test("when a routine is left out, the ready-made ones are offered", async () => {
  await draw(routineOf(PRESS), { injuries: [shoulder] });
  await press("Start Upper");
  expect(running()).toBeUndefined();
  fireEvent.press(
    within(screen.getByTestId("sheet")).getByRole("button", { name: "Ready-made routines" }),
  );
  await moment();
  expect(screen.getByRole("header", { name: "Ready-made routines" })).toBeOnTheScreen();
});

test("a second workout asks about the running one first", async () => {
  await draw();
  await act(async () => {
    await workout.start(routineOf(BENCH), momentOf(new Date()).day, []);
  });
  const first = running()!.id;
  await muscles();
  await press("Start");
  expect(screen.getByText("Upper is still running")).toBeOnTheScreen();
  expect(running()!.id).toBe(first);
  await press("Discard Upper and start Whole body");
  expect(running()!.name).toBe("Whole body");
});

test("Start an empty workout asks for the first exercise and starts with it", async () => {
  await draw();
  await chooseFirst("Barbell Bench Press");
  expect(running()?.name).toBe("Workout");
  expect(keys()).toEqual([BENCH]);
});

const runUpper = async () => {
  await act(async () => {
    await workout.start(routineOf(BENCH), momentOf(new Date()).day, []);
  });
  return running()!.id;
};
/** At the bottom of the sheet, where a second quick tap lands. */
const lowest = () =>
  within(screen.getByTestId("foot")).getAllByRole("button").at(-1)!.props.accessibilityLabel;

test("a second tap where Start was doesn't discard the running workout", async () => {
  await draw();
  await runUpper();
  await muscles();
  await press("Start");
  expect(lowest()).toBe("Back to Upper");
});

test("a second tap on Do as planned doesn't start the overhead press", async () => {
  await draw(routineOf(BENCH), { injuries: [shoulder] });
  await chooseFirst("Barbell Overhead Press");
  await press("Do as planned");
  expect(lowest()).toBe("Not today");
});

test("the running workout stays until the question about the shoulder has a yes", async () => {
  await draw(routineOf(BENCH), { injuries: [shoulder] });
  const first = await runUpper();
  await chooseFirst("Barbell Overhead Press", true);
  expect(screen.getByText("Not today. It loads your left shoulder.")).toBeOnTheScreen();
  expect(running()!.id).toBe(first);
  await press("Do as planned");
  await press("Not today");
  expect(running()!.id).toBe(first);

  await chooseFirst("Barbell Overhead Press", true);
  await press("Do as planned");
  await press("Do it anyway");
  expect(running()!.name).toBe("Workout");
  expect(keys()).toEqual([PRESS]);
});

test("the running workout stays when no exercise is chosen for the empty one", async () => {
  await draw(routineOf(BENCH));
  const first = await runUpper();
  await openPlus();
  await press("Start an empty workout");
  await press("Discard Upper and start Lifting");
  expect(screen.getByLabelText("Search exercises")).toBeOnTheScreen();
  expect(running()!.id).toBe(first);
});

test("a second quick tap on Discard chooses no exercise in the list that opens", async () => {
  await draw(routineOf(BENCH));
  const first = await runUpper();
  await openPlus();
  await press("Start an empty workout");
  const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now());
  await press("Discard Upper and start Lifting");
  fireEvent.changeText(screen.getByLabelText("Search exercises"), "Barbell Bench Press");
  await moment();
  await press(/^Barbell Bench Press/);
  clock.mockRestore();
  expect(screen.getByLabelText("Search exercises")).toBeOnTheScreen();
  expect(running()!.id).toBe(first);
});

test("the running workout stays when the new one can’t be started", async () => {
  await draw();
  const first = await runUpper();
  await muscles();
  await press("Start");
  jest.spyOn(workout, "prepare").mockRejectedValueOnce(new Error("no"));
  await press("Discard Upper and start Whole body");
  expect(running()!.id).toBe(first);
  expect(screen.getByText("The workout couldn’t be started. Try again.")).toBeOnTheScreen();
});

test("when the body leaves nothing, the muscles say why", async () => {
  const injuries = (["shoulder", "back", "hip", "knee", "chest", "lats"] as const).flatMap((area) =>
    (["left", "right"] as const).map((side): Injury => ({
      ...shoulder,
      id: area + side,
      area,
      side,
    })),
  );
  await draw(routineOf(BENCH), { injuries });
  await muscles("Chest");
  expect(screen.getByText(/^No exercise is left for today, because /)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
});

test("with an injured left shoulder, a routine starts without the overhead press", async () => {
  await draw(routineOf(PRESS, "barbell-back-squat"), { injuries: [shoulder] });
  await press("Start Upper");
  expect(keys()).toEqual(["barbell-back-squat"]);
});

test("with an injured left shoulder, the muscles have no overhead press", async () => {
  await draw(routineOf(BENCH), { injuries: [shoulder] });
  await muscles("Upper body");
  expect(screen.queryByText(/Overhead Press|Shoulder Press/)).toBeNull();
  expect(
    screen.getByText("We left some out, because your left shoulder is injured."),
  ).toBeOnTheScreen();
  await press("Start");
  expect(keys()).not.toContain(PRESS);
});

test("an overhead press for an empty workout starts only after the question", async () => {
  await draw(routineOf(BENCH), { injuries: [shoulder] });
  await chooseFirst("Barbell Overhead Press");
  expect(screen.getByText("Not today. It loads your left shoulder.")).toBeOnTheScreen();
  expect(running()).toBeUndefined();
  await press("Do as planned");
  expect(screen.getByText("This loads your left shoulder. Do it anyway?")).toBeOnTheScreen();
  expect(running()).toBeUndefined();
  await press("Do it anyway");
  expect(keys()).toEqual([PRESS]);
});

test("a chest that hurts asks nothing before the start", async () => {
  await draw(routineOf(BENCH), { marks: [chest] });
  await chooseFirst("Barbell Bench Press");
  expect(keys()).toEqual([BENCH]);
});
