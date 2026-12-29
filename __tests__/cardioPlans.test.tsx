/** A plan of cardio: chosen knowing what it is, seen where it is used, and stopped from there. */
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import { PROGRAMS, sessionById } from "../src/cardio/core";
import type { CardioRoutine } from "../src/core/routineTypes";
import { Cardio } from "../src/cardio/screens/Cardio";
import { planFacts } from "../src/cardio/screens/planWords";
import { Train } from "../src/screens/Train";
import { liveAppCardio } from "../src/services/cardioApp";
import { mockBody } from "../src/services/mockBody";
import { cardioRoutines } from "../src/services/liveRoutines";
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

type App = ReturnType<typeof liveAppCardio>;
async function draw(
  plan?: string,
  before?: (cardio: App) => unknown,
  routines: CardioRoutine[] = [],
) {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  if (plan) await cardio.follow(plan);
  await before?.(cardio);
  const own = cardioRoutines(store);
  for (const each of routines) await own.save(each);
  await drawScreen(Tabs, { Ready, Cardio }, { body, workout, cardio, cardioRoutines: own });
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
  expect(screen.getAllByText(/^\d+ weeks, 3 a week, /).length).toBeGreaterThan(0);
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
  // A screen reader hears it as well
  expect(
    screen.getByRole("button", { name: /^Easy walk, .* min, Eight weeks of walking, week 1/ }),
  ).toBeTruthy();
  await tap(`More for ${name}`);
  await tap("Stop this plan");
  await waitFor(async () => expect(await planOf(cardio)).toBeUndefined());
  await waitFor(() => expect(screen.queryByText("Eight weeks of walking, week 1")).toBeNull());
  await tap("Undo");
  await waitFor(async () => expect(await planOf(cardio)).toBe("walk"));
});

