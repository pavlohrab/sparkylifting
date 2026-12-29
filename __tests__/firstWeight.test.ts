import { firstWeight, singleOf, type Shares } from "../src/core/firstWeight";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import data from "./fixtures/firstWeightShares.json";

const LIST = data as Shares;
const TODAY = "2026-03-01";

/** The day `age` days before today. */
const ago = (age: number): string =>
  new Date(Date.parse(TODAY) - age * 86_400_000).toISOString().slice(0, 10);

const set = (kg: number, reps: number | null = 8, warmup = false): DoneSet => ({
  ...{ kg, reps, seconds: null, warmup, meters: null, setType: null, restSeconds: null },
  ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
});

const done = (key: string, sets: DoneSet[], more: Partial<DoneExercise> = {}): DoneExercise => ({
  ...{ entryId: key, key, name: key, supersetGroup: null, pain: null, state: null },
  ...{ program: false, planned: sets.length, asked: null, full: null, sets },
  ...more,
});

let count = 0;
const workout = (
  age: number,
  exercises: DoneExercise[],
  more: Partial<WorkoutRecord> = {},
): WorkoutRecord => ({
  ...{ id: `w${++count}`, date: ago(age), name: "Lifting", sport: "lift", routineId: null },
  ...{ startedAt: `${ago(age)}T10:00:00Z`, finishedAt: `${ago(age)}T11:00:00Z` },
  ...{ feel: null, pain: false, exercises },
  ...more,
});

/** One exercise on one day. */
const on = (age: number, key: string, ...sets: DoneSet[]) => workout(age, [done(key, sets)]);

const STEPS: Record<string, number> = { barbell: 2.5, dumbbell: 2, machine: 5 };
const stepOf = (key: string): number => {
  if (/machine|leg-|hack|lying/.test(key)) return STEPS.machine!;
  if (key.startsWith("dumbbell")) return STEPS.dumbbell!;
  return STEPS.barbell!;
};

const guess = (key: string, workouts: WorkoutRecord[], repsMin = 8, stepKg = stepOf(key)) =>
  firstWeight({ key, repsMin, stepKg }, workouts, TODAY, LIST);
const kgFor = (key: string, workouts: WorkoutRecord[], repsMin = 8, stepKg = stepOf(key)) =>
  guess(key, workouts, repsMin, stepKg)?.kg ?? null;

const bar = on(9, "barbell-bent-over-row", set(88));
/** A dumbbell press next to a row, too old to start another move: one dumbbell is noted. */
const NOTES_ONE = [
  on(50, "dumbbell-bench-press", set(40)),
  on(50, "barbell-bent-over-row", set(88)),
];

describe("singleOf", () => {
  it("is Epley's formula with at most 12 reps counted", () => {
    expect(singleOf(60, 10)).toBe(80);
    expect(singleOf(60, 12)).toBeCloseTo(84);
    expect(singleOf(60, 20)).toBeCloseTo(84);
  });
});

