import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { type Injury, type Mark, momentOf } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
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
import { openPlus } from "./helpers/plus";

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
