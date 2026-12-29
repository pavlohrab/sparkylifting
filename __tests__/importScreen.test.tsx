import { fireEvent, screen } from "@testing-library/react-native";
import { Clipboard } from "react-native";
import { byId } from "../src/catalog/types";
import type { Body } from "../src/core/body";
import { routineExercise, type Routine } from "../src/core/routineTypes";
import { ImportPlan } from "../src/screens/ImportPlan";
import { Settings } from "../src/screens/Settings";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import { mockSwims } from "../src/services/mockSwims";
import type { PlanServices } from "../src/services/planTypes";
import type { RoutineServices } from "../src/services/routinesTypes";
import { mockStore } from "../src/services/store/mockStore";
import type { SwimServices } from "../src/services/swimsTypes";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));
jest.mock("react-native/Libraries/Components/Clipboard/Clipboard", () => ({
  __esModule: true,
  default: { setString: jest.fn() },
}));
const copy = () => jest.mocked(Clipboard.setString);

const injured: Partial<Body> = {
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
const old: Routine = {
  id: "old",
  name: "Old day",
  folder: null,
  sport: "lift",
  exercises: [routineExercise(byId("plank")!)],
};

const file = (exercises: [string, string][]) =>
  JSON.stringify({
    format: "sparkyfitness.workout-program",
    version: 1,
    exercises: exercises.map(([key, sourceId]) => ({
      key,
      name: key,
      source: "sparkylifting",
      sourceId,
    })),
    presets: exercises.map(([key]) => ({
      key: `r-${key}`,
      name: `Day of ${key}`,
      exercises: [{ exercise: key, sets: [{ setNumber: 1, reps: 8, distance: 0.025 }] }],
    })),
    plan: {
      name: "Winter",
      description: "Rest on Sunday.",
      scheduleType: "weekly",
      sessions: exercises.map(([key], i) => ({ dayOfWeek: i + 1, preset: `r-${key}` })),
    },
  });
// With one exercise that we don't know next to one that we know
const gym = (() => {
  const made = JSON.parse(
    file([
      ["press", "barbell-overhead-press"],
      ["row", "cable-seated-row"],
    ]),
  );
  made.exercises.push({ key: "nothing", name: "nothing" });
  made.presets[1].exercises.push({ exercise: "nothing", sets: [] });
  return JSON.stringify(made);
})();

let plan: PlanServices;
let routines: RoutineServices;
let swimming: SwimServices;
const draw = async (body?: Partial<Body>) => {
  const store = mockStore();
  plan = mockPlan({}, store);
  routines = liveRoutines(store);
  swimming = mockSwims();
  await routines.save(old);
  await plan.write({
    start: "2026-12-01",
    order: ["old"],
    daysPerWeek: 1,
    mode: "in-order",
    weekday: {},
  });
  drawScreen(Settings, { ImportPlan }, { plan, routines, swims: swimming, body: mockBody(body) });
  await moment();
  await go("Import a plan");
};
const go = async (name: string | RegExp) => {
  fireEvent.press(screen.getByRole("button", { name }));
  await moment();
};
const type = (label: string, text: string) =>
  fireEvent.changeText(screen.getByLabelText(label), text);
const check = async (text: string) => {
  type("Paste the plan", text);
  await go("Check the plan");
};

beforeEach(() => copy().mockClear());

test("About me can be changed, and nothing is copied before Copy", async () => {
  await draw(injured);
  const about = screen.getByLabelText("About me");
  expect(about.props.value).toContain("Injury: left shoulder.");
  expect(about.props.value).toContain("Routines now: Old day.");
  type("About me", "Only this.");
  expect(copy()).not.toHaveBeenCalled();
  await go("Copy the instructions");
  const [[copied]] = copy().mock.calls as [[string]];
  expect(copied).toContain("Only this.");
  expect(copied).not.toContain("left shoulder");
});

test("Copy my plan copies your plan as a file", async () => {
  await draw();
  await go("Copy my plan");
  const [[copied]] = copy().mock.calls as [[string]];
  expect(JSON.parse(copied).presets[0].name).toBe("Old day");
});

test("a text that is no plan stays, with what to do under it", async () => {
  await draw();
  await check("hello");
  expect(screen.getByText(/Copy everything from the first/)).toBeTruthy();
  expect(screen.getByLabelText("Paste the plan").props.value).toBe("hello");
});

test("the preview shows the days, the note, what is left out and what loads an injury", async () => {
  await draw(injured);
  await check(gym);
  expect(screen.getByRole("header", { name: "Day of press" })).toBeTruthy();
  expect(screen.getByText("Monday")).toBeTruthy();
  expect(screen.getByText("Tuesday")).toBeTruthy();
  expect(screen.getByText("Rest on Sunday.")).toBeTruthy();
  expect(screen.getByText("We don’t know “nothing”, so we leave it out.")).toBeTruthy();
  expect(screen.getAllByText("Not today. It loads your left shoulder.")).toHaveLength(1);
  expect(screen.getByText(/This replaces your plan/)).toBeTruthy();
  expect(await routines.list()).toHaveLength(1);
});

test("Use this plan keeps the old routines, and Undo brings the old plan back", async () => {
  await draw();
  await check(gym);
  await go("Use this plan");
  expect((await routines.list()).map(({ name }) => name).sort()).toEqual([
    "Day of press",
    "Day of row",
    "Old day",
  ]);
  expect((await plan.read())?.order).toHaveLength(2);
  expect(screen.getByText("Winter is your plan now.")).toBeTruthy();
  await go("Undo");
  expect((await plan.read())?.order).toEqual(["old"]);
});

test("a swim in the file asks how far you can swim before it is used", async () => {
  await draw();
  await check(file([["easy", "pool:easy"]]));
  expect(screen.getByRole("button", { name: "Use this plan" })).toBeDisabled();
  await go("100 m");
  await go("Use this plan");
  expect((await swimming.settings()).level).toBe(100);
  expect((await plan.read())?.order).toHaveLength(1);
});

test("the swim question stands above the routines", async () => {
  await draw();
  await check(file([["easy", "pool:easy"]]));
  expect(screen.getAllByRole("header").map(({ props }) => props.children)).toEqual([
    "Winter",
    "How far can you swim without stopping?",
    "Day of easy",
  ]);
});

test("a dose of jumps reads as it does in a swim", async () => {
  await draw();
  await check(file([["jump", "pool:jump"]]));
  expect(screen.getByText("8 jumps, 90%")).toBeTruthy();
});

test("the check says the days a week when they change", async () => {
  await draw();
  await check(gym);
  expect(screen.getByText("This replaces your plan. It has 2 days a week, not 1.")).toBeTruthy();
});

test("it says where a plan comes from", async () => {
  await draw();
  expect(screen.getByText(/an AI chat such as ChatGPT or Claude/)).toBeTruthy();
});

test("a plan with fixed days counts them, and not a number that says otherwise", async () => {
  await draw();
  const wrong = JSON.parse(gym);
  wrong.plan.daysPerWeek = 5;
  await check(JSON.stringify(wrong));
  expect(screen.getByText("This replaces your plan. It has 2 days a week, not 1.")).toBeTruthy();
});
