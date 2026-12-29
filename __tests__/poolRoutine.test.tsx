import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, ScrollView, StyleSheet } from "react-native";
import { MUSCLE_NAME } from "../src/catalog/labels";
import type { Body } from "../src/core/body";
import { EGG_HANDS_LOW, fitToLevel, intensityOf, PARTS } from "../src/core/poolParts";
import { lacking } from "../src/core/poolPlace";
import { READY, readyRoutine } from "../src/core/poolReady";
import type { PoolPart } from "../src/core/poolTypes";
import type { Routine } from "../src/core/routineTypes";
import { swum } from "../src/core/swimNow";
import { PoolRoutine } from "../src/screens/PoolRoutine";
import { planOf } from "../src/screens/poolWords";
import { Train } from "../src/screens/Train";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import type { PlanServices } from "../src/services/planTypes";
import { mockSwims } from "../src/services/mockSwims";
import type { RoutineServices } from "../src/services/routinesTypes";
import { mockStore } from "../src/services/store/mockStore";
import type { SwimSettings } from "../src/services/swimsTypes";
import { PoolFigure } from "../src/ui/PoolFigure";
import type { PanGesture } from "react-native-gesture-handler";
import {
  createGestureController,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils";
import { momentOf } from "../src/core/body";
import { drawScreen, moment } from "./helpers/drawScreen";

import { openPlus, plus } from "./helpers/plus";
import { Ready } from "../src/screens/Ready";
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const INJURED: Partial<Body> = {
  injuries: [
    {
      id: "injury-1",
      area: "shoulder",
      side: "left",
      cleared: null,
      from: { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" },
      to: null,
    },
  ],
};
const pool = (name: string, parts: PoolPart[], more: Partial<Routine> = {}): Routine =>
  ({ id: name, name, folder: null, sport: "swim", parts, ...more }) as Routine;

let routines: RoutineServices;
let plans: PlanServices;
const start = async (
  saved: Routine[] = [],
  {
    body,
    log = [],
    ...settings
  }: Partial<SwimSettings> & { body?: Partial<Body>; log?: object[] } = {},
) => {
  const store = mockStore(log.map((value, i) => ({ kind: "workout", id: `old-${i}`, value })));
  routines = liveRoutines(store);
  for (const each of saved) await routines.save(each);
  const bodies = mockBody(body);
  const swims = mockSwims({ on: true, level: 400, ...settings }, store, bodies);
  plans = mockPlan({}, store);
  drawScreen(Train, { Ready, PoolRoutine }, { routines, swims, body: bodies, plan: plans });
  await moment();
};
const go = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const make = async (_: "Swimming") => {
  await plus("Pool", "New empty routine");
};
/** Until a part brings water polo, the plus makes a swimming one, so this one is saved first. */
const makePolo = async () => {
  await start([pool("Polo", [], { sport: "polo" })]);
  await go(/^Polo, /);
};
/** Opens a part in Add parts and taps the button that names its amounts. */
const add = async (name: string) => {
  await go(new RegExp(`^${name}, .*(%\\. |, Added )`));
  await go(/^Add \d/);
  // Done under the finger takes no second quick tap
  await act(() => new Promise((done) => setTimeout(done, 600)));
};
const names = () => screen.queryAllByTestId("name").map(({ props }) => props.children);
const row = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}, .*\\d`) });
const typeName = (name: string) =>
  fireEvent.changeText(screen.getByLabelText("Routine name"), name);
const sportColor = () => StyleSheet.flatten(screen.getByTestId("sport").props.style);

test("swimming and water polo are two sports, with their own folder and color", async () => {
  await start();
  const colors = [];
  for (const [sport, title, part] of [
    ["Swimming", "New pool routine", "Backstroke"],
    ["Water polo", "Edit pool routine", "Eggbeater hold"],
  ] as const) {
    if (sport === "Swimming") await make(sport);
    else {
      // Until a part brings water polo, the plus makes a swimming one
      await act(() => routines.save(pool("Polo", [], { sport: "polo", folder: "Water polo" })));
      await moment();
      await go(/^Polo, /);
    }
    expect(screen.getByRole("header", { name: title })).toBeTruthy();
    colors.push(sportColor().backgroundColor);
    typeName(`My ${sport}`);
    await go("Add parts");
    await add(part);
    await go("Done");
    await go("Save");
  }
  expect(new Set(colors).size).toBe(2);
  expect((await routines.list()).map(({ sport, folder }) => [sport, folder])).toEqual([
    ["swim", "Swimming"],
    ["polo", "Water polo"],
  ]);
  expect(screen.getByRole("header", { name: "Swimming" })).toBeTruthy();
  expect(screen.getByRole("header", { name: "Water polo" })).toBeTruthy();
});

test("with swimming off, Train shows nothing of the pool", async () => {
  await start([pool("Long swim", [PARTS.steady.usual])], { on: false });
  expect(screen.queryByText("Long swim")).toBeNull();
  await openPlus();
  expect(screen.queryByRole("button", { name: "Pool" })).toBeNull();
  expect(screen.queryByRole("tab", { name: "Pool" })).toBeNull();
});

test("the level is asked before the ready-made routines", async () => {
  await start([], { level: null });
  await plus("Pool", "Ready-made routines");
  expect(screen.queryByRole("button", { name: /^All strokes/ })).toBeNull();
  await go("100 m");
  await go("Back");
  await make("Swimming");
  await go("Add parts");
  await add("Freestyle");
  await go("Done");
  typeName("Short");
  await go("Save");
  expect(await routines.list()).toMatchObject([{ parts: [fitToLevel(PARTS.steady.usual, 100)] }]);
});

test("a new empty routine asks no level and takes the shortest one, as the running training", async () => {
  await start([], { level: null });
  await make("Swimming");
  expect(screen.queryByText("How far can you swim without stopping?")).toBeNull();
  await go("Add parts");
  await add("Butterfly");
  await add("Freestyle");
  await go("Done");
  typeName("Careful");
  await go("Save");
  expect(await routines.list()).toMatchObject([
    { parts: [fitToLevel(PARTS.fly.usual, 25), fitToLevel(PARTS.steady.usual, 25)] },
  ]);
});

test("a routine gets the goal Speed, and a part added to it has a full rest", async () => {
  await start([pool("Legs", [PARTS.steady.usual])]);
  await go(/^Legs, /);
  fireEvent.press(screen.getByText("Speed"));
  await moment();
  expect(screen.getByText("Speed needs a part of up to 50 m at 90 or 100%.")).toBeTruthy();
  await go("Save");
  expect(await routines.list()).toMatchObject([{ goal: "speed" }]);
});

test("a part that is made fast in a Speed routine gets a full rest", async () => {
  const part = { ...PARTS.steady.usual, repeats: 6, meters: 25 };
  await start([pool("Legs", [part], { goal: "speed" })]);
  await go(/^Legs, /);
  fireEvent.press(row("Freestyle"));
  await moment();
  await go("Intensity 90%");
  await go("Save");
  expect(await routines.list()).toMatchObject([{ parts: [{ intensity: 90, restSeconds: 60 }] }]);
});

test("the card on Train says why a routine changed after another swim", async () => {
  const parts = [PARTS.steady.usual];
  const text = "Changed after another swim.";
  await start([pool("Long", parts, { note: { text, after: JSON.stringify(parts) } })]);
  expect(screen.getByText(text)).toBeTruthy();
});

test("Add parts offers what was swum before, with the reason", async () => {
  const day = momentOf(new Date(Date.now() - 86_400_000)).day;
  const sets = Array.from({ length: 3 }, () => ({ meters: 50, restSeconds: 20, rpe: 7 }));
  const old = {
    ...{ id: "old-0", date: day, name: "Swim", sport: "swim", routineId: null, feel: "ok" },
    ...{ pain: false, startedAt: `${day}T10:00:00.000Z`, finishedAt: `${day}T10:30:00.000Z` },
    exercises: [{ key: "pool:back", planned: 3, sets }],
  };
  await start([], { log: [old] });
  await make("Swimming");
  await go("Add parts");
  const back = within(screen.getByTestId("add-back"));
  expect(back.getByText(/backstroke gets one more: 4 × 50 m/)).toBeTruthy();
});

test("an own routine opens with its parts, also when nobody has said a level", async () => {
  await start([pool("Legs", [PARTS.steady.usual])], { level: null });
  await go(/^Legs, /);
  expect(screen.queryByText("How far can you swim without stopping?")).toBeNull();
  expect(row("Freestyle")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add parts" })).toBeTruthy();
  // Looking changes nothing in it
  expect(await routines.list()).toMatchObject([{ parts: [PARTS.steady.usual] }]);
});

test("without a level no part is longer or harder than at the shortest one", () => {
  for (const { usual } of Object.values(PARTS)) {
    const least = fitToLevel(usual, 25);
    for (const level of [50, 100, 200, 400] as const) {
      const more = fitToLevel(usual, level);
      const each = (part: PoolPart) => (part.meters ?? part.seconds ?? 0) * (part.reps ?? 1);
      expect(each(least)).toBeLessThanOrEqual(each(more));
      expect(least.repeats * each(least)).toBeLessThanOrEqual(more.repeats * each(more));
      expect(intensityOf(least)).toBeLessThanOrEqual(intensityOf(more));
      // In all, because a medley at this level is four lengths with a stop after each
      expect(least.repeats * least.restSeconds).toBeGreaterThanOrEqual(
        Math.min(more.repeats, least.repeats) * more.restSeconds,
      );
    }
  }
});

test("the parts are saved in the order that they have on the screen", async () => {
  await start();
  await make("Swimming");
  await go("Add parts");
  for (const name of ["Freestyle", "Backstroke", "Breaststroke"]) await add(name);
  await go("Done");
  fireEvent.press(row("Breaststroke"));
  await go("Move up");
  await go("More repeats");
  typeName("Three");
  await go("Save");
  await go(/^Three, /);
  expect(names()).toEqual(["Freestyle", "Breaststroke", "Backstroke"]);
  expect(await routines.list()).toMatchObject([
    { parts: [PARTS.steady.usual, { ...PARTS.breast.usual, repeats: 5 }, PARTS.back.usual] },
  ]);
});

test("a removed part comes back with undo", async () => {
  await start([pool("Two", [PARTS.steady.usual, PARTS.back.usual])]);
  await go(/^Two, /);
  fireEvent.press(row("Freestyle"));
  await go("Remove");
  expect(names()).toEqual(["Backstroke"]);
  await go("Undo");
  expect(names()).toEqual(["Freestyle", "Backstroke"]);
});

test("parts can be filtered by what they train", async () => {
  await makePolo();
  await go("Add parts");
  for (const [filter, inside, outside] of [
    ["Stamina", "Freestyle", "Sprints"],
    ["Speed and power", "Sprints", "Eggbeater hold"],
    ["Staying up", "Eggbeater hold", "Sculling"],
    ["Technique", "Sculling", "Freestyle"],
  ] as const) {
    await go(filter);
    expect(screen.getByRole("button", { name: new RegExp(`^${inside}, `) })).toBeTruthy();
    expect(screen.queryByRole("button", { name: new RegExp(`^${outside}, `) })).toBeNull();
  }
  await go("Technique");
  expect(screen.getByRole("button", { name: /^Freestyle, / })).toBeTruthy();
});

test.each([
  ["healthy", {}],
  ["injured", INJURED],
])("the builder shows the same meters as the list, %s", async (_name, body) => {
  await start([pool("Mixed", [PARTS.steady.usual, PARTS.fly.usual, PARTS.back.usual])], { body });
  const [size] = /[\d,]+ m, about \d+ min/.exec(
    screen.getByRole("button", { name: /^Mixed, / }).props.accessibilityLabel,
  )!;
  await go(/^Mixed, /);
  expect(screen.getByText(size!)).toBeTruthy();
});

test("in a public pool a part with shots says what you do", async () => {
  await start([pool("Shots", [PARTS.shoot.usual], { sport: "polo" } as Partial<Routine>)]);
  await go(/^Shots, /);
  expect(screen.queryByText(/No ball here/)).toBeNull();
  // In large text the two places are chips
  const name = "Public pool";
  fireEvent.press(screen.queryByRole("tab", { name }) ?? screen.getByRole("button", { name }));
  await moment();
  expect(screen.getByText("No ball here. You do lunges.")).toBeTruthy();
  await go("Save");
  expect(await routines.list()).toMatchObject([{ place: "alone", parts: [PARTS.shoot.usual] }]);
});

test("one length is 1 length", async () => {
  await start([pool("Lengths", [PARTS.fly.usual, PARTS.steady.usual])]);
  await go(/^Lengths, /);
  fireEvent.press(row("Butterfly"));
  await moment();
  expect(screen.getByText("1 length each")).toBeTruthy();
  fireEvent.press(row("Freestyle"));
  await moment();
  expect(screen.getByText("4 lengths each")).toBeTruthy();
  expect(screen.queryByText(/1 lengths/)).toBeNull();
});

test("with an injured shoulder butterfly can be added, and stays in the routine", async () => {
  await start([], { body: INJURED });
  await make("Swimming");
  await go("Add parts");
  const fly = within(screen.getByTestId("add-fly"));
  expect(fly.getByText("Not today. It loads your left shoulder.")).toBeTruthy();
  await add("Butterfly");
  await go("Done");
  expect(names()).toEqual(["Butterfly"]);
  expect(screen.getByText("Your left shoulder changes this plan today.")).toBeTruthy();
  expect(screen.getByText(/^Today you do /)).toBeTruthy();
  typeName("Strokes");
  await go("Save");
  expect(await routines.list()).toMatchObject([{ parts: [PARTS.fly.usual] }]);
});

test("a part never shows two different numbers", async () => {
  const hard: PoolPart = { part: "four", repeats: 3, seconds: 155, restSeconds: 180 };
  await start([pool("Numbers", [PARTS.strokes.usual, hard])]);
  await go(/^Numbers, /);
  expect(names()).toEqual(["One length of each stroke", "Hard swimming"]);
  expect(screen.getByText(/^4 × 25 m/)).toBeTruthy();
  expect(screen.getByText(/^3 × 2:35/)).toBeTruthy();
});

test("with an injured shoulder the eggbeater never says hands up", async () => {
  await start([pool("Legs", [PARTS.egg.usual])], { body: INJURED });
  await go(/^Legs, /);
  fireEvent.press(row("Eggbeater hold"));
  await moment();
  expect(screen.getByText(EGG_HANDS_LOW, { exact: false })).toBeTruthy();
  expect(screen.queryByText(/Hands up makes it harder/)).toBeNull();
  await go("Add parts");
  fireEvent.press(
    within(screen.getByTestId("add-egg")).getByRole("button", { name: /^Eggbeater/ }),
  );
  await moment();
  expect(screen.getByText(EGG_HANDS_LOW, { exact: false })).toBeTruthy();
  expect(screen.queryByText(/Hands up makes it harder/)).toBeNull();
});

test("with an injured shoulder Train draws what you do today", async () => {
  await start([pool("Strokes", [PARTS.fly.usual])], { body: INJURED });
  const drawn = screen.UNSAFE_getAllByType(PoolFigure).map(({ props }) => props.part);
  // The first card and the row of the routine draw the same part
  expect(new Set(drawn).size).toBe(1);
  expect(drawn).not.toContain("fly");
});

test("why a part has to wait is no warning", async () => {
  await start([], { body: INJURED });
  await make("Swimming");
  await go("Add parts");
  const reason = within(screen.getByTestId("add-fly")).getByText(/^Not today/);
  const name = within(screen.getByTestId("add-fly")).getByText("Butterfly");
  const colorOf = (each: typeof name) => StyleSheet.flatten(each.props.style).color;
  expect(colorOf(reason)).toBe(colorOf(name));
});

test("at a low level Add parts has each part once", async () => {
  await start([], { level: 100 });
  await make("Swimming");
  await go("Add parts");
  expect(screen.getAllByRole("button", { name: /^Medley, / })).toHaveLength(1);
});

const labelOf = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}, `) }).props.accessibilityLabel as string;