describe("firstWeight: kinds and parts", () => {
  const bench = (age: number) => [on(age, "barbell-bench-press", set(100))];

  it("takes 0.75 for the same move with free weights, and names the source", () => {
    expect(guess("barbell-incline-bench-press", bench(3))).toEqual({
      kg: 60,
      from: "barbell-bench-press",
      name: "Barbell Bench Press",
    });
  });

  it("takes 0.70 from day 28 and nothing after day 60", () => {
    expect(kgFor("barbell-incline-bench-press", bench(27))).toBe(60);
    expect(kgFor("barbell-incline-bench-press", bench(28))).toBe(55);
    expect(kgFor("barbell-incline-bench-press", bench(60))).toBe(55);
    expect(kgFor("barbell-incline-bench-press", bench(61))).toBeNull();
  });

  it.each([
    ["barbell-lying-triceps-extension", "dumbbell-overhead-triceps-extension"],
    ["barbell-shrug", "dumbbell-shrug"],
    ["dumbbell-forward-lunge", "dumbbell-walking-lunge"],
  ])("takes 0.65 from %s to %s, also when it is older", (from, to) => {
    const part = (LIST[to]!.share / LIST[from]!.share) * 0.65;
    const expected = Math.floor((100 * part) / 2) * 2;
    expect(kgFor(to, [on(3, from, set(100)), ...NOTES_ONE])).toBe(expected);
    expect(kgFor(to, [on(40, from, set(100)), ...NOTES_ONE])).toBe(expected);
  });

  it.each([
    ["free to machine, 0.65", "barbell-bench-press", "machine-chest-press", 55],
    ["machine to free, 0.60", "machine-chest-press", "barbell-bench-press", 65],
    ["machine to machine, 0.60", "cable-seated-row", "machine-seated-row", 60],
    ["compound to isolation, 0.55", "leg-press", "leg-extension", 20],
    ["compound to compound, 0.55", "lat-pulldown", "cable-seated-row", 55],
  ])("%s, under 28 days", (_, from, to, kg) => {
    expect(kgFor(to, [on(27, from, set(100))])).toBe(kg);
    expect(kgFor(to, [on(28, from, set(100))])).toBeNull();
  });

  it.each([
    ["dumbbell-fly", "barbell-bench-press"],
    ["dumbbell-fly", "machine-chest-press"],
    ["barbell-curl", "cable-seated-row"],
    ["dumbbell-curl", "barbell-bent-over-row"],
  ])("gives nothing from %s, an isolation, to %s", (from, to) => {
    expect(kgFor(to, [on(3, from, set(100))])).toBeNull();
  });

  it("takes no other move from an isolation or without a shared muscle", () => {
    expect(kgFor("leg-extension", [on(3, "lying-leg-curl", set(100))])).toBeNull();
    expect(
      kgFor("cable-overhead-triceps-extension", [on(3, "barbell-bench-press", set(100))]),
    ).toBeNull();
  });

  it.each(["barbell-back-squat", "barbell-front-squat"])(
    "gives %s only from a free squat",
    (to) => {
      expect(kgFor(to, [on(3, "leg-press", set(200)), on(3, "hack-squat", set(100))])).toBeNull();
      const other = to === "barbell-back-squat" ? "barbell-front-squat" : "barbell-back-squat";
      expect(kgFor(to, [on(3, other, set(100))])).not.toBeNull();
    },
  );

  it.each([
    ["barbell-deadlift", "barbell-romanian-deadlift"],
    ["barbell-romanian-deadlift", "barbell-deadlift"],
    ["dumbbell-romanian-deadlift", "barbell-deadlift"],
  ])("gives %s nothing from %s", (to, from) => {
    expect(kgFor(to, [on(3, from, set(150))])).toBeNull();
  });

  it.each([
    ["dumbbell-fly", "barbell-bench-press"],
    ["dumbbell-lateral-raise", "barbell-overhead-press"],
    ["dumbbell-reverse-fly", "barbell-bent-over-row"],
    ["cable-triceps-pushdown", "barbell-close-grip-bench-press"],
    ["dumbbell-forward-lunge", "barbell-back-squat"],
    ["dumbbell-goblet-squat", "barbell-back-squat"],
    ["machine-hip-thrust", "leg-press"],
  ])("never gives %s from another move", (to, from) => {
    const list: Shares = { ...LIST, [from]: LIST[from] ?? LIST["barbell-bench-press"]! };
    const to_ = { key: to, repsMin: 8, stepKg: 1 };
    expect(firstWeight(to_, [on(3, from, set(200))], TODAY, list)).toBeNull();
  });

  it.each([
    ["dumbbell-pullover", "barbell-bent-over-row"],
    ["dumbbell-front-raise", "barbell-overhead-press"],
    ["cable-overhead-triceps-extension", "barbell-close-grip-bench-press"],
    ["cable-face-pull", "barbell-bent-over-row"],
  ])("never gives %s from another move, also with the muscle shared", (to, from) => {
    const list: Shares = { ...LIST, [from]: LIST[from] ?? LIST["barbell-bench-press"]! };
    const to_ = { key: to, repsMin: 8, stepKg: 1 };
    expect(firstWeight(to_, [on(3, from, set(200))], TODAY, list)).toBeNull();
  });

  it.each([
    ["cable-face-pull", "barbell-bent-over-row"],
    ["barbell-hip-thrust", "hack-squat"],
  ])("takes nothing from %s for another move", (from, to) => {
    expect(kgFor(to, [on(3, from, set(200))])).toBeNull();
  });

  it.each([
    ["cable-standing-chest-fly", "dumbbell-fly"],
    ["cable-low-to-high-fly", "pec-deck-fly"],
    ["cable-lateral-raise", "dumbbell-lateral-raise"],
    ["cable-lateral-raise", "machine-lateral-raise"],
  ])("takes %s only to another cable, not to %s", (from, to) => {
    expect(kgFor(to, [on(3, from, set(50))], 8, 1)).toBeNull();
  });

  it.each([
    ["cable-standing-chest-fly", "cable-low-to-high-fly"],
    ["cable-lateral-raise", "cable-single-arm-lateral-raise"],
    ["pec-deck-fly", "dumbbell-fly"],
  ])("still takes %s to %s", (from, to) => {
    expect(kgFor(to, [on(3, from, set(50))], 8, 1)).not.toBeNull();
  });

  it("takes an exercise done on more days before one done once, in either order", () => {
    const log = [
      on(20, "barbell-bench-press", set(100)),
      on(10, "barbell-bench-press", set(100)),
      on(2, "dumbbell-bench-press", set(30)),
    ];
    const to = "barbell-incline-bench-press";
    expect(guess(to, log)?.from).toBe("barbell-bench-press");
    expect(guess(to, [...log].reverse())?.from).toBe("barbell-bench-press");
    expect(guess(to, [log[2]!])?.from).toBe("dumbbell-bench-press");
  });

  it("takes the closest kind before a later day", () => {
    const log = [on(20, "barbell-bench-press", set(100)), on(1, "cable-seated-row", set(100))];
    log.push(on(2, "machine-chest-press", set(100)));
    expect(guess("barbell-incline-bench-press", log)?.from).toBe("barbell-bench-press");
  });

  it("takes the later of two sources of the same kind", () => {
    const log = [
      on(2, "barbell-bench-press", set(100)),
      on(9, "barbell-incline-bench-press", set(40)),
    ];
    expect(guess("dumbbell-bench-press", log)?.from).toBe("barbell-bench-press");
    expect(guess("dumbbell-bench-press", [...log].reverse())?.from).toBe("barbell-bench-press");
  });

  it("takes the lighter of two sources of the same kind and day", () => {
    const heavy = done("barbell-bench-press", [set(100)]);
    const light = done("barbell-incline-bench-press", [set(60)]);
    for (const both of [
      [heavy, light],
      [light, heavy],
    ]) {
      expect(guess("dumbbell-bench-press", [workout(3, both)])?.from).toBe(
        "barbell-incline-bench-press",
      );
    }
  });
});

