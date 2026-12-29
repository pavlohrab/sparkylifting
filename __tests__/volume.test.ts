import { byId } from "../src/catalog/types";
import { platesPerSide } from "../src/core/plates";
import { routineExercise } from "../src/core/routineTypes";
import { isPair, isSaidEach, kgLifted, setsPerMuscle, workoutKg } from "../src/core/volume";

const bench = routineExercise(byId("barbell-bench-press")!);
const set = (kg: number, reps: number, more: { warmup?: boolean; done?: boolean } = {}) => ({
  kg,
  reps,
  warmup: false,
  done: true,
  ...more,
});

describe("setsPerMuscle", () => {
  it("counts 1 for a main muscle and 0.5 for a helping one", () => {
    expect(setsPerMuscle([{ muscles: bench.muscles, sets: 3 }])).toEqual({
      chest: 3,
      "front-delts": 1.5,
      triceps: 1.5,
    });
  });

  it("adds up the exercises that train the same muscle", () => {
    const own = { main: ["triceps" as const], helping: [] };
    const items = [
      { muscles: bench.muscles, sets: 3 },
      { muscles: own, sets: 2 },
    ];
    expect(setsPerMuscle(items).triceps).toBe(3.5);
  });

  it("counts nothing when the muscles are unknown", () => {
    expect(setsPerMuscle([{ muscles: null, sets: 3 }])).toEqual({});
  });
});

describe("the word kg each", () => {
  it.each([
    "dumbbell-bench-press",
    "dumbbell-walking-lunge",
    "dumbbell-alternating-curl",
    "dumbbell-bulgarian-split-squat",
    "dumbbell-kickstand-deadlift",
  ])("is said for %s", (key) => expect(isSaidEach(key)).toBe(true));

  it.each([
    "dumbbell-cossack-squat",
    "dumbbell-woodchop",
    "dumbbell-single-arm-row",
    "goblet-squat",
    "barbell-bench-press",
    "own-1",
  ])("is not said for %s", (key) => expect(isSaidEach(key)).toBe(false));
});

describe("platesPerSide", () => {
  it.each([
    [102.5, [25, 15, 1.25], 0],
    [20, [], 0],
    [61, [20], 0.5],
    [180, [25, 25, 25, 5], 0],
    [20.6, [], 0.3],
    [22.51, [1.25], 0.005],
  ])("loads %s kg", (kg, plates, leftoverKg) => {
    expect(platesPerSide(kg)).toEqual({ plates, leftoverKg });
  });

  it("takes another bar", () => {
    expect(platesPerSide(40, 15)).toEqual({ plates: [10, 2.5], leftoverKg: 0 });
  });

  it("gives null below the weight of the bar", () => {
    expect(platesPerSide(15)).toBeNull();
  });
});

describe("workoutKg", () => {
  const done = (key: string, kg: number, warmup = false) => ({
    key,
    sets: [{ kg, reps: 10, warmup }],
  });

  it("counts two dumbbells twice, one dumbbell once, and no help or warm-up", () => {
    const workout = [
      done("dumbbell-bench-press", 20),
      done("dumbbell-hip-thrust", 30),
      done("assisted-pull-up", 30),
      done("barbell-bench-press", 40, true),
      done("my-own-exercise", 2.5),
    ];
    expect(workoutKg(workout)).toBe(725);
  });
});

describe("isPair", () => {
  it("knows two dumbbells from one", () => {
    expect(isPair("dumbbell-bench-press")).toBe(true);
    expect(isPair("dumbbell-squat-to-curl")).toBe(true);
    expect(isPair("dumbbell-goblet-squat")).toBe(false);
    expect(isPair("dumbbell-sumo-squat")).toBe(false);
    expect(isPair("barbell-bench-press")).toBe(false);
    expect(isPair("an own exercise")).toBe(false);
  });
});

describe("kgLifted", () => {
  it("counts finished sets without warm-ups", () => {
    const sets = [set(40, 10, { warmup: true }), set(100, 5), set(100, 5, { done: false })];
    expect(kgLifted(sets, false, "barbell-bench-press")).toBe(500);
  });

  it("counts both dumbbells of a pair", () => {
    expect(kgLifted([set(20, 10)], true, "dumbbell-bench-press")).toBe(400);
  });

  it("has no rounding mistakes", () => {
    expect(kgLifted([set(0.1, 1), set(0.2, 1)], false, null)).toBe(0.3);
    expect(kgLifted([set(22.55, 3)], true, null)).toBe(135.3);
    expect(kgLifted([set(1.1, 3)], false, null)).toBe(3.3);
  });

  it("counts nothing on a machine where the weight is help", () => {
    expect(kgLifted([set(30, 8)], false, "assisted-pull-up")).toBe(0);
  });
});