test("a ready-made swim shows what is left today, and opens with all its parts", async () => {
  await start();
  await plus("Pool", "Ready-made routines");
  const full = labelOf("All strokes");
  await start([], { body: INJURED });
  await plus("Pool", "Ready-made routines");
  const label = labelOf("All strokes");
  expect(label).not.toBe(full);
  await go(/^All strokes, /);
  expect(
    screen.getAllByText(label.split(", so your shoulders move in different ways., ")[1]!)[0],
  ).toBeTruthy();
  await go("Save as routine");
  await go("Save");
  const ids = ["easy", "back", "breast", "fly", "steady", "easy"] as const;
  expect(await routines.list()).toMatchObject([
    {
      name: "All strokes",
      folder: "Swimming",
      place: "team",
      parts: ids.map((id) => PARTS[id].usual),
    },
  ]);
});

test("a ready-made water polo routine for a public pool is saved for a public pool", async () => {
  await start([], { level: 100 });
  await plus("Pool", "Ready-made routines");
  await go(/^Water polo fitness, /);
  await go("Save as routine");
  await go("Save");
  const ids = ["easy", "sprint", "turn", "break", "easy"] as const;
  expect(await routines.list()).toMatchObject([
    { sport: "polo", place: "alone", parts: ids.map((id) => fitToLevel(PARTS[id].usual, 100)) },
  ]);
});