describe("firstWeight: the source", () => {
  const to = "barbell-incline-bench-press";
  const old = on(10, "barbell-bench-press", set(100));

  it.each([
    ["hurt", workout(3, [done("barbell-bench-press", [], { pain: { after: 0, bar: [] } })])],
    [
      "hurt after some sets",
      workout(3, [done("barbell-bench-press", [set(50)], { pain: { after: 1, bar: [] } })]),
    ],
    ["marked as hurt", workout(3, [done("barbell-bench-press", [set(50)], { state: "hurt" })])],
    [
      "in a workout with a pain",
      workout(3, [done("barbell-bench-press", [set(50)])], { pain: true }),
    ],
  ])("is not an exercise that was %s on its last day", (_, last) => {
    expect(kgFor(to, [old, last])).toBeNull();
  });

  it("can be another exercise when one hurt", () => {
    const hurt = done("machine-chest-press", [], { pain: { after: 0, bar: [] } });
    expect(kgFor(to, [old, workout(3, [hurt])])).toBe(60);
  });

  it("counts again when it was fine after the day it hurt", () => {
    const hurt = done("barbell-bench-press", [], { pain: { after: 0, bar: [] } });
    expect(kgFor(to, [workout(20, [hurt]), old])).toBe(60);
  });

  it("takes no warm-up, no 0 kg and no 0 reps, on the same day or a later one", () => {
    const odd = [set(200, 8, true), set(0, 8), set(200, 0), set(200, null)];
    expect(kgFor(to, [on(10, "barbell-bench-press", set(100), ...odd)])).toBe(60);
    expect(kgFor(to, [old, on(1, "barbell-bench-press", ...odd)])).toBe(60);
    expect(kgFor(to, [on(1, "barbell-bench-press", ...odd)])).toBeNull();
  });

  it("takes no drop set", () => {
    const drop = { ...set(40, 8), setType: "Drop Set" };
    expect(kgFor(to, [on(3, "barbell-bench-press", set(100, 10), drop)])).toBe(62.5);
    expect(kgFor(to, [old, on(1, "barbell-bench-press", drop)])).toBe(60);
  });

  it("takes nothing of a day on which something hurt, in any workout", () => {
    const curls = workout(3, [done("barbell-curl", [set(30)])], { pain: true });
    const bench = on(3, "barbell-bench-press", set(100));
    expect(kgFor(to, [bench, curls])).toBeNull();
    expect(kgFor(to, [curls, bench])).toBeNull();
  });

  it("takes only the last day, also when an older one was heavier", () => {
    const log = [on(3, "barbell-bench-press", set(60)), old];
    expect(kgFor(to, log)).toBe(35);
  });

  it("reads two workouts of one day as one, in either order", () => {
    const log = [
      on(3, "barbell-bench-press", set(100, 8)),
      on(3, "barbell-bench-press", set(50, 12)),
    ];
    expect(kgFor(to, log)).toBe(60);
    expect(kgFor(to, [...log].reverse())).toBe(60);
  });

  it("takes nothing after today", () => {
    expect(kgFor(to, [old, on(-1, "barbell-bench-press", set(200))])).toBe(60);
  });

  it("gives null for an unknown exercise, and skips unknown ones in the log", () => {
    expect(guess("own-1", [old])).toBeNull();
    expect(kgFor(to, [on(3, "own-1", set(100))])).toBeNull();
  });
});

