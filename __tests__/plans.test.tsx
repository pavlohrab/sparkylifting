import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { MUSCLE_NAME } from "../src/catalog/labels";
import { byId, type Muscle } from "../src/catalog/types";
import type { Body } from "../src/core/body";
import { READY, readyRoutine } from "../src/core/poolReady";
import { Plans } from "../src/screens/Plans";
import { Train } from "../src/screens/Train";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockBody } from "../src/services/mockBody";
import { mockPlan } from "../src/services/mockPlan";
import type { PlanServices } from "../src/services/planTypes";
import { READY_PLANS } from "../src/services/planTypes";
import type { RoutineServices } from "../src/services/routinesTypes";
import { mockStore } from "../src/services/store/mockStore";
import { drawScreen, moment } from "./helpers/drawScreen";
import { openPlus } from "./helpers/plus";

import { Ready } from "../src/screens/Ready";
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const injured = (area: "hip" | "shoulder"): Partial<Body> => ({
  injuries: [
    {
      id: "injury-1",
      area,
      side: "left",
      cleared: null,
      from: { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" },
      to: null,
    },
  ],
});

let plan: PlanServices;
let routines: RoutineServices;
const draw = async (body?: Partial<Body>, old?: string) => {
  const store = mockStore();
  plan = mockPlan({}, store);
  routines = liveRoutines(store);
  if (old)
    await plan.use(
      READY_PLANS.find(({ id }) => id === old)!,
      "2026-12-01",
    );
  const others = { Plans, Ready, Builder: () => <Text>Builder is open</Text> };
  drawScreen(Train, others, { plan, routines, body: mockBody(body) });
  await moment();
};
const go = async (name: string | RegExp) => {
  fireEvent.press(screen.queryByRole("tab", { name }) ?? screen.getByRole("button", { name }));
  await moment();
};
const openPlans = async () => {
  await openPlus();
  await go("Ready-made routines");
};
const under = (...muscles: Muscle[]) =>
  `Fewer than 4 sets a week: ${muscles.map((each) => MUSCLE_NAME[each].toLowerCase()).join(", ")}.`;
const FULL_BODY = /^Full body, 3 days/;

test("a ready plan shows its counted sets and the muscles under 4 before it is used", async () => {
  await draw();
  await openPlans();
  await go(FULL_BODY);
  expect(screen.getByRole("header", { name: "Sets a week" })).toBeTruthy();
  expect(screen.getByLabelText(`${MUSCLE_NAME.chest}, 9 sets`)).toBeTruthy();
  expect(screen.getByText(under("side-delts", "rear-delts"))).toBeTruthy();
});

const before = (first: string, second: string) => {
  const all = JSON.stringify(screen.toJSON());
  return all.indexOf(first) >= 0 && all.indexOf(first) < all.indexOf(second);
};

test("the exercises of a ready plan, and of your own, come before the sets a week", async () => {
  const first = byId(
    READY_PLANS.find(({ id }) => id === "full_body_3")!.routines[0]!.exercises[0]!.id,
  )!.name;
  await draw();
  await openPlans();
  await go(FULL_BODY);
  expect(before(first, "Sets a week")).toBe(true);
  await go("Use this plan");
  await go(/^Your plan/);
  expect(screen.getByRole("header", { name: "Full body A" })).toBeTruthy();
  expect(before(first, "Sets a week")).toBe(true);
});

test("Use this plan shows its first workout on Train, and the card opens it", async () => {
  await draw();
  await openPlans();
  await go(FULL_BODY);
  await go("Use this plan");
  expect(screen.getByRole("header", { name: "Full body A is next" })).toBeTruthy();
  await go(/^Full body A is next/);
  expect(screen.getByText("Builder is open")).toBeTruthy();
});

test("Undo brings the old plan back", async () => {
  await draw(undefined, "linear_5x5");
  expect(screen.getByRole("header", { name: "Workout A is next" })).toBeTruthy();
  await go(/^Your plan/);
  await go(FULL_BODY);
  await go("Use this plan");
  expect(screen.getByRole("header", { name: "Full body A is next" })).toBeTruthy();
  await go("Undo");
  expect(screen.getByRole("header", { name: "Workout A is next" })).toBeTruthy();
  expect(screen.queryByRole("header", { name: "Full body" })).toBeNull();
});

test("Undo while Your plan is open shows the old plan there, and keeps it", async () => {
  await draw(undefined, "linear_5x5");
  await go(/^Your plan/);
  await go(FULL_BODY);
  await go("Use this plan");
  await go(/^Your plan/);
  await go("Undo");
  await go("More days a week");
  await go("Back");
  expect(screen.getByRole("header", { name: "Workout A is next" })).toBeTruthy();
});

test("Undo says that a plan you changed stays", async () => {
  await draw(undefined, "linear_5x5");
  await go(/^Your plan/);
  await go(FULL_BODY);
  await go("Use this plan");
  await go(/^Your plan/);
  await go("More days a week");
  await go("Undo");
  expect(screen.getByText("You changed this plan, so it stays.")).toBeTruthy();
});

test("Use a ready-made plan shows the ready-made plans, also when you have one", async () => {
  await draw(undefined, "linear_5x5");
  await openPlans();
  expect(screen.getByRole("header", { name: "Ready-made routines" })).toBeTruthy();
  expect(screen.queryByText("Days a week")).toBeNull();
});

test("Train without a routine opens the ready-made plans", async () => {
  await draw();
  await go("Ready-made routines");
  expect(screen.getByRole("header", { name: "Ready-made routines" })).toBeTruthy();
});

test("the days a week of your plan change the counted sets", async () => {
  await draw(undefined, "full_body_3");
  await go(/^Your plan/);
  expect(screen.getByText(under("side-delts", "rear-delts"))).toBeTruthy();
  await go("More days a week");
  expect(screen.getByLabelText(`${MUSCLE_NAME.chest}, 12 sets`)).toBeTruthy();
  expect(screen.getByText(under("rear-delts"))).toBeTruthy();
  expect((await plan.read())?.daysPerWeek).toBe(4);
});

test("with an injury a plan says what it leaves out, and so does the next workout", async () => {
  await draw(injured("shoulder"));
  await openPlans();
  await go(FULL_BODY);
  expect(
    screen.getByText(/^While you are injured, we leave out Dumbbell Seated Shoulder Press\.$/),
  ).toBeTruthy();
  await go("Use this plan");
  expect(screen.getAllByText("Not today").length).toBeGreaterThan(0);
});

test("Your plan names two hard days in a row", async () => {
  await draw(undefined, "full_body_3");
  const { order, ...rest } = (await plan.read())!;
  const weekday = { [order[0]!]: 1, [order[1]!]: 2 };
  await plan.write({ ...rest, order, mode: "fixed", weekday });
  await moment();
  await go(/^Your plan/);
  expect(screen.getByRole("header", { name: "Two days in a row" })).toBeTruthy();
  expect(
    screen.getByText(
      /^Full body A on Monday and Full body B on Tuesday both work your .+\. A day between them is better\.$/,
    ),
  ).toBeTruthy();
  expect(screen.getByText("How you feel counts more than this rule.")).toBeTruthy();
});

test("with swimming off, two days in a row leaves the pool routines out", async () => {
  await draw(undefined, "full_body_3");
  const { order: lifts } = (await plan.read())!;
  const ready = READY.find(({ name }) => name === "Water polo fitness")!;
  const ids = ["polo-1", "polo-2"];
  for (const id of ids) await routines.save(readyRoutine(ready, 400, id, ""));
  const weekday = { "polo-1": 1, "polo-2": 2, [lifts[0]!]: 4 };
  await plan.write({
    start: "2026-12-01",
    order: [...ids, lifts[0]!],
    daysPerWeek: 2,
    mode: "fixed",
    weekday,
  });
  await moment();
  await go(/^Your plan/);
  expect(screen.getByRole("header", { name: "Sets a week" })).toBeTruthy();
  expect(screen.queryByRole("header", { name: "Two days in a row" })).toBeNull();
});