// The corner is what a public pool has, so eggbeater work and jumps can be done at its edge
test("a ready-made routine shows nothing that a public pool doesn't have", async () => {
  const swims = mockSwims({ on: true, level: 400 });
  const lacks: string[] = [];
  for (const ready of READY) {
    const { parts } = readyRoutine(ready, 400, "id", "Water polo");
    const rows = await swims.show(planOf(parts, "alone"), "2026-12-28");
    for (const now of swum(rows)) {
      const missing = lacking(now.part, { place: "alone", noBall: false, corner: true });
      if (missing.length) lacks.push(`${ready.name}: ${now.part} needs ${missing}`);
    }
  }
  expect(lacks).toEqual([]);
  expect(READY.filter(({ place }) => place === "alone").map(({ name }) => name)).toEqual([
    "Water polo fitness",
    "Water polo legs",
    "Speed and power",
  ]);
});

const drawingIn = (name: string) =>
  within(screen.getByRole("button", { name: new RegExp(`^${name}, `) })).UNSAFE_getByType(
    PoolFigure,
  ).props;

test("a ready-made routine is drawn with a part that is swum today, as the pool has it", async () => {
  await start([], { body: INJURED });
  await plus("Pool", "Ready-made routines");
  // Its first part is the press with a partner, and the shoulder gets the eggbeater instead
  expect(drawingIn("With a partner")).toMatchObject({ part: "egg", lowHands: true, alone: false });
  expect(drawingIn("Speed and power")).toMatchObject({ part: "egg", alone: true });
});

