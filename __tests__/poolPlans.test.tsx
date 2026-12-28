import { fireEvent, screen } from "@testing-library/react-native";
import { affected, loadedBy } from "../src/core/poolSubstitute";
import type { Muscle } from "../src/catalog/types";
import { rowsNow } from "../src/core/allowed";
import { momentOf, type Body, type InjuryArea, type Side } from "../src/core/body";
import { PARTS } from "../src/core/poolParts";
import { lacking } from "../src/core/poolPlace";
import { READY, readyRoutine, waitText } from "../src/core/poolReady";
import { swimNow, swum } from "../src/core/swimNow";
import type { Routine } from "../src/core/routineTypes";
import { PoolRoutine } from "../src/screens/PoolRoutine";
import { planOf, sizeText } from "../src/screens/poolWords";
import { Train } from "../src/screens/Train";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockSwims } from "../src/services/mockSwims";
import { liveSwims } from "../src/services/liveSwims";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import { mockStore } from "../src/services/store/mockStore";
import { mockWorkout } from "../src/services/mockWorkout";
import type { SwimServices } from "../src/services/swimsTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

// The screens ask the clock, so this is the real day
const TODAY = momentOf(new Date()).day;
const from = { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" };
const injured = (area: InjuryArea, side: Side | null = null): Partial<Body> => ({
  injuries: [{ id: "injury-1", area, side, cleared: null, from, to: null }],
});
const SHOULDER = injured("shoulder", "right");
const WAIT = "Not yet. It loads your right shoulder.";
const NO_BALL = "No ball today";

let store: ReturnType<typeof mockStore>;
let swims: SwimServices;
let workout: ReturnType<typeof mockWorkout>;

/** The app as it starts: everything is read from the store again. */
async function draw(body?: Partial<Body>, isOn = true) {
  const bodies = mockBody(body);
  workout = mockWorkout(store, bodies);
  swims = isOn ? liveSwims(store, bodies, workout) : mockSwims({ on: false }, store, bodies);
  const routines = liveRoutines(store);
  const others = { PoolRoutine, Swim: () => null };
  const plan = mockPlan({}, store);
  drawScreen(Train, others, { routines, swims, workout, body: bodies, plan });
  await moment();
}

async function start(body?: Partial<Body>, on = true, saved: Routine[] = []) {
  store = mockStore();
  await liveSwims(store, mockBody()).set({ level: 400 });
  for (const each of saved) await liveRoutines(store).save(each);
  await draw(body, on);
}

const go = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const tab = async (name: string) => {
  fireEvent.press(screen.queryByRole("tab", { name }) ?? screen.getByRole("button", { name }));
  await moment();
};
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const labelOf = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}, `) }).props.accessibilityLabel as string;
const plan = (name: string) => READY.find((each) => each.name === name)!;

describe("the plans", () => {
  test("every part exists, and every plan starts and ends easy", () => {
    expect(READY).toHaveLength(11);
    expect(new Set(READY.map(({ id }) => id)).size).toBe(11);
    for (const { parts, waits } of READY) {
      for (const part of parts) expect(PARTS[part]).toBeDefined();
      expect([parts[0], parts.at(-1)]).toEqual(["easy", "easy"]);
      if (waits) expect(parts).toContain(waits);
    }
  });

  test("under Alone no plan needs a ball, a partner or a goal", () => {
    const alone = READY.filter(({ place }) => place === "alone");
    expect(alone.map(({ name }) => name)).toEqual([
      "Water polo fitness",
      "Water polo legs",
      "Speed and power",
    ]);
    for (const { parts } of alone)
      for (const part of parts)
        expect(lacking(part, { place: "alone", noBall: false, corner: true })).toEqual([]);
  });

  const AREAS: InjuryArea[] = [
    "shoulder",
    "arm",
    "back",
    "hip",
    "knee",
    "ankle",
    "head",
    "other",
    "chest",
    "abs",
    "lats",
  ];

  test.each(AREAS)("with an injured %s no part that is swum loads it", (area) => {
    for (const side of [null, "left", "right"] as const) {
      const body = { ...emptyBody(), ...injured(area, side) };
      const all = affected(body, null);
      for (const each of READY) {
        const { parts } = readyRoutine(each, 400, "id", "Folder");
        for (const place of ["alone", "team"] as const) {
          const state = {
            ...{ body, comeback: null, rows: rowsNow(null, [], body) },
            ...{ level: 400 as const, pace: null, poolMeters: 25 },
          };
          const rows = swimNow(
            { ...planOf(parts, place), noBall: false, easy: false, done: {} },
            state,
          );
          for (const { part } of swum(rows))
            expect([each.name, place, part, loadedBy(part, all)]).toEqual([
              each.name,
              place,
              part,
              [],
            ]);
        }
      }
    }
  });

  test("Speed and power waits for a shoulder or an arm, and only while it has its sprints", () => {
    const routine = readyRoutine(plan("Speed and power"), 400, "id", "Water polo");
    const wait = (body: Partial<Body>, parts = routine.parts) =>
      waitText({ ...routine, parts }, { ...emptyBody(), ...body }, null);
    expect(wait(SHOULDER)).toBe(WAIT);
    expect(wait(injured("arm", "left"))).toBe("Not yet. It loads your left arm.");
    expect(wait(injured("knee", "left"))).toBe("");
    expect(wait({})).toBe("");
    expect(
      wait(
        SHOULDER,
        routine.parts.filter(({ part }) => part !== "sprint"),
      ),
    ).toBe("");
  });

  test("Speed and power also waits while a shoulder or an arm hurts, not while it is sore", () => {
    const routine = readyRoutine(plan("Speed and power"), 400, "id", "Water polo");
    const mark = (muscle: Muscle, kind: "hurt" | "sore") =>
      waitText(
        routine,
        { ...emptyBody(), marks: [{ id: "mark-1", muscle, kind, from, to: null }] },
        null,
      );
    expect(mark("rotator-cuff", "hurt")).toBe("Not yet. It loads your shoulders.");
    expect(mark("triceps", "hurt")).toBe("Not yet. It loads your arms.");
    expect(mark("quads", "hurt")).toBe("");
    expect(mark("rotator-cuff", "sore")).toBe("");
    const tired = { daysLeft: 2, from: "Push" } as const;
    expect(waitText(routine, { ...emptyBody(), tired: { "side-delts": tired } }, null)).toBe("");
  });

  test("a routine that waits can't be started as a whole", async () => {
    await start(SHOULDER);
    const routine = readyRoutine(plan("Speed and power"), 400, "id", "Water polo");
    expect(await swims.start(routine, TODAY, false)).toEqual({ state: "left-out", items: [] });
    expect(workout.running()).toBeNull();
  });
});

function emptyBody(): Body {
  return {
    marks: [],
    injuries: [],
    over: [],
    tired: {},
    trained: {},
    trainedMuscles: {},
    workouts: [],
  } as unknown as Body;
}

describe("New routine", () => {
  test("water polo has its plans under Alone and Team training, with what is swum today", async () => {
    await start();
    await go("New routine");
    await go("Water polo");
    expect(screen.getByRole("header", { name: "Alone" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "Team training" })).toBeTruthy();
    for (const name of ["Water polo legs", "Goalkeeper"]) {
      const { parts, place, needs } = plan(name);
      const rows = await swims.show(
        planOf(
          parts.map((part) => PARTS[part].usual),
          place,
        ),
        TODAY,
      );
      expect(labelOf(name)).toContain(
        sizeText(rows, null).replace("about ", needs ? "" : "about "),
      );
      expect(labelOf(name)).toContain(needs);
    }
  });

  test("with an injured shoulder Speed and power says not yet, and can still be saved", async () => {
    await start(SHOULDER);
    await go("New routine");
    await go("Water polo");
    expect(labelOf("Speed and power")).toContain(WAIT);
    await go(/^Speed and power, /);
    expect(screen.getByText(WAIT)).toBeTruthy();
    expect(screen.getByText(/^Trained players who did power work/)).toBeTruthy();
    await go("Save");
    expect(await liveRoutines(store).list()).toMatchObject([
      { name: "Speed and power", place: "alone", waits: "sprint" },
    ]);
    expect(button("Start Speed and power")).toBeNull();
    expect(button(`Speed and power, ${WAIT}`)).toBeTruthy();
  });

  test("with swimming off there is nothing of the pool", async () => {
    await start(undefined, false);
    await go("New routine");
    expect(button("Water polo")).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await moment();
    await go("Something else today");
    expect(screen.queryByRole("tab", { name: "Swim" })).toBeNull();
    expect(button("Swim")).toBeNull();
    expect(button(/^Water polo/)).toBeNull();
  });
});

describe("Something else today", () => {
  const open = async (body?: Partial<Body>) => {
    await start(body);
    await go("Something else today");
    await tab("Water polo");
  };

  test("has the same plans, and starts the one that is open", async () => {
    await open();
    expect(screen.getByRole("header", { name: "Alone" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "Team training" })).toBeTruthy();
    await go(/^Water polo fitness, /);
    await go("Start Water polo fitness");
    expect(workout.running()?.session.name).toBe("Water polo fitness");
    expect(await liveRoutines(store).list()).toEqual([]);
  });

  test("a plan that waits can't be started", async () => {
    await open(SHOULDER);
    expect(labelOf("Speed and power")).toContain(WAIT);
    await go(/^Speed and power, /);
    const startIt = screen.getByRole("button", { name: "Start Speed and power" });
    expect(startIt.props.accessibilityState.disabled).toBe(true);
  });

  test("No ball today holds for the day, also after a new start of the app", async () => {
    await open();
    await go(/^Ball skills, /);
    expect(screen.queryByText(/^In place of /)).toBeNull();
    await go(NO_BALL);
    expect(screen.getAllByText(/^In place of /).length).toBeGreaterThan(0);
    expect((await swims.settings()).noBallOn).toBe(TODAY);
    screen.unmount();
    await draw();
    await go("Something else today");
    await tab("Water polo");
    await go(/^Ball skills, /);
    expect(screen.getByRole("button", { name: NO_BALL }).props.accessibilityState.selected).toBe(
      true,
    );
    expect(screen.getAllByText(/^In place of /).length).toBeGreaterThan(0);
  });
});

test("Train follows No ball today from Something else today", async () => {
  const routine = readyRoutine(plan("Ball skills"), 400, "balls", "Water polo");
  await start(undefined, true, [routine]);
  await mockPlan({}, store).write({
    ...{ start: TODAY, order: ["balls"], daysPerWeek: 3 },
    ...{ mode: "in-order", weekday: {} },
  });
  screen.unmount();
  await draw();
  const card = () =>
    screen.getByRole("button", { name: /^Ball skills is next, / }).props.accessibilityLabel;
  const before = card();
  await go("Something else today");
  await tab("Water polo");
  await go(/^Ball skills, /);
  // The one in the sheet is the last
  fireEvent.press(screen.getAllByRole("button", { name: NO_BALL }).at(-1)!);
  await moment();
  await go("Close");
  expect(card()).not.toBe(before);
  expect(screen.getByRole("button", { name: NO_BALL }).props.accessibilityState.selected).toBe(
    true,
  );
});

test("Something else today starts no swim before you said how far you swim", async () => {
  store = mockStore();
  await liveSwims(store, mockBody()).set({ on: true });
  await draw();
  await go("Something else today");
  await tab("Water polo");
  expect(button("Start Water polo legs")).toBeNull();
  await go("400 m or more");
  expect(button("Start Water polo legs")).toBeTruthy();
});

test("a plan that waits by now does not take the place of the swim that runs", async () => {
  const sprints = readyRoutine(plan("Speed and power"), 400, "sprints", "Water polo");
  const legs = readyRoutine(plan("Water polo legs"), 400, "legs", "Water polo");
  await start(undefined, true, [sprints, legs]);
  await go("Start Water polo legs");
  screen.unmount();
  // The list is read without the injury, and it is there by the time of the tap
  const bodies = mockBody();
  const hurt = mockBody(SHOULDER);
  let injuredNow = false;
  const read: typeof bodies.read = (day) => (injuredNow ? hurt : bodies).read(day);
  const later = { ...bodies, read };
  swims = liveSwims(store, later, workout);
  const routines = liveRoutines(store);
  const mocks = { routines, swims, workout, body: later, plan: mockPlan({}, store) };
  drawScreen(Train, { Swim: () => null }, mocks);
  await moment();
  await go("Something else today");
  await tab("Water polo");
  await go(/^Speed and power, /);
  injuredNow = true;
  await go("Start Speed and power");
  await go("Discard Water polo legs and start Speed and power");
  expect(workout.running()?.session.name).toBe("Water polo legs");
  expect(screen.getAllByText(new RegExp(WAIT)).length).toBeGreaterThan(0);
});

test("Train has No ball today for the team routine that comes next", async () => {
  const routine = readyRoutine(plan("Ball skills"), 400, "balls", "Water polo");
  await start(undefined, true, [routine]);
  await mockPlan({}, store).write({
    ...{ start: TODAY, order: ["balls"], daysPerWeek: 3 },
    ...{ mode: "in-order", weekday: {} },
  });
  screen.unmount();
  await draw();
  await go(NO_BALL);
  expect((await swims.settings()).noBallOn).toBe(TODAY);
  await go(NO_BALL);
  expect((await swims.settings()).noBallOn).toBeNull();
});
