import { fireEvent, screen, within } from "@testing-library/react-native";
import { FlatList, Text } from "react-native";
import { ChooseExercise } from "../src/screens/ChooseExercise";
import { Exercise } from "../src/screens/Exercise";
import { Exercises } from "../src/screens/Exercises";
import { Workout } from "../src/screens/Workout";
import { routineExercise } from "../src/core/routineTypes";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const NAME = "Qzvx Wobbler";
const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const type = async (text: string) => {
  fireEvent.changeText(screen.getByLabelText("Search exercises"), text);
  await moment();
};
const listed = (): { id: string; name: string }[] => screen.UNSAFE_getByType(FlatList).props.data;
const rowOf = (name: string) => new RegExp(`^${name}, `);

/** The two taps of the sheet, after the one that opens it. */
async function create() {
  await press(`Create “${NAME}”`);
  expect(screen.getByLabelText("Name").props.value).toBe(NAME);
  await press("Chest");
  await press("Create the exercise");
  // The sheet slides out.
  await moment();
}

test("the star on a page puts the exercise first, and a second tap takes it back", async () => {
  drawScreen(Exercises, { Exercise }, { exercises: mockExercises() });
  await moment();
  const [first, , third] = listed();
  await press(rowOf(third.name));
  await press("Add to favorites");
  await press("Back");
  expect(listed()[0].id).toBe(third.id);
  expect(screen.getByRole("button", { name: /, Favorite$/ })).toBeTruthy();
  await press(rowOf(third.name));
  await press("Remove from favorites");
  await press("Back");
  expect(listed()[0].id).toBe(first.id);
});

test("a search that finds nothing makes an own exercise, which opens without a picture", async () => {
  const exercises = mockExercises();
  drawScreen(Exercises, { Exercise }, { exercises });
  await type(NAME);
  await create();
  expect(await exercises.own()).toEqual([
    {
      id: "own-1",
      name: NAME,
      muscles: { main: ["chest"], helping: [] },
      equipment: ["barbell"],
      metric: "weight",
    },
  ]);
  expect(screen.getByRole("header", { name: NAME })).toBeTruthy();
  expect(screen.getByText("Main: Chest")).toBeTruthy();
  expect(screen.queryByTestId("movement")).toBeNull();
  expect(screen.queryByRole("tab", { name: "How to" })).toBeNull();
  expect(screen.queryByText("Similar")).toBeNull();
  expect(screen.queryByText(/connect|server|offline/i)).toBeNull();
  await press("Back");
  expect(listed().map(({ name }) => name)).toEqual([NAME]);
  await press(rowOf(NAME));
  expect(screen.getByText("Main: Chest")).toBeTruthy();
});

test("Edit on the page of an own exercise changes it", async () => {
  const exercises = mockExercises();
  drawScreen(Exercises, { Exercise }, { exercises });
  await type(NAME);
  await create();
  await press(`More for ${NAME}`);
  await press("Edit");
  await moment();
  expect(screen.getByLabelText("Name").props.value).toBe(NAME);
  fireEvent.changeText(screen.getByLabelText("Name"), "Qzvx Press");
  await press("Quads");
  await press("Save");
  await moment();
  expect(screen.getByRole("header", { name: "Qzvx Press" })).toBeTruthy();
  expect((await exercises.own()).map(({ id, name }) => [id, name])).toEqual([
    ["own-1", "Qzvx Press"],
  ]);
});

test("Delete takes an own exercise off the list, and Undo brings it back", async () => {
  const exercises = mockExercises();
  drawScreen(Exercises, { Exercise }, { exercises });
  await type(NAME);
  await create();
  await press(`More for ${NAME}`);
  await press("Delete");
  await moment();
  expect(await exercises.own()).toEqual([]);
  expect(await exercises.muscles("own-1")).toEqual({ main: ["chest"], helping: [] });
  await press("Undo");
  await moment();
  expect((await exercises.own()).map(({ name }) => name)).toEqual([NAME]);
  expect(listed().map(({ name }) => name)).toContain(NAME);
});