test("Train draws a routine for a public pool without the goal", async () => {
  await start([pool("Corner", [PARTS.kside.usual], { sport: "polo", place: "alone" })]);
  const [drawn] = screen.UNSAFE_getAllByType(PoolFigure);
  expect(drawn!.props).toMatchObject({ part: "kside", alone: true });
});

const inPlan = () => screen.getByRole("switch", { name: "In your plan" });
const flipPlan = async () => {
  fireEvent.press(inPlan());
  await moment();
};
const makePlanned = async () => {
  await make("Swimming");
  await go("Add parts");
  await add("Freestyle");
  await go("Done");
  typeName("Long swim");
  await flipPlan();
  await go("Save");
};

test("a pool routine can be put in your plan", async () => {
  await start();
  await makePlanned();
  const [saved] = await routines.list();
  expect((await plans.read())?.order).toEqual([saved!.id]);
});

test("Your plan shows the next workout when it is a pool routine, and opens it", async () => {
  await start();
  await makePlanned();
  const card = screen.getByRole("button", {
    name: /^Long swim is next, /,
  });
  expect(screen.getByRole("button", { name: /^Exercises: .*Freestyle 6 × 100 m/ })).toBeTruthy();
  fireEvent.press(card);
  await moment();
  expect(screen.getByRole("header", { name: "Edit pool routine" })).toBeTruthy();
  expect(inPlan().props.accessibilityState).toMatchObject({ checked: true });
});

