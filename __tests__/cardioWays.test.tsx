/** The ways in to cardio, two quick taps on its sheet, and how often Train is drawn. */
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useRoute } from "@react-navigation/native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { Train } from "../src/screens/Train";
import { StartSheets, useStart } from "../src/screens/TrainWorkout";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { liveAppCardio } from "../src/services/cardioApp";
import { mockStore } from "../src/services/store/mockStore";
import { Button } from "../src/ui/Button";
import { drawScreen, moment } from "./helpers/drawScreen";

import { plus } from "./helpers/plus";
import { Ready } from "../src/screens/Ready";
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
let mockOn = true;
jest.mock("../src/cardio/switch", () => ({
  get CARDIO() {
    return mockOn;
  },
}));
let mockDraws = 0;
jest.mock("../src/screens/WeekReview", () => ({
  WeekReviewRow: () => {
    mockDraws++;
    return null;
  },
}));

const Tab = createBottomTabNavigator();
const Tabs = () => (
  <Tab.Navigator>
    <Tab.Screen name="Train" component={Train} />
  </Tab.Navigator>
);
const Machine = () => <Text>page of {(useRoute().params as { machine: string }).machine}</Text>;

beforeEach(() => (mockOn = true));

async function draw() {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  const services = { body, workout, cardio };
  return {
    ...services,
    draw: () => drawScreen(Tabs, { Ready, Cardio: Machine, CardioRoutine: Machine }, services),
  };
}
const press = async (name: string | RegExp) =>
  fireEvent.press(await screen.findByRole("button", { name }));

test("New routine has Cardio next to the swims, and a machine leads on to its routine", async () => {
  const t = await draw();
  await t.draw();
  await plus("Cardio", "New empty routine");
  await press("Rower");
  expect(await screen.findByText("page of row")).toBeTruthy();
  expect(await t.cardio.running()).toBeNull();
});

test("with cardio off New routine has no Cardio", async () => {
  mockOn = false;
  const t = await draw();
  await t.draw();
  await press("Start or add");
  await screen.findByRole("button", { name: "New empty routine" });
  expect(screen.queryByRole("tab", { name: "Cardio" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Cardio" })).toBeNull();
});

/** As a screen of cardio starts it. */
function Starter() {
  const starting = useStart();
  return (
    <>
      <Button
        kind="main"
        label="Go"
        onPress={() => void starting.startCardio({ machine: "tread" }, "Walk")}
      />
      <StartSheets starting={starting} onOther={() => {}} />
    </>
  );
}

test("cardio can take the place of a lift, once also with two taps", async () => {
  const t = await draw();
  await t.workout.start(
    { id: "w", name: "Push", folder: null, sport: "lift", exercises: [] },
    "2026-12-28",
    [],
  );
  const discard = jest.spyOn(t.workout, "discard");
  await drawScreen(Starter, { CardioRun: () => null }, t);
  await press("Go");
  const replace = await screen.findByRole("button", { name: /^Discard Push and start / });
  fireEvent.press(replace);
  fireEvent.press(replace);
  for (let i = 0; i < 4; i++) await moment();
  expect(discard).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/is still running/)).toBeNull();
  expect(await t.cardio.running()).not.toBeNull();
});

test("Train is not drawn again each second while cardio runs", async () => {
  const t = await draw();
  await t.cardio.start({ machine: "tread" }, "2026-12-28");
  await t.draw();
  for (let i = 0; i < 3; i++) await moment();
  const before = mockDraws;
  await act(() => new Promise((done) => setTimeout(done, 2500)));
  expect(mockDraws).toBe(before);
});
