import ladders from "../src/catalog/ladders.json";
import { byId, CATALOG } from "../src/catalog/types";
import { ladder, variations } from "../src/core/variations";

const steps = ladders.flat();

test("every id in ladders.json is in the catalog", () => {
  expect(steps.length).toBeGreaterThan(0);
  expect(steps.filter((id) => !byId(id))).toEqual([]);
});

test("an exercise is in one ladder at most, which also rules out a circle", () => {
  expect(steps.filter((id, i) => steps.indexOf(id) !== i)).toEqual([]);
});

test("if A is easier than B, then B is harder than A", () => {
  for (const { id } of CATALOG) {
    const { easier, harder } = ladder(id);
    if (easier) expect(ladder(easier).harder).toBe(id);
    if (harder) expect(ladder(harder).easier).toBe(id);
  }
});

test("no ladder has a circle", () => {
  for (const start of steps) {
    const seen = new Set<string>();
    for (let id: string | undefined = start; id; id = ladder(id).harder) {
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
  }
});

test("a step has its neighbors, the ends have one and other exercises have none", () => {
  expect(ladder("pull-up")).toEqual({ easier: "negative-pull-up", harder: "weighted-pull-up" });
  expect(ladder("wall-push-up")).toEqual({ harder: "incline-push-up" });
  expect(ladder("barbell-back-squat")).toEqual({ easier: "dumbbell-goblet-squat" });
  expect(ladder("barbell-bench-press")).toEqual({});
  expect(ladder("no-such-exercise")).toEqual({});
});

test("variations are other versions of the same exercise", () => {
  const found = variations("barbell-bench-press");
  expect(found).toContain("dumbbell-bench-press");
  expect(found).not.toContain("barbell-bench-press");
  expect(found).not.toContain("push-up");
  expect(variations("push-up")).not.toContain("barbell-bench-press");
  expect(variations("no-such-exercise")).toEqual([]);
});

test("variations are at most 12, the most common first", () => {
  for (const { id } of CATALOG) {
    const found = variations(id);
    expect(found.length).toBeLessThanOrEqual(12);
    expect(found).not.toContain(id);
    const ranks = found.map((other) => byId(other)?.rank ?? -1);
    expect(ranks).toEqual([...ranks].sort((a, b) => b - a));
  }
  // The family of the bench press has more than 40, so the cap keeps the common ones
  expect(variations("barbell-bench-press")).toHaveLength(12);
  expect(variations("barbell-bench-press")[0]).toBe("dumbbell-bench-press");
});

test("the five ladders go from easy to hard", () => {
  const climb = (first: string) => {
    const found: string[] = [];
    for (let id: string | undefined = first; id; id = ladder(id).harder) found.push(id);
    return found;
  };
  expect(climb("wall-push-up")).toEqual([
    "wall-push-up",
    "incline-push-up",
    "kneeling-push-up",
    "push-up",
    "decline-push-up",
    "archer-push-up",
    "single-arm-push-up",
  ]);
  expect(climb("assisted-pull-up")).toEqual([
    "assisted-pull-up",
    "band-assisted-pull-up",
    "negative-pull-up",
    "pull-up",
    "weighted-pull-up",
    "archer-pull-up",
  ]);
  expect(climb("bench-dip")).toEqual([
    "bench-dip",
    "assisted-triceps-dip",
    "triceps-dip",
    "weighted-triceps-dip",
  ]);
  expect(climb("bodyweight-squat")).toEqual([
    "bodyweight-squat",
    "dumbbell-goblet-squat",
    "barbell-back-squat",
  ]);
  expect(climb("glute-bridge")).toEqual([
    "glute-bridge",
    "bodyweight-hip-thrust",
    "barbell-hip-thrust",
  ]);
});

test("equally common variations come by shorter name, then by id", () => {
  expect(variations("barbell-bench-press")).toEqual([
    "dumbbell-bench-press",
    "dumbbell-incline-bench-press",
    "barbell-incline-bench-press",
    "barbell-close-grip-bench-press",
    "band-bench-press",
    "cable-bench-press",
    "barbell-pause-bench-press",
    "cable-decline-bench-press",
    "cable-incline-bench-press",
    "smith-machine-bench-press",
    "barbell-decline-bench-press",
    "dumbbell-decline-bench-press",
  ]);
});

test("the back squat, the flyes, the rope pushdown and the leg press find their family", () => {
  expect(variations("barbell-back-squat")).toEqual([
    "bodyweight-squat",
    "band-squat",
    "dumbbell-squat",
    "barbell-pause-squat",
    "smith-machine-squat",
    "barbell-kneeling-squat",
    "barbell-landmine-squat",
    "barbell-low-bar-back-squat",
  ]);
  expect(variations("dumbbell-fly").slice(0, 2)).toEqual([
    "pec-deck-fly",
    "cable-standing-chest-fly",
  ]);
  expect(variations("pec-deck-fly").slice(0, 2)).toEqual([
    "cable-standing-chest-fly",
    "dumbbell-fly",
  ]);
  expect(variations("cable-rope-triceps-pushdown")).toEqual([
    "cable-triceps-pushdown",
    "band-triceps-pushdown",
    "cable-single-arm-triceps-pushdown",
    "cable-reverse-grip-triceps-pushdown",
  ]);
  expect(variations("leg-press")).toEqual(["single-leg-press", "alternating-leg-press"]);
  expect(variations("reverse-pec-deck-fly")).toContain("dumbbell-reverse-fly");
  expect(variations("reverse-pec-deck-fly")).not.toContain("dumbbell-fly");
});
