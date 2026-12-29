import { poolKcal } from "../src/core/poolCalories";
import { intensityOf, PARTS } from "../src/core/poolParts";
import { partsOf } from "../src/core/pastSwims";
import { readPlanFile, writePlanFile } from "../src/core/planFile";
import type { PoolRoutine } from "../src/core/routineTypes";
import type { Plan } from "../src/core/week";
import { fromPoolSession, toPoolSession } from "../src/core/poolSession";
import type { PoolPartId } from "../src/core/poolTypes";
import { doseText, nextPool } from "../src/core/swim";

const part = { part: "steady" as const, repeats: 2, meters: 100, restSeconds: 20 };

test("a part without an intensity has its usual one", () => {
  expect(intensityOf(part)).toBe(70);
  expect(intensityOf({ ...part, part: "easy" })).toBe(50);
  expect(doseText(part)).toBe("2 × 100 m, 70%");
});

test("the intensity is stored as rpe and comes back", () => {
  const [entry] = toPoolSession(
    [{ ...part, intensity: 50, done: 2, ok: true }],
    "swim",
    "2026-12-29T10:00:00.000Z",
    120,
  );
  expect(entry!.sets[0]!.rpe).toBe(5);
  expect(fromPoolSession([entry!])[0]!.intensity).toBe(50);
});

test("calories grow with the intensity, for a slow and for a fast swimmer", () => {
  for (const pace of [180, 70, null]) {
    const at = (intensity: 50 | 100) => poolKcal([{ ...part, done: 2, intensity }], pace, 75)!;
    expect(at(100)).toBeGreaterThan(at(50));
  }
  for (const id of Object.keys(PARTS) as PoolPartId[]) {
    const usual = { ...PARTS[id].usual, done: PARTS[id].usual.repeats };
    const at = (intensity: 50 | 100) => poolKcal([{ ...usual, intensity }], 90, 75) ?? 0;
    expect(at(100)).toBeGreaterThanOrEqual(at(50));
  }
});

test("without a known weight the calories are for 70 kg, rounded down to 10", () => {
  const swum = [{ ...part, repeats: 10, done: 10 }];
  expect(poolKcal(swum, 120, null)).toBe(poolKcal(swum, 120, 70));
  expect(poolKcal(swum, 120, null)! % 10).toBe(0);
});

test("old data has the usual intensity, and a changed one stays in a saved copy", () => {
  const sets = [{ meters: 100, seconds: null, reps: null, restSeconds: 20, rpe: null }];
  const [old] = partsOf({ key: "pool:steady", sets });
  expect(old!.intensity).toBeUndefined();
  expect(intensityOf(old!)).toBe(70);

  const routine: PoolRoutine = {
    id: "r",
    name: "Mine",
    sport: "swim",
    place: "team",
    folder: null,
    parts: [{ ...PARTS.steady.usual, intensity: 90 }],
  };
  const file = writePlanFile([routine], { order: ["r"], days: {} } as unknown as Plan);
  const read = readPlanFile(JSON.stringify(file));
  expect(read.routines[0]).toMatchObject({ parts: [{ part: "steady", intensity: 90 }] });
});

test("a time from a minute on reads as on a clock", () => {
  const hard = { part: "four" as const, repeats: 4, restSeconds: 60 };
  expect(doseText({ ...hard, seconds: 205 })).toBe("4 × 3:25, 90%");
  expect(doseText({ ...hard, seconds: 240 })).toBe("4 × 4 min, 90%");
  expect(doseText({ ...hard, seconds: 45 })).toBe("4 × 45 s, 90%");
});

test("after a pain an easy part that was made harder gets shorter too", () => {
  const result = {
    feel: null,
    hurt: "Knee",
    metersDone: 0,
    longestIn30Days: 0,
    level: 400,
  } as const;
  const easy = { ...part, part: "easy" as const, repeats: 4 };
  expect(nextPool([easy], [], result).parts[0]!.repeats).toBe(4);
  expect(nextPool([{ ...easy, intensity: 90 }], [], result).parts[0]!.repeats).toBe(2);
});
