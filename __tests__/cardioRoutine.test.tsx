/** A cardio routine is made, listed, started, changed and deleted like a swim routine. */
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import type { CardioRoutine as Saved } from "../src/core/routineTypes";
import { CardioRoutine } from "../src/screens/CardioRoutine";
import { Settings } from "../src/screens/Settings";
import { Train } from "../src/screens/Train";
import { liveAppCardio } from "../src/services/cardioApp";
import { cardioRoutines, liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { readBackup, replaceAll, writeBackup } from "../src/services/store/backup";
import { mockStore } from "../src/services/store/mockStore";
import { openStore } from "../src/services/store/openStore";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
let mockOn = true;
jest.mock("../src/cardio/switch", () => ({
  get CARDIO() {
    return mockOn;
  },
}));

const Tab = createBottomTabNavigator();
const Tabs = () => (
  <Tab.Navigator>
    <Tab.Screen name="Train" component={Train} />
  </Tab.Navigator>
);
const Run = () => <Text>the clock</Text>;

beforeEach(() => (mockOn = true));

function make() {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  const own = cardioRoutines(store);
  return { store, services: { body, workout, cardio, cardioRoutines: own } };
}
const draw = (t: ReturnType<typeof make>) =>
  drawScreen(Tabs, { CardioRoutine, CardioRun: Run }, t.services);
const press = async (name: string | RegExp) => {
  fireEvent.press(await screen.findByRole("button", { name }));
  await moment();
};
const routine = (workout: string | null = null): Saved => ({
  ...{ id: "r1", name: "Treadmill", folder: null },
  ...{ sport: "cardio", machine: "tread", workout },
});
const later = () => new Promise((done) => setTimeout(done, 500));

test("made from New routine, it stands on Train and is never a lift", async () => {
  const t = make();
  await draw(t);
  await press("New routine");
  await press("Cardio");
  await press("Treadmill");
  await screen.findByText("Changes as you get better");
  await press("Save");

  expect(
    await screen.findByRole("button", { name: /^Treadmill, Treadmill, \d+ min$/ }),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Start Treadmill" })).toBeTruthy();
  const [saved] = await t.services.cardioRoutines.list();
  expect(saved).toMatchObject({ sport: "cardio", machine: "tread", workout: null });
  expect(await liveRoutines(t.store).list()).toEqual([]);
  expect(await t.store.list("routine")).toEqual([]);
  expect(await t.store.list("draft")).toEqual([]);
});

test("one of the workouts can be chosen, and Start on the row starts it", async () => {
  const t = make();
  await draw(t);
  await press("New routine");
  await press("Cardio");
  await press("Treadmill");
  await press("Steady walk, 20 min");
  await press("Save");
  const [saved] = await t.services.cardioRoutines.list();
  expect(saved!.name).toBe("Steady walk");
  await later();
  await press("Start Steady walk");
  const running = await t.services.cardio.running();
  expect(running!.running.asked).toBe(saved!.workout);
  expect(await screen.findByText("the clock")).toBeTruthy();
});

test("its menu has Change and Delete, and Delete can be taken back", async () => {
  const t = make();
  await t.services.cardioRoutines.save(routine());
  await draw(t);
  await press("More for Treadmill");
  expect(screen.getByRole("button", { name: "Change" })).toBeTruthy();
  await press("Delete");
  expect(await t.services.cardioRoutines.list()).toEqual([]);
  await press("Undo");
  expect(await t.services.cardioRoutines.list()).toHaveLength(1);
});

test("the row and the card of today never show the same workout twice", async () => {
  const t = make();
  const day = new Date().toISOString().slice(0, 10);
  await t.services.cardio.start({ machine: "tread" }, day);
  await t.services.cardio.discard();
  await draw(t);
  await t.services.cardioRoutines.save(routine());
  await moment();
  await screen.findByRole("button", { name: /^Treadmill, Treadmill/ });
  const offer = await t.services.cardio.today(day, "tread");
  if (offer.state !== "offer") throw new Error("no offer");
  expect(screen.queryByRole("button", { name: `Start ${offer.session.name}` })).toBeNull();
});

test("after chest pain the row says why and has no Start, and Settings opens it again", async () => {
  const t = make();
  await t.services.cardioRoutines.save(routine());
  await t.services.cardio.chestPain();
  await draw(t);
  await screen.findByRole("button", { name: /You had chest pain/ });
  expect(screen.queryByRole("button", { name: "Start Treadmill" })).toBeNull();

  await drawScreen(Settings, {}, t.services);
  await press("A doctor said yes");
  expect((await t.services.cardio.today("2030-01-01", "tread")).state).toBe("offer");
});

test("Settings has no Cardio group when there is nothing in it", async () => {
  const t = make();
  await drawScreen(Settings, {}, t.services);
  await moment();
  expect(screen.queryByRole("header", { name: "Cardio" })).toBeNull();
});

test("with cardio off the routine is kept and not shown", async () => {
  mockOn = false;
  const t = make();
  await t.services.cardioRoutines.save(routine());
  await draw(t);
  await screen.findByText("You have no routines yet.");
  expect(await t.services.cardioRoutines.list()).toHaveLength(1);
});

test("it is in the copy of the data and comes back on a new phone", async () => {
  const phones = [createRawTestDb(), createRawTestDb()];
  const [old, fresh] = await Promise.all(phones.map((db) => openStore(db)));
  await cardioRoutines(old!).save(routine());
  const copy = readBackup(await writeBackup(old!, null));
  if ("problem" in copy) throw new Error(copy.problem);
  await replaceAll(phones[1]!, copy);
  expect(await cardioRoutines(fresh!).list()).toEqual([routine()]);
  phones.forEach((db) => db.close());
});