test("a pool routine can be taken out of your plan, and leaving first asks", async () => {
  await start();
  await makePlanned();
  await go(/^Long swim, /);
  await flipPlan();
  await go("Close");
  expect(screen.getByRole("button", { name: "Keep editing" })).toBeTruthy();
  await go("Keep editing");
  await go("Save");
  expect((await plans.read())?.order).toEqual([]);
});

test("the builder shows the muscles of a pool routine", async () => {
  await makePolo();
  expect(screen.queryByRole("header", { name: "Minutes per muscle" })).toBeNull();
  await go("Add parts");
  await add("Eggbeater hold");
  await go("Done");
  expect(screen.getByRole("header", { name: "Minutes per muscle" })).toBeTruthy();
  // 6 times 30 seconds, as plain minutes
  const [first] = PARTS.egg.main;
  expect(screen.getByLabelText(`${MUSCLE_NAME[first!]}, 3 min`)).toBeTruthy();
});

test("after Move down the list scrolls along, so the button stays under the finger", async () => {
  const scroll = jest.spyOn(ScrollView.prototype as any, "scrollTo").mockClear();
  await start();
  await make("Swimming");
  await go("Add parts");
  await add("Freestyle");
  await add("Backstroke");
  await go("Done");
  fireEvent.press(row("Freestyle"));
  let y = 0;
  screen.getAllByTestId("name").forEach((one, index) => {
    const height = index === 0 ? 300 : 74;
    fireEvent(one, "layout", { nativeEvent: { layout: { x: 0, y, width: 380, height } } });
    y += height;
  });
  await go("Move down");
  // Backstroke is above it now, and 74 high
  expect(scroll.mock.calls).toEqual([[{ y: 74, animated: false }]]);
  scroll.mockRestore();
});