describe("firstWeight: the weight", () => {
  const to = "barbell-incline-bench-press";
  const bench = (...sets: DoneSet[]) => [on(3, "barbell-bench-press", ...sets)];

  it("uses the set with the reps closest to the ones asked, the heavier when equal", () => {
    expect(kgFor(to, bench(set(120, 3), set(100, 8), set(90, 12)))).toBe(60);
    // 90 kg for 6 and 100 kg for 10: 100 * (40 / 30) / (38 / 30) * 0.6
    expect(kgFor(to, bench(set(90, 6), set(100, 10)))).toBe(62.5);
  });

  it("goes back to the reps asked by Epley", () => {
    // 100 kg for 8, asked for 12: 100 * (38 / 30) / (42 / 30) * 0.6 = 54.3
    expect(kgFor(to, bench(set(100, 8)), 12)).toBe(52.5);
  });

  it("counts at most 12 reps of the source", () => {
    expect(kgFor(to, bench(set(100, 30)))).toBe(kgFor(to, bench(set(100, 12))));
  });

  it("rounds down to the step", () => {
    expect(kgFor(to, bench(set(104)))).toBe(60);
    expect(kgFor(to, bench(set(104)), 8, 1)).toBe(62);
  });

  it("gives null under the empty bar, under a 4 kg dumbbell and under one step", () => {
    expect(kgFor(to, bench(set(34)))).toBe(20);
    expect(kgFor(to, bench(set(33)))).toBeNull();
    const db = (kg: number) => [on(3, "dumbbell-bench-press", set(kg)), bar];
    expect(kgFor("dumbbell-incline-bench-press", db(6))).toBe(4);
    expect(kgFor("dumbbell-incline-bench-press", db(5), 8, 1)).toBeNull();
    expect(kgFor("machine-chest-press", bench(set(8)))).toBeNull();
    expect(kgFor(to, bench(set(100)), 8, 0)).toBeNull();
  });

  it.each([
    [Number.NaN, 2.5],
    [8, Number.NaN],
    [0, 2.5],
  ])("gives null for %s reps and a step of %s", (repsMin, stepKg) => {
    expect(guess(to, bench(set(100)), repsMin, stepKg)).toBeNull();
  });
});

