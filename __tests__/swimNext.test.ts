import { PARTS } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import { nextAmounts, nextSwim, partsSwum, stepped } from "../src/core/swimNext";
import type { DoneExercise, WorkoutRecord } from "../src/core/workoutTypes";

const part = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});

const exercise = (p: PoolPart, done = p.repeats): DoneExercise =>
  ({
    key: `pool:${p.part}`,
    planned: p.repeats,
    sets: Array.from({ length: done }, () => ({
      meters: p.meters ?? null,
      seconds: p.seconds ?? null,
      reps: p.reps ?? null,
      restSeconds: p.restSeconds,
      rpe: (p.intensity ?? 70) / 10,
    })),
  }) as unknown as DoneExercise;

const swim = (parts: PoolPart[], more: Partial<WorkoutRecord> = {}): WorkoutRecord =>
  ({
    id: "w",
    sport: "swim",
    routineId: null,
    feel: "ok",
    pain: false,
    finishedAt: "2026-12-27T10:00:00.000Z",
    exercises: parts.map((p) => exercise(p)),
    ...more,
  }) as WorkoutRecord;

const steady = part("steady", { repeats: 4, meters: 50, intensity: 70 });

test("the parts that were swum come back with their amounts and repeats", () => {
  expect(partsSwum(swim([steady]).exercises)).toEqual([{ ...steady, done: 4, ok: true }]);
});

test("rows that differ count as the lightest of them", () => {
  const rows = exercise(steady);
  rows.sets[3] = { ...rows.sets[3]!, meters: 100, rpe: 9 };
  expect(partsSwum([rows])[0]).toMatchObject({ meters: 50, intensity: 70, repeats: 4, done: 4 });
});

test("an empty swim gets one change, as a routine does", () => {
  const next = nextSwim(swim([steady, part("kick")]), [], 400);
  expect(next.kind).toBe("up");
  expect(next.parts.map((p) => p.repeats)).toEqual([5, PARTS.kick.usual.repeats]);
  expect(next.why).toBe("You finished everything, so freestyle gets one more: 5 × 50 m, 70%.");
});

test("a pain, a hard day or an unfinished part adds nothing", () => {
  const before = swim([steady]).exercises;
  for (const more of [{ pain: true }, { feel: "hard" as const }]) {
    const next = nextSwim(swim([steady], more), [], 400);
    expect(next.parts[0]!.repeats).toBeLessThanOrEqual(before[0]!.sets.length);
  }
  const half = swim([steady], { exercises: [exercise(steady, 2)] });
  expect(nextSwim(half, [], 400).parts[0]!.repeats).toBeLessThanOrEqual(4);
});

test("Add parts offers the next amounts of the last swim with the part", () => {
  const old = swim([part("steady", { repeats: 3, meters: 50 })], {
    finishedAt: "2026-11-01T10:00:00.000Z",
  });
  const next = nextAmounts([old, swim([steady, part("kick")])], 400);
  expect(next.steady).toEqual({
    part: { ...steady, repeats: 5 },
    why: "You finished everything, so freestyle gets one more: 5 × 50 m, 70%.",
  });
  expect(next.kick).toEqual({
    part: part("kick", { intensity: 70 }),
    why: "As you swam it last time.",
  });
  expect(next.breast).toBeUndefined();
});

test("a swim on the way back after a break offers no more than it had", () => {
  const next = nextAmounts([swim([steady], { eased: true })], 400);
  expect(next.steady!.part.repeats).toBe(4);
});

test("a routine takes one step when an empty swim did at least its whole amount", () => {
  const routine = [part("easy"), part("steady", { repeats: 4, meters: 50, intensity: 70 })];
  const done = partsSwum(
    swim([part("steady", { repeats: 5, meters: 50, intensity: 80 })]).exercises,
  );
  const next = stepped(routine, done, {
    level: 400,
    feel: "ok",
    metersDone: 0,
    longestIn30Days: 0,
  });
  expect(next!.parts).toEqual([routine[0], { ...routine[1], repeats: 5 }]);
  expect(next!.why).toBe("You finished everything, so freestyle gets one more: 5 × 50 m, 70%.");
});

test("a routine stays when the empty swim did less, or easier", () => {
  const routine = [steady];
  const about = { level: 400 as const, feel: null, metersDone: 0, longestIn30Days: 0 };
  for (const less of [{ repeats: 3 }, { meters: 25 }, { intensity: 60 as const }]) {
    const done = partsSwum(swim([{ ...steady, ...less }]).exercises);
    expect(stepped(routine, done, about)).toBeNull();
  }
});