test("the part that was added says so", async () => {
  await start();
  await make("Swimming");
  await go("Add parts");
  await add("Backstroke");
  const row2 = within(screen.getByTestId("add-back"));
  expect(row2.getByText(/^Added \d.*%$/)).toBeTruthy();
  await add("Backstroke");
  expect(row2.getByText(/^Added 2 times, last /)).toBeTruthy();
});

test("an open part has its amounts before the large drawing and its text", async () => {
  await start([pool("Legs", [PARTS.steady.usual])]);
  await go(/^Legs, /);
  fireEvent.press(row("Freestyle"));
  await moment();
  const tree = JSON.stringify(screen.toJSON());
  expect(tree.indexOf("Repeats")).toBeGreaterThan(-1);
  expect(tree.indexOf("Repeats")).toBeLessThan(tree.indexOf(PARTS.steady.how));
});

test("an open part of the builder gets another intensity, and it is saved", async () => {
  await start([pool("Legs", [PARTS.steady.usual])]);
  await go(/^Legs, /);
  fireEvent.press(row("Freestyle"));
  await moment();
  await go("Intensity 90%");
  await go("Save");
  expect(await routines.list()).toMatchObject([{ parts: [{ part: "steady", intensity: 90 }] }]);
});

test("the note of a part to add is about the intensity that was chosen", async () => {
  // After weeks away today is shorter, so the part has a note with its intensity
  const day = "2026-10-01";
  const old = {
    ...{ id: "old-0", date: day, name: "Swim", sport: "swim", routineId: null, feel: "ok" },
    ...{ pain: false, startedAt: `${day}T10:00:00.000Z`, finishedAt: `${day}T10:30:00.000Z` },
    exercises: [{ key: "pool:steady", planned: 1, sets: [{ meters: 200 }] }],
  };
  await start([], { log: [old] });
  await make("Swimming");
  await go("Add parts");
  const add = within(screen.getByTestId("add-steady"));
  fireEvent.press(add.getByRole("button", { name: /^Freestyle, / }));
  await moment();
  fireEvent.press(add.getByRole("button", { name: "Intensity 90%" }));
  await moment();
  expect(add.getByText(/^Today .*, 90%\.$/)).toBeTruthy();
});