describe("firstWeight: one dumbbell or both", () => {
  const dumbbells = (kg: number) => on(3, "dumbbell-bench-press", set(kg));
  // Against a row of 1.0: 40 kg is 1.0 (one), 80 kg is 2.0 (both), 56 kg is 1.4 (unclear)
  const incline = "dumbbell-incline-bench-press";

  it("keeps the number of one dumbbell", () => {
    expect(kgFor("barbell-bench-press", [dumbbells(40), bar])).toBe(75);
    expect(kgFor(incline, [dumbbells(40), bar])).toBe(26);
  });

  it("halves both dumbbells before anything", () => {
    expect(kgFor("barbell-bench-press", [dumbbells(80), bar])).toBe(75);
    expect(kgFor(incline, [dumbbells(80), bar])).toBe(26);
  });

  it("halves when unclear, also a pair for a pair", () => {
    expect(kgFor(incline, [dumbbells(56), bar])).toBe(18);
    expect(kgFor("barbell-bench-press", [dumbbells(56), bar])).toBe(52.5);
  });

  it("is unclear with nothing to compare with", () => {
    expect(kgFor("barbell-bench-press", [dumbbells(40)])).toBe(37.5);
    expect(kgFor(incline, [dumbbells(40)])).toBe(12);
  });

  it("compares only with the last 60 days", () => {
    const log = [dumbbells(40), on(61, "barbell-bent-over-row", set(88))];
    expect(kgFor("barbell-bench-press", log)).toBe(37.5);
  });

  it.each(["barbell-bench-press", incline])(
    "gives %s the same or less for both when only dumbbells are known",
    (to) => {
      expect(kgFor(to, [dumbbells(80)])!).toBeLessThanOrEqual(kgFor(to, [dumbbells(40), bar])!);
      expect(kgFor(to, [dumbbells(40)])).toBe(to === incline ? 12 : 37.5);
    },
  );

  it("doesn't let the legs say that it is one dumbbell", () => {
    const press = on(3, "leg-press", set(400));
    expect(kgFor("barbell-bench-press", [dumbbells(40), press])).toBe(37.5);
    expect(kgFor("barbell-bench-press", [dumbbells(40), press, bar])).toBe(75);
  });

  it("doesn't let a lunge say that it is both", () => {
    const lunge = on(3, "dumbbell-forward-lunge", set(104));
    expect(kgFor("barbell-bench-press", [dumbbells(40), bar, lunge])).toBe(75);
  });

  it("halves two dumbbells in a lunge too", () => {
    // Against a row of 1.0, 52 kg in each hand is 2.0
    const lunge = on(3, "dumbbell-forward-lunge", set(52));
    expect(kgFor("leg-extension", [lunge, bar])).toBe(50);
  });

  it("goes by what the list says, not by the exercise", () => {
    const { two, ...single } = LIST["dumbbell-bench-press"]!;
    const list = { ...LIST, "dumbbell-bench-press": single };
    const to = { key: "barbell-bench-press", repsMin: 8, stepKg: 2.5 };
    expect(two).toBe(true);
    expect(firstWeight(to, [dumbbells(80), bar], TODAY, list)?.kg).toBe(150);
  });

  it.each(["barbell-bench-press", "machine-chest-press", incline])(
    "gives the same or less for %s when both are noted",
    (to) => {
      const one = kgFor(to, [dumbbells(40), bar])!;
      expect(kgFor(to, [dumbbells(80), bar])!).toBeLessThanOrEqual(one);
    },
  );
});

