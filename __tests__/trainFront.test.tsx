/** What the emulator found on the first screen. */
import { act, screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, Text } from "react-native";
import { byId } from "../src/catalog/types";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { Ready } from "../src/screens/Ready";
import { Train } from "../src/screens/Train";
import { mockRoutines } from "../src/services/mockRoutines";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { LiftingServices } from "../src/services/types";
import { drawScreen, moment } from "./helpers/drawScreen";
import { plus } from "./helpers/plus";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const IDS = [
  "barbell-bench-press",
  "barbell-back-squat",
  "push-up",
  "dumbbell-bench-press",
  "barbell-deadlift",
  "pull-up",
];
const push: Routine = {
  ...{ id: "Push", name: "Push", folder: null, sport: "lift" },
  exercises: IDS.map((id) => routineExercise(byId(id)!)),
};
const named = (name: string) => {
  const Named = () => <Text>{`${name} screen`}</Text>;
  return Named;
};

async function draw(more: Partial<LiftingServices> = {}) {
  const routines = mockRoutines();
  await routines.save(push);
  const screens = { Ready, ChooseExercise: named("Choose"), Cardio: named("Cardio") };
  await drawScreen(Train, screens, { routines, ...more });
  await act(moment);
  await act(moment);
}
async function running() {
  const workout = mockWorkout(mockStore());
  await workout.start(push, "2026-12-29", []);
  return workout;
}

test("Start comes before the exercises", async () => {
  await draw();
  const labels = screen
    .getAllByRole("button")
    .map(({ props }) => String(props.accessibilityLabel ?? ""));
  const at = (start: string) => labels.findIndex((label) => label.startsWith(start));
  const found = screen.getAllByRole("button");
  const start = found.indexOf(screen.getAllByRole("button", { name: "Start" })[0]!);
  expect(start).toBeGreaterThan(at("Open Push"));
  expect(start).toBeLessThan(at("Exercises: "));
  expect(at("Exercises: ")).toBeLessThan(at("and 2 more"));
});

test("at large text the amount stands under the name", async () => {
  const window = Dimensions.get("window");
  act(() => Dimensions.set({ window: { width: 320, height: 640, scale: 2, fontScale: 2 } }));
  await draw();
  const style = StyleSheet.flatten(
    screen.getAllByTestId("words", { includeHiddenElements: true })[0]!.props.style,
  ) as { flexDirection?: string };
  expect(style.flexDirection).toBe("column");
  act(() => Dimensions.set({ window }));
});

// The pool asks by itself, see plusWays.test.tsx
test.each(["Lifting", "Cardio"] as const)(
  "an empty %s workout asks about the running one at once",
  async (sport) => {
    await draw({ workout: await running(), swims: mockSwims({ on: true }) });
    await plus(sport, "Start an empty workout");
    expect(screen.getByRole("header", { name: /is still running$/ })).toBeTruthy();
    expect(screen.queryByText(/^(Choose|Cardio) screen$/)).toBeNull();
  },
);

test("while a workout runs, no card says that it is next", async () => {
  await draw({ workout: await running() });
  expect(screen.queryByRole("button", { name: /^Open Push/ })).toBeNull();
});

test("the ready-made pool routines say that they load", async () => {
  const swims = mockSwims({ on: true, level: 400 });
  const swimmer = () => new Promise<never>(() => {});
  await drawScreen(Train, { Ready }, { swims: { ...swims, swimmer } });
  await act(moment);
  await plus("Pool", "Ready-made routines");
  expect(screen.getByText("Loading the routines…")).toBeTruthy();
});
