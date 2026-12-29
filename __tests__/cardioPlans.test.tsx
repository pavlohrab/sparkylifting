/** A plan of cardio: chosen knowing what it is, seen where it is used, and stopped from there. */
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { PROGRAMS, sessionById } from "../src/cardio/core";
import { Cardio } from "../src/cardio/screens/Cardio";
import { planFacts } from "../src/cardio/screens/planWords";
import { Train } from "../src/screens/Train";
import { liveAppCardio } from "../src/services/cardioApp";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen } from "./helpers/drawScreen";
import { Ready } from "../src/screens/Ready";
import { plus } from "./helpers/plus";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const Tab = createBottomTabNavigator();
const Tabs = () => (
  <Tab.Navigator>
    <Tab.Screen name="Train" component={Train} />
  </Tab.Navigator>
);
const tap = async (name: string | RegExp) => {
  // Longer than a second quick tap
  await new Promise((done) => setTimeout(done, 600));
  fireEvent.press(await screen.findByRole("button", { name }));
};

async function draw(plan?: string) {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  if (plan) await cardio.follow(plan);
  await drawScreen(Tabs, { Ready, Cardio }, { body, workout, cardio });
  return cardio;
}
const planOf = async (cardio: Awaited<ReturnType<typeof draw>>) => (await cardio.you()).plan?.id;

test("the facts of a plan are counted from its weeks", () => {
  expect(planFacts(PROGRAMS["walk"]!)).toBe("8 weeks, 3 workouts a week, 20 to 45 min");
  expect(planFacts(PROGRAMS["bike-2"]!)).toMatch(/^8 weeks, 2 workouts a week, /);
});

test("no line of a plan says its weeks again", () => {
  for (const { line } of Object.values(PROGRAMS)) expect(line).not.toMatch(/week/i);
});

test("the page of a machine has its plans, each with what it is for and how long", async () => {
  await draw();
  await plus("Cardio", "Ready-made routines");
  await tap("Rower");
  for (const one of Object.values(PROGRAMS).filter((each) => each.machine === "row")) {
    expect(await screen.findByText(one.name)).toBeTruthy();
    expect(screen.getAllByText(one.line).length).toBeGreaterThan(0);
  }
  expect(screen.getAllByText(/^\d+ weeks, 3 workouts a week, /).length).toBeGreaterThan(0);
});

test("before the tap a plan says how much it is, what happens and which plan goes", async () => {
  const cardio = await draw("ellip-1");
  await plus("Cardio", "Ready-made routines");
  await tap("Treadmill");
  await tap(/^Eight weeks of walking/);
  expect(await screen.findByText(/8 weeks, 3 workouts a week, 20 to 45 min/)).toBeTruthy();
  expect(
    screen.getByText(`It takes the place of your plan ${PROGRAMS["ellip-1"]!.name}.`),
  ).toBeTruthy();
  await tap("Use this plan");
  await waitFor(async () => expect(await planOf(cardio)).toBe("walk"));
});

test("from the page of the machine the plan is two taps from its end", async () => {
  const cardio = await draw("walk");
  await plus("Cardio", "Ready-made routines");
  await tap("Treadmill");
  await tap("Your plan, Eight weeks of walking, week 1 of 8");
  await tap("Stop this plan");
  await waitFor(async () => expect(await planOf(cardio)).toBeUndefined());
  await tap("Undo");
  await waitFor(async () => expect(await planOf(cardio)).toBe("walk"));
});

test("the row on Train names the plan, and its menu stops it", async () => {
  const cardio = await draw("walk");
  const { name } = sessionById(PROGRAMS["walk"]!.weeks[0]!.s[0]!);
  expect(await screen.findByText("Eight weeks of walking, week 1")).toBeTruthy();
  await tap(`More for ${name}`);
  await tap("Stop this plan");
  await waitFor(async () => expect(await planOf(cardio)).toBeUndefined());
  await waitFor(() => expect(screen.queryByText("Eight weeks of walking, week 1")).toBeNull());
  await tap("Undo");
  await waitFor(async () => expect(await planOf(cardio)).toBe("walk"));
});

test("the menu on Train opens the plan itself", async () => {
  await draw("walk");
  await tap(/^More for /);
  await tap("See the plan");
  expect(await screen.findByRole("button", { name: "Stop this plan" })).toBeTruthy();
});

test("every workout in the list says what it is for", async () => {
  await draw();
  await plus("Cardio", "Ready-made routines");
  await tap("Elliptical");
  await tap("All workouts");
  const { line, name } = sessionById("ellip-twohills");
  expect(
    await screen.findByRole("button", { name: new RegExp(`^${name}, .*${line}`) }),
  ).toBeTruthy();
});