/**
 * Five made-up people. The expected weights are those of the review of the rules, made with these
 * shares. The guess may differ by one step. Its "nothing" must be nothing.
 */
describe("firstWeight: made-up people", () => {
  const log = (...done_: [string, number, number, number][]) =>
    done_.map(([key, kg, reps, age]) => on(age, key, set(kg, reps)));
  const anna = log(
    ["dumbbell-bench-press", 8, 10, 4],
    ["lat-pulldown", 25, 10, 4],
    ["leg-press", 60, 12, 6],
    ["dumbbell-seated-shoulder-press", 6, 10, 6],
  );
  const ben = log(
    ["machine-chest-press", 35, 10, 3],
    ["lat-pulldown", 35, 10, 3],
    ["leg-press", 80, 12, 3],
  );
  const carl = log(
    ["barbell-bench-press", 70, 8, 5],
    ["barbell-overhead-press", 40, 8, 3],
    ["barbell-back-squat", 90, 8, 5],
    ["barbell-bent-over-row", 60, 8, 3],
    ["barbell-curl", 30, 10, 3],
  );
  const dora = log(
    ["dumbbell-bench-press", 32, 10, 5],
    ["dumbbell-shoulder-press", 20, 10, 5],
    ["cable-seated-row", 40, 10, 5],
    ["dumbbell-curl", 16, 10, 5],
    ["leg-press", 100, 10, 5],
  );
  const emil = log(
    ["barbell-bench-press", 110, 6, 4],
    ["barbell-back-squat", 150, 6, 4],
    ["barbell-romanian-deadlift", 130, 8, 4],
    ["dumbbell-shoulder-press", 34, 8, 40],
  );

  it.each([
    ["Anna", anna, "machine-chest-press", 10],
    ["Anna", anna, "leg-extension", 10],
    ["Anna", anna, "cable-seated-row", 12.5],
    ["Ben", ben, "dumbbell-bench-press", 8],
    ["Ben", ben, "cable-seated-row", 20],
    ["Ben", ben, "barbell-back-squat", null],
    ["Carl", carl, "dumbbell-seated-shoulder-press", 14],
    ["Carl", carl, "leg-extension", 35],
    ["Carl", carl, "cable-overhead-triceps-extension", null],
    ["Dora", dora, "barbell-bench-press", 30],
    ["Dora", dora, "machine-shoulder-press", 15],
    ["Dora", dora, "dumbbell-incline-bench-press", 10],
    ["Emil", emil, "barbell-front-squat", 85],
    ["Emil", emil, "barbell-overhead-press", 50],
    ["Emil", emil, "barbell-deadlift", null],
  ])("%s: %#", (_, workouts, to, expected) => {
    const kg = kgFor(to, workouts);
    if (expected === null) expect(kg).toBeNull();
    else expect(Math.abs(kg! - expected)).toBeLessThanOrEqual(stepOf(to));
  });
});

describe("firstWeight: there and back", () => {
  it("never grows", () => {
    const keys = Object.keys(LIST);
    let pairs = 0;
    for (const a of keys) {
      for (const b of keys) {
        for (const kg of a === b ? [] : [20, 40, 60, 100]) {
          const there = kgFor(b, [on(3, a, set(kg))]);
          if (there === null) continue;
          const back = kgFor(a, [on(2, b, set(there))]);
          if (back === null) continue;
          pairs++;
          expect({ a, b, grew: back > kg }).toEqual({ a, b, grew: false });
        }
      }
    }
    expect(pairs).toBeGreaterThan(50);
  });
});
