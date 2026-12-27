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

test("the flyes, the rope pushdown and the leg press find their family", () => {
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
  expect(variations("leg-press")).toEqual([
    "single-leg-press",
    "alternating-leg-press",
    "wide-stance-leg-press",
    "smith-machine-vertical-leg-press",
  ]);
  expect(variations("reverse-pec-deck-fly")).toContain("dumbbell-reverse-fly");
  expect(variations("reverse-pec-deck-fly")).not.toContain("dumbbell-fly");
});

/** The most common of a family is first in the variations of every other member. */
const expectFamily = (most: string, ids: string[]) => {
  for (const id of ids) expect([id, variations(id)[0]]).toEqual([id, most]);
};

const expectApart = (most: string, ids: string[]) => {
  for (const id of ids) {
    expect(byId(id)).toBeDefined();
    expect(variations(id)).not.toContain(most);
  }
};

test("squats on two legs are one family with the back squat", () => {
  expect(variations("barbell-back-squat")).toEqual(
    expect.arrayContaining(["barbell-front-squat", "dumbbell-goblet-squat", "hack-squat"]),
  );
  expectFamily("barbell-back-squat", [
    "bodyweight-squat",
    "barbell-front-squat",
    "kettlebell-goblet-squat",
    "smith-machine-hack-squat",
    "close-stance-hack-squat",
    "bodyweight-sumo-squat",
    "barbell-box-squat",
    "barbell-front-box-squat",
    "barbell-zercher-squat",
    "barbell-overhead-squat",
    "barbell-narrow-stance-squat",
    "barbell-frankenstein-squat",
    "barbell-jefferson-squat",
    "belt-squat",
    "pendulum-squat",
    "bosu-ball-squat",
    "stability-ball-wall-squat",
    "sandbag-bear-hug-squat",
  ]);
  expectApart("barbell-back-squat", [
    "split-squat",
    "bulgarian-split-squat",
    "pistol-squat",
    "shrimp-squat",
    "cossack-squat",
    "jump-squat",
    "sissy-squat",
    "band-spanish-squat",
    "hack-squat-calf-raise",
  ]);
});

test("conventional, sumo and trap bar deadlifts are one family", () => {
  expectFamily("barbell-deadlift", [
    "barbell-sumo-deadlift",
    "trap-bar-deadlift",
    "barbell-deficit-deadlift",
    "barbell-snatch-grip-deadlift",
  ]);
  expectApart("barbell-deadlift", [
    "barbell-romanian-deadlift",
    "barbell-single-leg-deadlift",
    "dumbbell-kickstand-deadlift",
    "barbell-suitcase-deadlift",
    "barbell-rack-pull",
    "barbell-sumo-deadlift-high-pull",
  ]);
});

test("Romanian and stiff leg deadlifts are one family", () => {
  expectFamily("barbell-romanian-deadlift", [
    "dumbbell-romanian-deadlift",
    "barbell-stiff-leg-deadlift",
  ]);
  expect(variations("barbell-single-leg-deadlift")).toContain("dumbbell-single-leg-deadlift");
});

test("rows for the lats and upper back are one family", () => {
  expectFamily("cable-seated-row", [
    "barbell-bent-over-row",
    "barbell-pendlay-row",
    "barbell-seal-row",
    "machine-t-bar-row",
    "kettlebell-gorilla-row",
    "cable-seated-high-row",
    "inverted-row",
    "bent-knee-inverted-row",
  ]);
  expectApart("cable-seated-row", [
    "barbell-upright-row",
    "cable-rear-delt-row",
    "dumbbell-renegade-row",
    "cable-kayak-row",
    "cable-single-arm-rotational-row",
  ]);
});