test("a routine on Train keeps its machine and minutes beside the reason", async () => {
  const routine: CardioRoutine = {
    ...{ id: "c1", name: "Morning", folder: null, sport: "cardio" },
    ...{ machine: "bike", workout: null },
  };
  const line = "Your legs are sore.";
  await draw("walk", saying({ line }), [routine]);
  expect(
    await screen.findByRole("button", { name: /^Morning, Bike, \d+ min, Your legs are sore\.$/ }),
  ).toBeTruthy();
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

/** Today as it is, with one more thing said. */
const saying = (more: { line?: string; why?: string }) => (cardio: App) => {
  const today = cardio.today.bind(cardio);
  jest.spyOn(cardio, "today").mockImplementation(async (...given) => {
    const offer = await today(...given);
    return offer.state === "offer" ? { ...offer, ...more } : offer;
  });
};

test.each([{ why: "Longer, because it was too easy twice." }, { line: "Your legs are sore." }])(
  "the row on Train says %j, and the machine and the minutes stay",
  async (more) => {
    await draw("walk", saying(more));
    expect(await screen.findByText(Object.values(more)[0]!)).toBeTruthy();
    expect(screen.getByText("Treadmill, 20 min")).toBeTruthy();
  },
);

test("under the big card the reason stands too", async () => {
  const routine: CardioRoutine = {
    ...{ id: "c1", name: "Morning", folder: null, sport: "cardio" },
    ...{ machine: "bike", workout: null },
  };
  const why = "Longer, because it was too easy twice.";
  await draw(undefined, saying({ why }), [routine]);
  expect(await screen.findByText(why)).toBeTruthy();
  expect(screen.getAllByText(/Bike, \d+ min/).length).toBeGreaterThan(0);
});

test("running without a plan of your own says which one it follows, until you choose", async () => {
  const says = `You have no plan, so this is from “${PROGRAMS["run"]!.name}”.`;
  const cardio = await draw();
  await plus("Cardio", "Ready-made routines");
  await tap("Run");
  expect(await screen.findByText(says)).toBeTruthy();
  await cardio.follow("runs");
  await waitFor(() => expect(screen.queryByText(says)).toBeNull());
});

test("a distance plan that isn't open says why and leads to another page, without a sign-up", async () => {
  const cardio = await draw();
  await plus("Cardio", "Ready-made routines");
  await tap("Run");
  expect(
    await screen.findByText("Not open yet. You need a run of 6 km in the last 30 days."),
  ).toBeTruthy();
  for (const name of [
    "Run 10 km, gentle start",
    "Run 10 km, second half",
    "Run 21 km, gentle start",
  ])
    expect(screen.queryByText(name)).toBeNull();
  await tap(/^Run 42 km/);
  expect(await screen.findByText("Not open yet. You need to have run 21 km once.")).toBeTruthy();
  const from = PROGRAMS["run"]!.name;
  await tap(`See ${from}`);
  await waitFor(() => expect(screen.getByRole("button", { name: "Use this plan" })).toBeEnabled());
  expect(await planOf(cardio)).toBeUndefined();
});

test("a plan that ended after 30 days asks for no doctor", async () => {
  await draw("run-10");
  await plus("Cardio", "Ready-made routines");
  await tap("Run");
  expect(await screen.findByText(/^You didn’t run for 30 days/)).toBeTruthy();
  expect(screen.queryByText("A doctor said yes")).toBeNull();
});

test("a stopped plan of running doesn't come back on Train", async () => {
  const cardio = await draw("run", async (app) => {
    // The machine that was used last is the one that Train offers
    const started = await app.start({ empty: "run" }, "2026-01-01");
    if (started.state !== "started") throw new Error(started.state);
    await app.finish(started.uid, { feel: "ok", hurt: null, minutes: 30 });
  });
  const offer = () => cardio.today("2099-01-01");
  expect((await offer()).state).toBe("offer");
  await cardio.stopPlan();
  expect((await offer()).state).toBe("never");
  // On its own page there is still a workout
  expect((await cardio.today("2099-01-01", "run")).state).toBe("offer");
});

test("a plan of running that was used by accident and undone leaves Train as it was", async () => {
  const cardio = await draw(undefined, async (app) => {
    const started = await app.start({ empty: "run" }, "2026-01-01");
    if (started.state !== "started") throw new Error(started.state);
    await app.finish(started.uid, { feel: "ok", hurt: null, minutes: 30 });
  });
  const offer = () => cardio.today("2099-01-01");
  expect((await offer()).state).toBe("offer");
  const { undo } = await cardio.follow("run");
  await undo();
  expect((await offer()).state).toBe("offer");
  // Undo of another plan doesn't bring back one that was stopped
  await cardio.follow("run");
  await cardio.stopPlan();
  await (await cardio.follow("run")).undo();
  expect((await offer()).state).toBe("never");
});

test("a plan counts its own weeks in the names of its workouts", () => {
  for (const id of ["run", "run-ext"])
    PROGRAMS[id]!.weeks.forEach(({ s }, i) => {
      for (const one of s) expect(sessionById(one).name).toMatch(new RegExp(`^Week ${i + 1}, `));
    });
});

test("a machine without an open workout has no way to an empty list", async () => {
  await draw();
  await plus("Cardio", "Ready-made routines");
  await tap("Stair climber");
  expect(await screen.findByText("Ready-made plans")).toBeTruthy();
  await waitFor(() => expect(screen.getByRole("button", { name: "Start" })).toBeTruthy());
  expect(screen.queryByRole("button", { name: "All workouts" })).toBeNull();
});

test("a plan that isn't open says which one comes before it", async () => {
  await draw();
  await plus("Cardio", "Ready-made routines");
  await tap("Rower");
  expect(
    await screen.findByRole("button", { name: /^Row for fitness, .*After Learn to row$/ }),
  ).toBeTruthy();
});

test("the app that is opened again on the next day has the cardio of that day", async () => {
  const active: ((state: "active") => void)[] = [];
  const listen = jest.spyOn(AppState, "addEventListener").mockImplementation((type, listener) => {
    if (type === "change") active.push(listener as (state: "active") => void);
    return { remove: () => {} } as never;
  });
  const cardio = await draw("walk");
  expect(await screen.findByText("Eight weeks of walking, week 1")).toBeTruthy();
  const today = jest.spyOn(cardio, "today");
  const day = new Date(Date.now() + 86_400_000);
  jest.useFakeTimers({ now: day, doNotFake: ["setTimeout", "setInterval", "setImmediate"] });
  await act(async () => active.forEach((tell) => tell("active")));
  jest.useRealTimers();
  await waitFor(() => expect(today).toHaveBeenCalled());
  listen.mockRestore();
});
