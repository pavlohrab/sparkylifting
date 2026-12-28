/** The card on Train that asks a new phone about injuries. */
import { type NavigationProp, useNavigation } from "@react-navigation/native";
import { fireEvent, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { Text } from "react-native";
import { byId } from "../src/catalog/types";
import { INJURY_QUESTION, momentOf } from "../src/core/body";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { Train } from "../src/screens/Train";
import { YourBody } from "../src/screens/YourBody";
import { liveBody } from "../src/services/liveBody";
import { liveRoutines } from "../src/services/liveRoutines";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const routine: Routine = {
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
  exercises: [routineExercise(byId("barbell-bench-press")!)],
};
const ASKS = "Are you injured, or does anything hurt?";
const YES = "Yes, add it";

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
let navigation: NavigationProp<any>;
let listeners: (() => void)[];

beforeEach(async () => {
  listeners = [];
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

const pulled = () => store.write([{ ...INJURY_QUESTION, value: "ask" }]);

function Away() {
  const own = useNavigation<NavigationProp<any>>();
  useEffect(() => {
    navigation = own;
  }, [own]);
  return <Text>Away</Text>;
}

async function draw() {
  const body = liveBody(store, mockExercises());
  const sync = {
    now: async () => {},
    status: () => ({ state: "done" as const, sent: 0, total: 0 }),
    onChange: (f: () => void) => {
      listeners.push(f);
      return () => {};
    },
  };
  const services = { body, sync, routines: liveRoutines(store), workout: liveWorkout(store, body) };
  drawScreen(Train, { YourBody: Away }, services);
  await moment();
  return body;
}
const press = async (name: string) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const back = async () => {
  navigation.goBack();
  await moment();
};

test("No takes the card away for good", async () => {
  await pulled();
  await liveRoutines(store).save(routine);
  await draw();
  expect(screen.getByText(ASKS)).toBeOnTheScreen();
  // Nobody is locked out
  expect(screen.getByRole("button", { name: "Start Upper" })).toBeEnabled();
  await press("No");
  expect(screen.queryByText(ASKS)).toBeNull();
  expect(await store.get("setting", INJURY_QUESTION.id)).toBe("no");
});

test("Yes, add it opens Your body, and the card stays until something is added there", async () => {
  await pulled();
  const body = await draw();
  await press(YES);
  expect(screen.getByText("Away")).toBeOnTheScreen();
  await back();
  expect(screen.getByText(ASKS)).toBeOnTheScreen();

  await press(YES);
  await body.addInjury({
    area: "shoulder",
    side: "left",
    cleared: null,
    from: momentOf(new Date()),
  });
  await back();
  expect(screen.queryByText(ASKS)).toBeNull();
});

test("comes while Train is open, when the workouts arrive", async () => {
  await draw();
  expect(screen.queryByText(ASKS)).toBeNull();
  await pulled();
  listeners.forEach((f) => f());
  await moment();
  expect(screen.getByText(ASKS)).toBeOnTheScreen();
});

test("there a tap on the body marks a pain and not soreness", async () => {
  await pulled();
  const body = liveBody(store, mockExercises());
  const sync = {
    now: async () => {},
    status: () => ({ state: "done" as const, sent: 0, total: 0 }),
    onChange: () => () => {},
  };
  const services = { body, sync, routines: liveRoutines(store), workout: liveWorkout(store, body) };
  drawScreen(Train, { YourBody }, services);
  await moment();
  await press(YES);
  expect(screen.getByRole("button", { name: "It hurts here" })).toBeSelected();
});
