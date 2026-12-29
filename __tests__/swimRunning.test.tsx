import { act, fireEvent, screen } from "@testing-library/react-native";
import { PARTS } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import type { PoolRoutine } from "../src/core/routineTypes";
import { Swim } from "../src/screens/Swim";
import { partsText } from "../src/screens/useSwim";
import type { BodyServices } from "../src/services/bodyTypes";
import { mockBody } from "../src/services/mockBody";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { SwimServices } from "../src/services/swimsTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { momentOf } from "../src/core/body";
import { drawScreen, moment } from "./helpers/drawScreen";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const part = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});
const swimOf = (parts: PoolPart[]): PoolRoutine => ({
  ...{ id: "s1", name: "Evening", folder: null, sport: "swim", place: "team", parts },
});
const now = () => ({ day: momentOf(new Date()).day, at: new Date().toISOString() });
const today = () => now().day;

let store: ReturnType<typeof mockStore>;
let body: BodyServices;
let workout: WorkoutServices;
let swims: SwimServices;

beforeEach(async () => {
  store = mockStore();
  body = mockBody();
  workout = mockWorkout(store, body);
  swims = mockSwims({ on: true, level: 400 }, store, body, workout);
});

async function started(parts: PoolPart[]) {
  const routine = swimOf(parts);
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  expect(await swims.start(routine, today(), false)).toEqual({ state: "started" });
  return routine;
}
const draw = async () => {
  drawScreen(Swim, {}, { swims, body, workout });
  await moment();
};
const press = async (name: string | RegExp, at = 0) => {
  fireEvent.press(screen.getAllByRole("button", { name })[at]!);
  await moment();
};
const has = (text: string | RegExp) => screen.queryAllByText(text).length > 0;
const cards = async () => (await swims.running(today()))!;
const doneRepeats = () => workout.running()!.pool!.done[0]?.repeats ?? 0;
const finish = () => swims.finish({ feel: "ok", hurt: "no", repeat: [] }, today());
const saved = async () => (await store.list<{ exercises: { sets: unknown[] }[] }>("workout"))[0]!;

test("minus, minus, plus, plus on a part of 2 counts what is done", async () => {
  await started([part("steady", { repeats: 2, meters: 50 })]);
  await draw();
  expect(has("0 of 2")).toBe(true);
  for (const [name, count] of [
    ["Less done", 0],
    ["Less done", 0],
    ["More done", 1],
    ["More done", 2],
  ] as const) {
    await press(name);
    expect(doneRepeats()).toBe(count);
    expect(has(`${count} of 2`)).toBe(true);
  }
});

test("a part with some repeats done stays the open one until a later part is ticked", async () => {
  await started([
    part("steady", { repeats: 2, meters: 50 }),
    part("back", { repeats: 2, meters: 50 }),
  ]);
  await draw();
  const drawn = () => screen.queryAllByTestId("next-part").length;
  await press("More done");
  expect(drawn()).toBe(1);
  expect(screen.getByTestId("next-part")).toHaveProp("accessibilityLabel", "Steady freestyle");
  await press("More done", 1);
  expect(screen.getByTestId("next-part")).toHaveProp("accessibilityLabel", "Backstroke");
});

test("an extra repeat of a part of 1 survives a new app and is saved", async () => {
  await started([part("steady", { repeats: 1, meters: 50 })]);
  await draw();
  await press("More done");
  await press("More done");
  expect(has("2 of 2")).toBe(true);
  // A new app reads the same store
  workout = mockWorkout(store, body);
  await workout.resume();
  swims = mockSwims({ on: true, level: 400 }, store, body, workout);
  const [card] = await cards();
  expect(card).toMatchObject({ ticked: 2, of: 2 });
  expect(partsText([card!])).toBe("1 of 1 parts");
  await finish();
  expect((await saved()).exercises[0]!.sets).toHaveLength(2);
});

test("an extra repeat taken back leaves the part as it was, and open", async () => {
  await started([part("steady", { repeats: 2, meters: 50 })]);
  await swims.tick(0, 2, today());
  await swims.tick(0, 3, today());
  await swims.tick(0, 0, today());
  expect((await cards())[0]).toMatchObject({ ticked: 0, of: 2 });
  expect((await cards())[0]!.closed).toBeUndefined();
});

