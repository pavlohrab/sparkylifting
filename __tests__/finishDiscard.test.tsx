/** Discard workout under Save at Finish. */
import { act, fireEvent, screen } from "@testing-library/react-native";
import { byId } from "../src/catalog/types";
import { momentOf } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import { tick } from "../src/core/running";
import { Finish } from "../src/screens/Finish";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";
import { later } from "./helpers/plus";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const BENCH = "barbell-bench-press";
const today = () => momentOf(new Date()).day;

async function draw(ticked: number, exercises = [BENCH]) {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  await workout.start(
    {
      ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
      exercises: exercises.map((id) => routineExercise(byId(id)!)),
    },
    today(),
    [],
  );
  const sets = workout.running()!.session.exercises[0]?.sets.slice(0, ticked) ?? [];
  for (const { id } of sets) {
    await workout.change((r) => ({
      ...r,
      session: tick(r.session, id, new Date().toISOString()),
    }));
  }
  await drawScreen(Finish, {}, { body, workout });
  await moment();
  return { store, workout };
}

const press = async (name: string) => {
  await fireEvent.press(screen.getAllByRole("button", { name }).at(-1)!);
  await act(moment);
};
const labels = () => screen.getAllByRole("button").map((b) => b.props.accessibilityLabel);

test("Discard stands under Save, asks once with what is lost, and keeps nothing", async () => {
  const { store, workout } = await draw(2);
  expect(labels().slice(-2)).toEqual(["Save workout", "Discard workout"]);
  expect(screen.queryByRole("button", { name: "Workout menu" })).toBeNull();
  later();
  await press("Discard workout");
  expect(screen.getByText("You ticked 2 sets. They won’t be saved.")).toBeTruthy();
  expect(workout.running()).not.toBeNull();
  later();
  await press("Discard workout");
  expect(workout.running()).toBeNull();
  expect(await store.workoutsSince("2000-01-01")).toEqual([]);
});

test("a quick second tap on Finish asks nothing", async () => {
  const clock = jest.spyOn(Date, "now").mockReturnValue(1_000_000);
  await draw(1);
  await press("Discard workout");
  expect(screen.queryByText("Discard this workout?")).toBeNull();
  clock.mockRestore();
});

test.each([[[BENCH]], [[]]])(
  "without a ticked set there is only Back and Discard",
  async (exercises) => {
    await draw(0, exercises);
    expect(screen.queryByRole("button", { name: "Save workout" })).toBeNull();
    expect(labels()).toEqual(["Back", "Back to Upper", "Discard workout"]);
  },
);

test("it can’t be pressed while it saves", async () => {
  const { workout } = await draw(1);
  jest.spyOn(workout, "finish").mockReturnValue(new Promise(() => {}));
  later();
  await press("Save workout");
  expect(screen.getByRole("button", { name: "Discard workout" })).toBeDisabled();
});

test("a question that is open goes when Save was first", async () => {
  const { workout } = await draw(1);
  jest.spyOn(workout, "finish").mockReturnValue(new Promise(() => {}));
  later();
  const save = screen.getByRole("button", { name: "Save workout" });
  await act(async () => {
    fireEvent.press(save);
    fireEvent.press(screen.getByRole("button", { name: "Discard workout" }));
    await moment();
  });
  expect(screen.queryByText("Discard this workout?")).toBeNull();
});
