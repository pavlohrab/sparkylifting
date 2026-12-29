import { byId } from "../src/catalog/types";
import type { Injury } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import type { TargetSet } from "../src/core/targetTypes";
import { findOne } from "../src/core/review";
import type { DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const OWN = "2026-12-20";
const FREE = "2026-12-23";
const BENCH = "barbell-bench-press";

const lift = (changes: Partial<RoutineExercise>): RoutineExercise => ({
  ...routineExercise(byId(BENCH)!),
  ...changes,
});
const routineOf = (e: RoutineExercise, id = "r1"): Routine => ({
  ...{ id, name: id, folder: null, sport: "lift", exercises: [e] },
});
const heavy = lift({ sets: 5, repsMin: 5, repsMax: 5 });
const light = lift({ sets: 3, repsMin: 8, repsMax: 12 });

const at = (kg: number, ...reps: number[]): TargetSet[] =>
  reps.map((count) => ({ kg, reps: count, seconds: null }));
const times = (n: number, kg: number, reps: number) => at(kg, ...Array<number>(n).fill(reps));
const done = (set: TargetSet): DoneSet => ({
  ...set,
  ...{ warmup: false, setType: null, meters: null, restSeconds: null },
  ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
});

type Parts = {
  routineId?: string | null;
  feel?: WorkoutRecord["feel"];
  from?: "hevy";
  hurt?: boolean;
};
function workout(date: string, sets: TargetSet[], parts: Parts = {}): WorkoutRecord {
  const { routineId = "r1", feel = "ok", from, hurt = false } = parts;
  const asked = from ? null : sets;
  return {
    ...{ id: `${date} ${routineId}`, date, name: "w", sport: "lift", routineId, feel },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    ...(from && { from }),
    pain: false,
    exercises: [
      {
        ...{ entryId: date, key: BENCH, name: "Bench press", supersetGroup: null },
        ...{ state: null, program: false, planned: sets.length, asked, full: asked },
        pain: hurt ? { after: sets.length, bar: [] } : null,
        sets: sets.map(done),
      },
    ],
  };
}
const free = (sets: TargetSet[], parts: Parts = {}, date = FREE) =>
  workout(date, sets, { routineId: null, ...parts });
const ownHeavy = workout(OWN, times(5, 100, 5));

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

const shoulder: Injury = {
  ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
  ...{ from: { day: "2026-12-26", at: "2026-12-26T20:00:00.000Z" }, to: null },
};

async function target(workouts: WorkoutRecord[], e = heavy, injury?: Injury) {
  await store.write([
    ...workouts.map((value) => ({ kind: "workout" as const, id: value.id, value })),
    ...(injury ? [{ kind: "injury" as const, id: injury.id, value: injury }] : []),
  ]);
  const service = liveWorkout(store, liveBody(store, mockExercises()));
  const view = await service.prepare(routineOf(e), TODAY, []);
  return view.targets[BENCH]!;
}
const kgs = (sets: TargetSet[]) => sets.map(({ kg }) => kg);
const heaviest = (sets: TargetSet[]) => Math.max(...kgs(sets));

describe("work outside a routine counts for it", () => {
  it.each([
    ["an empty workout", free(times(3, 102.5, 5))],
    ["an imported one", free(times(3, 102.5, 5), { from: "hevy" })],
  ])("takes the weight of %s with fewer sets, and no step on top", async (_name, other) => {
    const view = await target([ownHeavy, other]);
    expect(view.sets).toEqual(times(5, 102.5, 5));
    expect(view.why).toContain("102.5 kg");
    expect(view.why).toContain("You did 3 of 5 sets");
  });

  it("goes up a step from all sets done", async () => {
    const view = await target([ownHeavy, free(times(5, 102.5, 5))]);
    expect(view.sets).toEqual(times(5, 105, 5));
  });

  it.each([
    ["light work with many reps", free(times(3, 70, 12))],
    ["one hard single", free(at(120, 1), { feel: "hard" })],
    ["light work that was too hard", free(times(3, 70, 12), { feel: "hard" })],
  ])("is not changed by %s", async (_name, other) => {
    const alone = await target([ownHeavy]);
    expect((await target([ownHeavy, other])).sets).toEqual(alone.sets);
  });

  it("is not lowered by light work long after the routine", async () => {
    const view = await target([
      workout("2026-12-01", times(5, 100, 5)),
      free(times(3, 70, 12), {}, "2026-12-13"),
      free(times(3, 70, 12)),
    ]);
    expect(heaviest(view.sets)).toBeGreaterThanOrEqual(100);
  });

  it("never raises a routine of 12 from one single", async () => {
    const own = workout(OWN, times(3, 60, 10));
    const alone = await target([own], light);
    expect((await target([own, free(at(100, 1))], light)).sets).toEqual(alone.sets);
  });

  it("goes down from a lighter weight with the reps of the routine", async () => {
    const view = await target([ownHeavy, free(times(3, 90, 5))]);
    expect(heaviest(view.sets)).toBeLessThan(100);
  });

  it("leaves out the lighter sets that lead up to the weight", async () => {
    const ramp = [...at(60, 5), ...at(80, 5), ...times(3, 102.5, 5)];
    expect(kgs((await target([ownHeavy, free(ramp)])).sets)).toEqual(Array(5).fill(102.5));
  });

  it("keeps the weight when it was too hard and reps were missing", async () => {
    const view = await target([ownHeavy, free(times(3, 100, 3), { feel: "hard" })]);
    expect(heaviest(view.sets)).toBeLessThanOrEqual(100);
  });

  it("counts for a timed hold and for one without weight", async () => {
    const hold = (seconds: number) => ({ kg: 0, reps: null, seconds });
    const plank = lift({ sets: 3, repsMin: 30, repsMax: 60, timed: true, stepKg: 0 });
    const own = workout(OWN, [hold(40), hold(40), hold(40)]);
    const longer = free([hold(50), hold(50), hold(50)]);
    expect((await target([own, longer], plank)).sets).toEqual([hold(55), hold(55), hold(55)]);
    const bodyweight = lift({ sets: 3, repsMin: 8, repsMax: 15, stepKg: 0 });
    const more = await target([workout(OWN, times(3, 0, 10)), free(times(3, 0, 12))], bodyweight);
    expect(more.sets).toEqual(times(3, 0, 13));
  });

  it("is in order before the last day of the routine", async () => {
    const view = await target([free(times(3, 102.5, 5), {}, "2026-12-15"), ownHeavy]);
    expect(view.sets).toEqual(times(5, 102.5, 5));
  });

  it("keeps two routines apart", async () => {
    const other = workout(FREE, times(3, 140, 3), { routineId: "r2" });
    expect((await target([ownHeavy, other])).sets).toEqual((await target([ownHeavy])).sets);
  });

  it("does not count after a pain", async () => {
    const own = workout(OWN, times(5, 100, 5), { hurt: true });
    const alone = await target([own]);
    const both = await target([own, free(times(3, 102.5, 5))]);
    expect(heaviest(both.sets)).toBeLessThanOrEqual(heaviest(alone.sets));
  });

  it("does not count with an injury", async () => {
    const alone = await target([ownHeavy], heavy, shoulder);
    const both = await target([ownHeavy, free(times(3, 110, 5))], heavy, shoulder);
    expect(both.sets).toEqual(alone.sets);
  });

  it("does not count after a long break", async () => {
    const before = workout("2026-11-01", times(5, 100, 5));
    const back = free(times(3, 70, 12));
    const view = await target([before, back]);
    expect(heaviest(view.sets)).toBeLessThanOrEqual(70);
  });
});

describe("the review of the week", () => {
  const weeks = ["2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23"];
  const still = weeks.map((date) => workout(date, times(5, 100, 5)));
  const found = (all: WorkoutRecord[]) => findOne(all, heavy, "r1", {}, TODAY, TODAY);

  it("says nothing about standing still when an empty workout went further", () => {
    expect(found(still)?.kind).toBe("still");
    expect(found([...still, free(times(3, 102.5, 5), {}, "2026-12-24")])).toBeNull();
    expect(found([...still, free(times(3, 70, 12), {}, "2026-12-24")])?.kind).toBe("still");
  });
});
