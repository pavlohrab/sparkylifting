import { momentOf } from "../src/core/body";
import { PARTS } from "../src/core/poolParts";
import type { RowChange } from "../src/core/poolRows";
import type { PoolPart } from "../src/core/poolTypes";
import type { PoolRoutine } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { mockBody } from "../src/services/mockBody";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const now = () => momentOf(new Date());
const today = now().day;

async function started(...parts: PoolPart[]) {
  const store = mockStore();
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const swims = mockSwims({ on: true, level: 400 }, store, body, workout);
  const routine: PoolRoutine = {
    ...{ id: "s1", name: "Evening", folder: null, sport: "swim", place: "team", parts },
  };
  await swims.start(routine, today, false);
  return {
    ...{ swims, body, workout, store },
    card: async () => (await swims.running(today))![0]!,
    change: (what: RowChange) => swims.changeRows(0, what, today),
    hurt: (area: "shoulder" | "knee") =>
      body.addInjury({ area, side: "left", cleared: null, from: now() }),
  };
}
type Key = "meters" | "seconds" | "reps" | "intensity";
const value = (at: number, key: Key, to: number): RowChange => ({
  ...{ kind: "value", at, key, value: to, also: [] },
});
const steady = (repeats: number, meters: number) => ({ ...PARTS.steady.usual, repeats, meters });
const metersIn = (rows: { part: PoolPart }[]) =>
  rows.reduce((sum, { part }) => sum + (part.meters ?? 0), 0);

test("Undo of a removed set keeps what was ticked and typed since", async () => {
  const { card, change, swims, workout } = await started(steady(3, 50));
  await change({ kind: "tick", at: 0 });
  const { undo } = await change({ kind: "remove", at: 0 });
  await change({ kind: "tick", at: 0 });
  await change(value(1, "meters", 100));
  await undo();
  expect((await card()).rows.map((r) => [r.done, r.part.meters])).toEqual([
    [true, 50],
    [true, 50],
    [false, 100],
  ]);
  expect(workout.running()!.pool!.done[0]!.repeats).toBe(2);
  await swims.finish({ feel: "ok", hurt: "no", repeat: [] }, today);
});

test("a longer pool in the middle of a training doesn't double the meters", async () => {
  const { card, change, swims } = await started(steady(8, 25));
  await change(value(0, "intensity", 80));
  await swims.set({ poolMeters: 50 });
  expect(metersIn((await card()).rows)).toBeLessThanOrEqual(200);
});

test("what comes in place of a part with typed numbers keeps none that it doesn't have", async () => {
  const { card, change, hurt } = await started(steady(3, 100));
  await change(value(1, "meters", 200));
  await hurt("shoulder");
  const { now: part, rows } = await card();
  for (const row of rows) {
    expect(Object.keys(row.part).sort()).toEqual(Object.keys({ ...part, intensity: 50 }).sort());
    expect(row.part.meters ?? 0).toBeLessThanOrEqual(part?.meters ?? 0);
  }
});

test("with an injury a done row gets no higher than what it was ticked with", async () => {
  const { card, change, hurt } = await started(steady(2, 100));
  await change(value(1, "meters", 50));
  await change({ kind: "tick", at: 0 });
  await change({ kind: "tick", at: 1 });
  await hurt("knee");
  await change(value(1, "meters", 200));
  await change(value(1, "intensity", 100));
  await change(value(0, "meters", 25));
  await change(value(0, "meters", 400));
  expect((await card()).rows.map((r) => [r.part.meters, r.part.intensity])).toEqual([
    [100, 70],
    [50, 70],
  ]);
});

test("with an injury two quick taps on Add set never give more than today allows", async () => {
  const { card, change, hurt, swims, workout } = await started(steady(2, 100));
  await hurt("shoulder");
  for (let i = 0; i < 12; i++) await change({ kind: "add" });
  const { rows, of, now: part, canAddRow } = await card();
  expect(canAddRow).toBe(false);
  expect(rows.length).toBe(part ? of : 0);
  await change(value(0, "intensity", 100));
  await change(value(0, "meters", 3000));
  const [first] = (await card()).rows;
  expect(first!.part.intensity ?? 70).toBeLessThanOrEqual(part!.intensity ?? 70);
  // As for a routine with these numbers
  const plan = workout.running()!.pool!;
  const [asked] = await swims.show({ ...plan, parts: [steady(rows.length, 3000)] }, today);
  expect(first!.part.meters ?? 0).toBeLessThanOrEqual(asked!.now?.meters ?? 0);
});

test("a running training of 0.2.0 with a corrected part opens as it was, and is saved as said", async () => {
  const { card, change, swims, store, workout } = await started(steady(4, 100));
  await swims.tick(0, 3, today);
  await swims.correctPart(0, (part) => ({ ...part, meters: 75, intensity: 90 }), today);
  expect(workout.running()!.pool!.sets).toBeUndefined();
  expect((await card()).rows.map((r) => [r.done, r.part.meters])).toEqual([
    [true, 75],
    [true, 75],
    [true, 75],
  ]);
  await change(value(2, "meters", 50));
  await swims.setTime(0, 300);
  await swims.finish({ feel: "ok", hurt: "no", repeat: [], minutes: 3 }, today);
  const [saved] = await store.list<WorkoutRecord>("workout");
  expect(saved!.exercises[0]!.sets.map((set) => [set.meters, set.rpe])).toEqual([
    [75, 9],
    [75, 9],
    [50, 9],
  ]);
  // The time at Finish was corrected, and that one counts
  expect(Date.parse(saved!.finishedAt) - Date.parse(saved!.startedAt)).toBe(180_000);
  expect(saved!.exercises[0]!.seconds).toBe(300);
});

test("sets that today doesn't give are not stored, and a part has at most 99 sets and 600 minutes", async () => {
  const held = await started(steady(2, 100));
  await held.hurt("shoulder");
  for (let i = 0; i < 12; i++) await held.change({ kind: "add" });
  const { of } = await held.card();
  expect(held.workout.running()!.pool!.sets?.[0]?.rows.length ?? of).toBe(of);

  const free = await started(steady(98, 25));
  await free.change({ kind: "add" });
  await free.change({ kind: "add" });
  await free.swims.setTime(0, 1000 * 60);
  const card = await free.card();
  expect([card.rows.length, card.canAddRow, card.time]).toEqual([99, false, 36_000]);
});