test("overhead and shoulder presses are one family", () => {
  expectFamily("dumbbell-shoulder-press", [
    "barbell-overhead-press",
    "machine-shoulder-press",
    "dumbbell-arnold-press",
    "barbell-z-press",
    "barbell-behind-the-neck-press",
    "barbell-bradford-press",
    "kettlebell-double-overhead-press",
  ]);
  expectApart("dumbbell-shoulder-press", [
    "barbell-push-press",
    "band-rotational-overhead-press",
    "kettlebell-bottoms-up-press",
  ]);
});

test("curls for the biceps are one family, hammer and reverse curls their own", () => {
  expectFamily("dumbbell-curl", [
    "barbell-curl",
    "ez-bar-preacher-curl",
    "cable-bayesian-curl",
    "cable-concentration-curl",
    "leg-resisted-concentration-curl",
    "barbell-spider-curl",
    "barbell-drag-curl",
    "cable-high-pulley-curl",
    "cable-overhead-curl",
    "dumbbell-waiter-curl",
    "machine-biceps-curl",
    "bodyweight-side-lying-biceps-curl",
    "dumbbell-incline-bench-single-arm-preacher-curl",
  ]);
  expectFamily("dumbbell-hammer-curl", [
    "dumbbell-hammer-preacher-curl",
    "dumbbell-hammer-spider-curl",
    "dumbbell-cross-body-hammer-curl",
  ]);
  expectFamily("cable-reverse-curl", [
    "ez-bar-reverse-grip-preacher-curl",
    "dumbbell-reverse-grip-concentration-curl",
    "dumbbell-reverse-spider-curl",
  ]);
  expectApart("dumbbell-curl", [
    "dumbbell-hammer-curl",
    "barbell-reverse-curl",
    "ez-bar-reverse-grip-preacher-curl",
    "dumbbell-reverse-spider-curl",
    "dumbbell-zottman-preacher-curl",
    "barbell-wrist-curl",
    "barbell-jefferson-curl",
    "seated-leg-curl",
  ]);
  expect(variations("dumbbell-zottman-curl")).toEqual(["dumbbell-zottman-preacher-curl"]);
});

test("triceps extensions are one family, pushdowns and kickbacks their own", () => {
  expectFamily("cable-overhead-triceps-extension", [
    "barbell-lying-triceps-extension",
    "barbell-lying-behind-the-head-triceps-extension",
    "band-side-triceps-extension",
    "cable-cross-body-triceps-extension",
    "cable-concentration-triceps-extension",
    "partner-resisted-overhead-triceps-extension",
  ]);
  expectApart("cable-overhead-triceps-extension", [
    "cable-triceps-pushdown",
    "dumbbell-triceps-kickback",
    "barbell-jm-press",
    "overhead-triceps-stretch",
  ]);
});

test("kneeling squats and standing torso rotations are their own", () => {
  expect(variations("barbell-kneeling-squat")).toEqual([]);
  expect(variations("standing-torso-rotation")).toEqual([]);
});

test("seated leg raises train the hip flexors, apart from the lying ones", () => {
  expect(variations("seated-leg-raise")).toEqual(["barbell-seated-alternating-leg-raise"]);
  expect(variations("barbell-seated-alternating-leg-raise")).toEqual(["seated-leg-raise"]);
});

test("every fly, leg press and push-up finds its family", () => {
  expectFamily("pec-deck-fly", [
    "cable-high-to-low-fly",
    "cable-low-to-high-fly",
    "dumbbell-floor-fly",
  ]);
  expectFamily("dumbbell-reverse-fly", ["cable-high-reverse-fly"]);
  expectFamily("leg-press", ["wide-stance-leg-press", "smith-machine-vertical-leg-press"]);
  expectFamily("push-up", ["wall-push-up", "diamond-push-up"]);
});

test("knee raises are one family, and so are supermans", () => {
  expect(variations("hanging-knee-raise")).toEqual(["captains-chair-knee-raise"]);
  expect(variations("captains-chair-knee-raise")).toEqual(["hanging-knee-raise"]);
  expect(variations("superman")).toEqual(["superman-hold"]);
  expect(variations("superman-hold")).toEqual(["superman"]);
});