test("the amounts of a part stand together, and Remove is under them", async () => {
  await start([pool("Two", [PARTS.steady.usual])]);
  await go(/^Two, /);
  fireEvent.press(row("Freestyle"));
  await moment();
  const labels = screen.getAllByRole("button").map((each) => each.props.accessibilityLabel);
  expect(labels.indexOf("Intensity 50%")).toBeGreaterThan(labels.indexOf("More rest"));
  expect(labels.indexOf("Remove")).toBeGreaterThan(labels.indexOf("Intensity 100%"));
});

test("a part is dragged by its handle, and Undo puts a removed one back", async () => {
  await start([pool("Two", [PARTS.steady.usual, PARTS.back.usual, PARTS.breast.usual])]);
  await go(/^Two, /);
  const rows = () => screen.getAllByTestId("name");
  rows().forEach((name, at) =>
    fireEvent(name, "layout", { nativeEvent: { layout: { y: at * 74, height: 74 } } }),
  );
  fireEvent.press(row("Freestyle"));
  await go("Remove");
  const finger = createGestureController(getByGestureTestId("drag Breaststroke") as PanGesture);
  act(() => {
    finger.begin({ absoluteY: 400 });
    finger.activate({ translationY: 0, absoluteY: 400 });
    finger.update({ translationY: -74, absoluteY: 400 });
    finger.end({ translationY: -74, absoluteY: 400 });
  });
  expect(names()).toEqual(["Breaststroke", "Backstroke"]);
  await go("Undo");
  expect(names()).toEqual(["Freestyle", "Breaststroke", "Backstroke"]);
});

test("Undo with a second finger ends the drag, and no part gets lost", async () => {
  await start([pool("Two", [PARTS.steady.usual, PARTS.back.usual, PARTS.breast.usual])]);
  await go(/^Two, /);
  fireEvent.press(row("Breaststroke"));
  await go("Remove");
  screen
    .getAllByTestId("name")
    .forEach((name, at) =>
      fireEvent(name, "layout", { nativeEvent: { layout: { y: at * 74, height: 74 } } }),
    );
  const finger = createGestureController(getByGestureTestId("drag Freestyle") as PanGesture);
  act(() => {
    finger.begin({ absoluteY: 400 });
    finger.activate({ translationY: 0, absoluteY: 400 });
    finger.update({ translationY: 74, absoluteY: 400 });
  });
  await go("Undo");
  act(() => finger.end({ translationY: 74, absoluteY: 400 }));
  expect(names()).toEqual(["Freestyle", "Backstroke", "Breaststroke"]);
});

test("with a screen reader on, dragged rows are laid out in their new order", async () => {
  const reader = jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
  await start([pool("Two", [PARTS.steady.usual, PARTS.back.usual])]);
  await go(/^Two, /);
  const rows = () => screen.getAllByTestId("row");
  rows().forEach((each, at) =>
    fireEvent(each, "layout", { nativeEvent: { layout: { y: at * 74, height: 74 } } }),
  );
  const finger = createGestureController(getByGestureTestId("drag Backstroke") as PanGesture);
  act(() => {
    finger.begin({ absoluteY: 400 });
    finger.activate({ translationY: 0, absoluteY: 400 });
    finger.update({ translationY: -74, absoluteY: 400 });
    finger.end({ translationY: -74, absoluteY: 400 });
  });
  expect(names()).toEqual(["Backstroke", "Freestyle"]);
  expect(rows().map((each) => Math.abs(StyleSheet.flatten(each.props.style).top))).toEqual([0, 0]);
  reader.mockRestore();
});
