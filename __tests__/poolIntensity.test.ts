import { poolKcal } from "../src/core/poolCalories";
import { intensityOf, PARTS } from "../src/core/poolParts";
import { fromPoolSession, toPoolSession } from "../src/core/poolSession";
import type { PoolPartId } from "../src/core/poolTypes";
import { doseText } from "../src/core/swim";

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

test("calories grow with the intensity, and there are none without a weight", () => {
  for (const id of Object.keys(PARTS) as PoolPartId[]) {
    const usual = { ...PARTS[id].usual, done: PARTS[id].usual.repeats };
    const at = (intensity: 50 | 100) => poolKcal([{ ...usual, intensity }], 90, 75) ?? 0;
    expect(at(100)).toBeGreaterThanOrEqual(at(50));
  }
  expect(poolKcal([{ ...part, done: 2 }], 120, null)).toBeNull();
});