test("an injured shoulder gets no extra repeat", async () => {
  await body.addInjury({ area: "shoulder", side: "left", cleared: null, from: now() });
  await started([part("easy", { repeats: 2, meters: 25 })]);
  await swims.tick(0, 2, today());
  await swims.tick(0, 3, today());
  expect((await cards())[0]).toMatchObject({ ticked: 2, of: 2 });
});

test("an empty pool training is named Pool, and its parts are added, changed and removed", async () => {
  expect(await swims.startEmpty(today())).toEqual({ state: "started" });
  expect(workout.running()).toMatchObject({ routineId: null, session: { name: "Pool" } });
  await draw();
  await press("Add part");
  await press("Add Steady freestyle");
  await press("Done");
  expect(has("6 × 100 m")).toBe(true);
  expect(has("0 of 6")).toBe(true);
  await press("Change");
  await press("Less repeats");
  await press("More rest");
  expect(workout.running()!.pool!.parts[0]).toMatchObject({ repeats: 5, restSeconds: 25 });
  await press("Remove");
  expect(has("Steady freestyle removed.")).toBe(true);
  expect(has("0 of 5")).toBe(false);
  await press("Undo");
  expect(has("0 of 5")).toBe(true);
});

test("an added part goes through the injury of a left shoulder", async () => {
  await body.addInjury({ area: "shoulder", side: "left", cleared: null, from: now() });
  await swims.startEmpty(today());
  await swims.addPart(part("fly"));
  const [card] = await cards();
  expect(card!.now?.part).not.toBe("fly");
  expect(card!.why).toMatch(/shoulder/);
});

test("a training with a water polo part is saved as water polo, and no routine is made", async () => {
  await swims.startEmpty(today());
  await swims.addPart(part("easy"));
  await swims.addPart(part("egg"));
  await swims.tick(1, 6, today());
  await finish();
  expect(await saved()).toMatchObject({ name: "Pool", sport: "polo", routineId: null });
  expect(await store.list("routine")).toEqual([]);
});

test("nothing ticked: the empty training can be discarded", async () => {
  await swims.startEmpty(today());
  await act(() => workout.discard());
  expect(workout.running()).toBeNull();
});

test("a part added to a routine stays out of the routine", async () => {
  const routine = await started([part("steady", { repeats: 2, meters: 50 })]);
  await swims.addPart(part("back"));
  await swims.tick(0, 2, today());
  await swims.tick(1, 4, today());
  await finish();
  const [after] = await store.list<PoolRoutine>("routine");
  expect(after!.parts.map((each) => each.part)).toEqual(routine.parts.map((each) => each.part));
});

test("quick taps on plus and minus all count, and never add a repeat by accident", async () => {
  await started([part("steady", { repeats: 3, meters: 50 })]);
  await draw();
  const tap = async (...names: string[]) => {
    const buttons = names.map((name) => screen.getByRole("button", { name }));
    for (const button of buttons) fireEvent.press(button);
    await moment();
  };
  await tap("More done", "More done");
  expect(doneRepeats()).toBe(2);
  await tap("More done", "Less done");
  expect(doneRepeats()).toBe(2);
  await tap("More done", "More done");
  expect(doneRepeats()).toBe(3);
});

test("a part that was ticked by mistake and then removed is gone", async () => {
  await swims.startEmpty(today());
  await swims.addPart(part("egg"));
  await swims.addPart(part("steady", { repeats: 2, meters: 50 }));
  await swims.tick(0, 2, today());
  await swims.tick(0, 0, today());
  await swims.removePart(0);
  await swims.tick(1, 2, today());
  await finish();
  expect((await saved()).exercises).toHaveLength(1);
  expect(await saved()).toMatchObject({ sport: "swim" });
});

test("a pain makes the routine lighter, also after a part was removed", async () => {
  await started([
    part("steady", { repeats: 4, meters: 50 }),
    part("back", { repeats: 4, meters: 50 }),
  ]);
  await swims.removePart(1);
  await swims.tick(0, 4, today());
  await swims.finish({ feel: "ok", hurt: [{ key: null, area: "knee" }], repeat: [] }, today());
  const [after] = await store.list<PoolRoutine>("routine");
  expect(after!.parts.map(({ repeats }) => repeats)).toEqual([2, 2]);
});
