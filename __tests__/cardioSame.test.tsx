/** A routine of cardio does what a swim routine does, on Train and in its builder. */
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { fireEvent, screen } from "@testing-library/react-native";
import { PROGRAMS } from "../src/cardio/core";
import type { CardioRoutine as Saved, Routine } from "../src/core/routineTypes";
import { Builder } from "../src/screens/Builder";
import { CardioRoutine } from "../src/screens/CardioRoutine";
import { Train } from "../src/screens/Train";
import { liveAppCardio } from "../src/services/cardioApp";
import { cardioRoutines, liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";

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

function make() {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  const own = cardioRoutines(store);
  const lifts = liveRoutines(store);
  const services = { body, workout, cardio, cardioRoutines: own, routines: lifts };
  return { cardio, own, lifts, draw: () => drawScreen(Tabs, { CardioRoutine, Builder }, services) };
}
const press = async (name: string | RegExp) => {
  fireEvent.press(await screen.findByRole("button", { name }));
  await moment();
};
const routine = (given: Partial<Saved> = {}): Saved => ({
  ...{ id: "r1", name: "Treadmill", folder: null },
  ...{ sport: "cardio", machine: "tread", workout: null },
  ...given,
});
const lift: Routine = { id: "l1", name: "Push", folder: "Monday", sport: "lift", exercises: [] };

test("closing a new one asks first, as for a ready-made swim", async () => {
  const t = make();
  await t.draw();
  await plus("Cardio", "New empty routine");
  await press("Treadmill");
  await screen.findByText("Changes as you get better");
  await press("Close");
  await press("Keep editing");
  expect(await t.own.drafts()).toHaveLength(1);
  await press("Close");
  await press("Discard routine");
  expect(await t.own.drafts()).toEqual([]);
});

test("its builder offers the folder of a lifting routine", async () => {
  const t = make();
  await t.lifts.save(lift);
  await t.own.save(routine());
  await t.draw();
  await press(/^Treadmill, /);
  expect(await screen.findByRole("button", { name: "Monday" })).toBeTruthy();
});

test("the builder of a lift offers the folder of a cardio routine", async () => {
  const t = make();
  await t.lifts.save(lift);
  await t.own.save(routine({ folder: "Evenings" }));
  await t.draw();
  await press(/^Push, /);
  expect(await screen.findByRole("button", { name: "Evenings" })).toBeTruthy();
});

test.each([
  ["a machine", { machine: "kayak" as Saved["machine"] }],
  ["a workout", { workout: "tread-from-a-newer-version" }],
])("with %s of a newer version, the other routines still show", async (_, newer) => {
  const t = make();
  await t.own.save(routine({ id: "new", name: "Newer", ...newer }));
  await t.lifts.save(lift);
  await t.draw();
  expect(await screen.findByRole("button", { name: /^Push, / })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Newer, / })).toBeNull();
  expect(await t.own.list()).toHaveLength(1);
});

test("the card of today leaves out what the row of a routine starts", async () => {
  const t = make();
  const [plan] = Object.entries(PROGRAMS).find(([, p]) => p.machine === "tread")!;
  await t.cardio.follow(plan);
  const offer = await t.cardio.today("2030-01-01");
  if (offer.state !== "offer") throw new Error("no offer");
  await t.draw();
  const card = { name: `Start ${offer.session.name}` };
  expect(await screen.findByRole("button", card)).toBeTruthy();
  await t.own.save(routine());
  await moment();
  expect(screen.getByRole("button", { name: "Start Treadmill" })).toBeTruthy();
  expect(screen.queryByRole("button", card)).toBeNull();
});
