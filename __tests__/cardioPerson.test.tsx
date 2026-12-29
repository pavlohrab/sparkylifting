/** What a person finds in cardio: no row that leads nowhere, and no empty page. */
import { fireEvent, screen } from "@testing-library/react-native";
import { Cardio } from "../src/cardio/screens/Cardio";
import { momentOf } from "../src/core/body";
import { Train } from "../src/screens/Train";
import { liveAppCardio } from "../src/services/cardioApp";
import { mockBody } from "../src/services/mockBody";
import { mockRoutines } from "../src/services/mockRoutines";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen } from "./helpers/drawScreen";

import { plus } from "./helpers/plus";
import { Ready } from "../src/screens/Ready";
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const press = async (name: string) => fireEvent.press(await screen.findByRole("button", { name }));

async function draw() {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  const services = { body, workout, cardio, routines: mockRoutines({ routines: [] }) };
  await drawScreen(Train, { Ready, Cardio }, services);
  return { cardio, body, store };
}

test("Something else today offers no timer, which has no screen yet", async () => {
  await draw();
  await plus("Cardio", "Ready-made routines");
  expect(await screen.findByRole("button", { name: "Treadmill" })).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Timer" })).toBeNull();
});

test("after a workout today a machine page still has its workout and Start", async () => {
  const { body, store } = await draw();
  const { day } = momentOf(new Date());
  await store.write([
    {
      kind: "cardio",
      id: "today",
      value: { uid: "today", id: "tread-walk-10m", machine: "tread", date: day, steps: [] },
    },
  ]);
  await body.addInjury({
    ...{ area: "knee", side: "left", cleared: null },
    from: { day, at: new Date().toISOString() },
  });
  await plus("Cardio", "Ready-made routines");
  await press("Run");
  // The knee closes running, and the page says so instead of showing nothing
  expect(await screen.findByText("Your knee is injured, so no run today.")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Start" })).toBeOnTheScreen();
});