test("a new name shows in the running workout", async () => {
  const own = {
    id: "own-9",
    name: NAME,
    muscles: { main: ["chest" as const], helping: [] },
    equipment: [],
    metric: "reps" as const,
  };
  const exercises = mockExercises({ own: [own] });
  const workout = mockWorkout();
  const routine = { id: "r1", name: "Upper", folder: null, sport: "lift" as const };
  await workout.start({ ...routine, exercises: [routineExercise(own)] }, "2026-12-28", []);
  drawScreen(Workout, { Exercise }, { exercises, workout });
  await moment();
  fireEvent.press(screen.getByText(NAME));
  await moment();
  await press(`More for ${NAME}`);
  await press("Edit");
  await moment();
  fireEvent.changeText(screen.getByLabelText("Name"), "Qzvx Press");
  await press("Save");
  await moment();
  await press("Back");
  await moment();
  expect(screen.getByText("Qzvx Press")).toBeTruthy();
});

test("a name that is there already opens that exercise", async () => {
  const exercises = mockExercises();
  drawScreen(Exercises, { Exercise }, { exercises });
  await type(NAME);
  await press(`Create “${NAME}”`);
  fireEvent.changeText(screen.getByLabelText("Name"), " barbell BENCH press ");
  await press("Chest");
  await press("Create the exercise");
  await moment();
  expect(await exercises.own()).toEqual([]);
  expect(screen.getByRole("header", { name: "Barbell Bench Press" })).toBeTruthy();
});

const lastInList = () =>
  within(screen.UNSAFE_getByType(FlatList)).getAllByRole("button").at(-1)!.props.accessibilityLabel;
const offered = () => screen.queryByRole("button", { name: /^Create “/ });

test("Create is the last row whenever no exercise has exactly the typed name", async () => {
  const own = {
    id: "own-9",
    name: NAME,
    muscles: { main: ["chest" as const], helping: [] },
    equipment: [],
    metric: "reps" as const,
  };
  drawScreen(Exercises, { Exercise }, { exercises: mockExercises({ own: [own] }) });
  await moment();
  expect(offered()).toBeNull();
  await type("sled");
  expect(listed().length).toBeGreaterThan(0);
  expect(lastInList()).toBe("Create “sled”");
  for (const name of [" SLED  pull ", "qzvx wobbler"]) {
    await type(name);
    expect(offered()).toBeNull();
  }
  await type("");
  await press("Barbell");
  await type("sled pull x");
  expect(screen.getByRole("button", { name: "Clear filters" })).toBeTruthy();
  expect(offered()).toBeTruthy();
});

const got = jest.fn();
function Before({ route, navigation }: any) {
  if (route.params) got(route.params.added);
  return (
    <>
      {[false, true].map((one) => (
        <Text
          key={String(one)}
          accessibilityRole="button"
          onPress={() => navigation.navigate("ChooseExercise", { returnTo: "Tabs", one })}
        >
          {one ? "One" : "Many"}
        </Text>
      ))}
    </>
  );
}

test.each([
  ["Many", "Add 1 exercise"],
  ["One", null],
])("an own exercise made while choosing goes into the routine: %s", async (mode, add) => {
  drawScreen(Before, { ChooseExercise, Exercise }, { exercises: mockExercises() });
  await press(mode);
  await type(NAME);
  await create();
  if (add) {
    expect(screen.getByRole("checkbox", { name: rowOf(NAME) })).toBeChecked();
    await press(`Open ${NAME}`);
    expect(screen.getByText("Main: Chest")).toBeTruthy();
    await press("Back");
    await press(add);
  }
  expect(got).toHaveBeenLastCalledWith([
    expect.objectContaining({ ownId: "own-1", catalogId: null, name: NAME }),
  ]);
});
