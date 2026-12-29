/** Cardio on Train, in the bar and in Something else today. */
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { fireEvent, screen } from "@testing-library/react-native";
import type { Routine } from "../src/core/routineTypes";
import { Cardio } from "../src/cardio/screens/Cardio";
import { CardioRun } from "../src/cardio/screens/CardioRun";
import { Train } from "../src/screens/Train";
import { Workout } from "../src/screens/Workout";
import { WorkoutBar } from "../src/screens/WorkoutBar";
import { liveAppCardio } from "../src/services/cardioApp";
import { mockBody } from "../src/services/mockBody";
import { mockRoutines } from "../src/services/mockRoutines";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen } from "./helpers/drawScreen";

import { plus, startMuscles } from "./helpers/plus";
import { Ready } from "../src/screens/Ready";
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const Tab = createBottomTabNavigator();
const Tabs = () => (
  <Tab.Navigator tabBar={() => <WorkoutBar onHeight={() => {}} />}>
    <Tab.Screen name="Train" component={Train} />
  </Tab.Navigator>
);

const push: Routine = {
  ...{ id: "r1", name: "Push", folder: null, sport: "lift" },
  exercises: [
    {
      ...{ catalogId: "barbell-bench-press", name: "Bench press", sets: 3 },
      ...{ repsMin: 8, repsMax: 12, restSeconds: 90, stepKg: 2.5 },
    } as never,
  ],
};

async function draw(isRunning = false) {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  // The treadmill is the machine that is offered, after it was used once
  await store.write([
    {
      kind: "cardio",
      id: "old",
      value: { uid: "old", id: "tread-walk-10m", machine: "tread", date: "2026-01-05", steps: [] },
    },
  ]);
  if (isRunning)
    expect(await cardio.start({ machine: "tread" }, "2026-12-28")).toMatchObject({
      state: "started",
    });
  const services = { body, workout, cardio, routines: mockRoutines({ routines: [push] }) };
  await drawScreen(Tabs, { Ready, Workout, Cardio, CardioRun }, services);
  return { cardio, workout };
}
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));

test("Start on Train starts cardio, and the bar shows it", async () => {
  const { cardio } = await draw();
  await press(/^Start .*[Ww]alk/);
  expect(await screen.findByTestId("workout bar", { includeHiddenElements: true })).toBeTruthy();
  expect(await cardio.running()).not.toBeNull();
});

test("a lift asks about the running cardio, and can take its place", async () => {
  const { cardio, workout } = await draw(true);
  expect(await screen.findByTestId("workout bar", { includeHiddenElements: true })).toBeTruthy();
  await startMuscles();
  expect(await screen.findByText(/is still running/)).toBeTruthy();
  await press(/^Discard .* and start /);
  await screen.findByTestId("workout bar", { includeHiddenElements: true });
  expect(await cardio.running()).toBeNull();
  expect(workout.running()).not.toBeNull();
});

test("Something else today has a tab Cardio with the machines", async () => {
  const { cardio } = await draw();
  await plus("Cardio", "Ready-made routines");
  await press("Rower");
  expect(await cardio.running()).toBeNull();
});

test("the bar shows the time of the part, as the workout does", async () => {
  const { cardio } = await draw(true);
  const view = (await cardio.running())!;
  const sec = Math.ceil(view.left);
  const left = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  expect(view.left).toBeLessThan(view.running.steps.reduce((a, s) => a + s.sec, 0) - 60);
  expect(await screen.findByText(`${left} left`, { includeHiddenElements: true })).toBeTruthy();
});

test.each([
  ["Go on easier", {}],
  ["Go on", { easy: 1.5, steady: 1.5 }],
])('after a pain in the knee the button says "%s"', async (label, levels) => {
  const { cardio } = await draw(true);
  await cardio.discard();
  await cardio.setLevels(levels);
  await cardio.start({ machine: "tread" }, "2026-12-28");
  await press(/^Back to /);
  /* a second tap that comes too soon is not taken */
  for (const name of ["Pause", "It hurts", /Knee/]) {
    await new Promise((done) => setTimeout(done, 600));
    await press(name);
  }
  expect(await screen.findByRole("button", { name: label })).toBeTruthy();
});
