/** Add parts: the button at the bottom of the sheet adds the open part, or closes the sheet. */
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { ScrollView } from "react-native";
import { momentOf } from "../src/core/body";
import { Swim } from "../src/screens/Swim";
import { mockBody } from "../src/services/mockBody";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { SwimServices } from "../src/services/swimsTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

let workout: WorkoutServices;
let swims: SwimServices;

const press = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const open = async () => {
  const store = mockStore();
  const body = mockBody();
  workout = mockWorkout(store, body);
  swims = mockSwims({ on: true, level: 400 }, store, body, workout);
  await swims.startEmpty(momentOf(new Date()).day);
  drawScreen(Swim, {}, { swims, body, workout });
  await moment();
  await press("Add part");
};
const foot = () => within(screen.getByTestId("foot"));
const parts = () => workout.running()!.pool!.parts;

test("the button at the bottom adds the open part, and there is no other Add", async () => {
  await open();
  expect(foot().getByRole("button", { name: "Done" })).toBeTruthy();
  await press(/^Backstroke, /);
  expect(screen.getAllByRole("button", { name: /^Add \d/ })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  fireEvent.press(foot().getByRole("button", { name: "Add 4 × 2 lengths (50 m)" }));
  await moment();
  expect(parts()).toMatchObject([{ part: "back" }]);
  expect(screen.queryByRole("button", { name: /^Add \d/ })).toBeNull();
  expect(foot().getByRole("button", { name: "Done" })).toBeTruthy();
});

test("two quick taps add one part and leave the sheet open", async () => {
  await open();
  await press(/^Backstroke, /);
  const add = screen.getByRole("button", { name: "Add 4 × 2 lengths (50 m)" });
  act(() => {
    fireEvent.press(add);
    fireEvent.press(add);
  });
  // The second tap lands on the button that is there now
  fireEvent.press(screen.getByRole("button", { name: "Done" }));
  await moment();
  expect(parts()).toHaveLength(1);
  expect(screen.getByRole("header", { name: "Add parts" })).toBeTruthy();
});

test("Done closes the sheet, and it opens again with no part open", async () => {
  await open();
  await press(/^Backstroke, /);
  await press("Close");
  await press("Add part");
  expect(foot().getByRole("button", { name: "Done" })).toBeTruthy();
  await press("Done");
  expect(screen.queryByRole("header", { name: "Add parts" })).toBeNull();
});

test("an opened part is scrolled to, so that its name and amounts are seen", async () => {
  await open();
  const scroll = jest.spyOn(ScrollView.prototype as any, "scrollTo").mockClear();
  await press(/^Backstroke, /);
  const layout = (id: string, y: number) =>
    fireEvent(screen.getByTestId(id), "layout", {
      nativeEvent: { layout: { x: 0, y, width: 380, height: 600 } },
    });
  layout("add-back", 160);
  layout("group-swim-Swimming", 40);
  layout("from-swim", 100);
  await moment();
  expect(scroll.mock.calls).toEqual([[{ y: 300, animated: true }]]);
  scroll.mockRestore();
});

test("an added part says what was added, the last one and how often", async () => {
  await open();
  const row = () => within(screen.getByTestId("add-back"));
  await press(/^Backstroke, /);
  await press("Less sets");
  await press("Intensity 80%");
  await press("Add 3 × 2 lengths (50 m)");
  expect(row().getByText("Added 3 × 2 lengths (50 m), 80%")).toBeTruthy();
  // Not the usual amounts above it
  expect(row().queryByText(/4 × 2 lengths/)).toBeNull();
  await press(/^Backstroke, /);
  await press("Add 4 × 2 lengths (50 m)");
  expect(row().getByText("Added 2 times, last 4 × 2 lengths (50 m), 70%")).toBeTruthy();
});

test("a number that is still typed is in the part that the button adds", async () => {
  await open();
  await press(/^Backstroke, /);
  fireEvent.press(screen.getByRole("adjustable", { name: "Sets, 4" }));
  fireEvent.changeText(screen.getByLabelText("Sets"), "6");
  await press("Add 6 × 2 lengths (50 m)");
  expect(parts()).toMatchObject([{ part: "back", repeats: 6 }]);
});

test("the button says the number while it is typed", async () => {
  await open();
  await press(/^Backstroke, /);
  fireEvent.press(screen.getByRole("adjustable", { name: "Lengths, 2" }));
  fireEvent.changeText(screen.getByLabelText("Lengths"), "4");
  expect(foot().getByRole("button", { name: "Add 4 × 4 lengths (100 m)" })).toBeTruthy();
  // Erased, it is as it was
  fireEvent.changeText(screen.getByLabelText("Lengths"), "");
  expect(foot().getByRole("button", { name: "Add 4 × 2 lengths (50 m)" })).toBeTruthy();
});
