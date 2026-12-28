import { byId } from "../src/catalog/types";
import { routineExercise, type RoutineExercise } from "../src/core/routineTypes";
import { baseTarget, timedTarget } from "../src/core/targets";
import type { LoggedSet } from "../src/core/targetTypes";
import type { ExerciseCoachingSignal, ExerciseRecentSessionSet } from "../src/sparkyfitness/types";

/** Three sets of 8 to 12 reps, or of 30 to 60 seconds. */
function exerciseOf(id: string): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return routineExercise(found);
}

const bench = exerciseOf("barbell-bench-press");
const dumbbells = exerciseOf("dumbbell-bench-press");
const pullUp = exerciseOf("assisted-pull-up");
const pushUp = exerciseOf("push-up");
const plank = exerciseOf("plank");
const carry = exerciseOf("dumbbell-farmers-walk");

const noAnswers: ExerciseCoachingSignal = {
  exercise_id: "7",
  last_performed_date: "2026-12-15",
  days_since_last_performed: 3,
  last_difficulty: null,
  last_pain: null,
  too_easy_streak: 0,
  too_hard_streak: 0,
  pain_streak: 0,
  avg_rpe: null,
  avg_rir: null,
  sessions_in_variation_window: 1,
};
const hardOnce = { last_difficulty: "too_hard", too_hard_streak: 1 } as const;
const hardTwice = { last_difficulty: "too_hard", too_hard_streak: 2 } as const;
const easyTwice = { last_difficulty: "too_easy", too_easy_streak: 2 } as const;
const pain = { last_pain: "exercise", pain_streak: 2 } as const;

type Answers = Partial<ExerciseCoachingSignal>;
type Row = [string, RoutineExercise, number, number[], Answers, number, number[]];

function session(
  kg: number | null,
  reps: number[],
  setType = "normal",
): ExerciseRecentSessionSet[] {
  return reps.map((count, i) => ({ setNumber: i + 1, setType, weight: kg, reps: count }));
}

const setsOf = (kg: number, reps: number[]) =>
  reps.map((count) => ({ kg, reps: count, seconds: null }));

describe("baseTarget", () => {
  it("has a step of 2.5 kg for the bench press and of 5 kg for the assisted machine", () => {
    expect([bench, dumbbells, pullUp, pushUp].map((e) => e.stepKg)).toEqual([2.5, 2, 5, 0]);
  });

  it.each<Row>([
    ["one more rep", bench, 40, [10, 9, 9], {}, 40, [11, 10, 10]],
    ["all at the top", bench, 40, [12, 12, 12], {}, 42.5, [8, 8, 8]],
    ["no reps left", bench, 40, [12, 12, 12], { avg_rir: 0, avg_rpe: 10 }, 42.5, [8, 8, 8]],
    ["two of three sets", bench, 40, [12, 12], {}, 40, [12, 12, 8]],
    ["too hard once", bench, 40, [12, 12, 12], hardOnce, 40, [12, 12, 12]],
    ["too hard twice", bench, 40, [10, 9, 9], hardTwice, 35, [10, 9, 9]],
    ["pain, which is not ours to answer", bench, 40, [10, 9, 9], pain, 40, [11, 10, 10]],
    ["too easy twice", bench, 40, [10, 9, 9], easyTwice, 42.5, [8, 8, 8]],
    ["no weight", pushUp, 0, [12, 12, 12], {}, 0, [12, 12, 12]],
    ["dumbbells, too hard twice", dumbbells, 20, [10, 9, 9], hardTwice, 18, [10, 9, 9]],
    ["help, all at the top", pullUp, 30, [12, 12, 12], {}, 25, [8, 8, 8]],
    ["help, one more rep", pullUp, 30, [10, 9, 9], {}, 30, [11, 10, 10]],
    ["help, too hard twice", pullUp, 30, [10, 9, 9], hardTwice, 35, [10, 9, 9]],
    ["the last step of help", pullUp, 5, [12, 12, 12], {}, 5, [12, 12, 12]],
    // Not in the table of the plan
    ["the last step of help, too easy twice", pullUp, 5, [10, 9, 9], easyTwice, 5, [11, 10, 10]],
    ["the last step of help, too hard twice", pullUp, 5, [10, 9, 9], hardTwice, 10, [10, 9, 9]],
    ["no help left", pullUp, 0, [12, 12, 12], {}, 0, [12, 12, 12]],
    ["a weight without a step", pushUp, 10, [12, 12, 12], {}, 10, [12, 12, 12]],
    ["the empty bar, too hard twice", bench, 20, [10, 9, 9], hardTwice, 20, [10, 9, 9]],
    ["help, two of three sets, too easy twice", pullUp, 30, [12, 12], easyTwice, 25, [8, 8, 8]],
    ["help, one of three sets, too hard twice", pullUp, 30, [10], hardTwice, 35, [10, 10, 10]],
  ])("%s", (_case, e, kg, last, answers, nextKg, nextReps) => {
    expect(baseTarget(e, [session(kg, last)], { ...noAnswers, ...answers })).toEqual({
      sets: setsOf(nextKg, nextReps),
      last: setsOf(kg, last),
      why: "",
      from: "rule",
    });
  });

  it("leaves warm-ups and drop sets out", () => {
    const past = [
      [...session(20, [15], "warmup"), ...session(40, [10, 9, 9]), ...session(30, [8], "drop")],
    ];
    expect(baseTarget(bench, past, null)).toEqual({
      sets: setsOf(40, [11, 10, 10]),
      last: setsOf(40, [10, 9, 9]),
      why: "",
      from: "rule",
    });
  });

  it.each([
    ["no workout", []],
    ["only a warm-up", [session(20, [15], "warmup")]],
  ])("starts at the bottom of the range with %s", (_case, past) => {
    const start = { sets: setsOf(0, [8, 8, 8]), last: [], why: "", from: "rule" };
    expect(baseTarget(bench, past, null)).toEqual(start);
    expect(baseTarget(pullUp, past, noAnswers)).toEqual(start);
  });

  it("moves each set from its own weight", () => {
    const top = (kgs: number[]) => [kgs.flatMap((kg) => session(kg, [12]))];
    const kgOf = (e: RoutineExercise, kgs: number[]) =>
      baseTarget(e, top(kgs), null).sets.map(({ kg, reps }) => [kg, reps]);
    expect(kgOf(bench, [40, 45, 50])).toEqual([
      [42.5, 8],
      [47.5, 8],
      [52.5, 8],
    ]);
    // The last step of help stays, so its reps stay too
    expect(kgOf(pullUp, [15, 10, 5])).toEqual([
      [10, 8],
      [5, 8],
      [5, 12],
    ]);
  });

  it("reads a missing weight as none", () => {
    expect(baseTarget(pushUp, [session(null, [10, 9, 9])], null)).toMatchObject({
      sets: setsOf(0, [11, 10, 10]),
      last: setsOf(0, [10, 9, 9]),
    });
  });

  it("gives a set without a weight the one of the set before it, as SparkyFitness does", () => {
    const next = (e: RoutineExercise, kg: number) =>
      baseTarget(e, [[...session(kg, [12]), ...session(null, [12, 12])]], null).sets;
    expect(next(bench, 40)).toEqual(setsOf(42.5, [8, 8, 8]));
    expect(next(pushUp, 10)).toEqual(setsOf(10, [12, 12, 12]));
    // On an assisted machine it is a set without help, which is the hardest
    expect(next(pullUp, 10)).toEqual([...setsOf(5, [8]), ...setsOf(0, [12, 12])]);
  });

  it.each<Row>([
    ["the weight goes up", bench, 40, [5, 5, 5], {}, 42.5, [5, 5, 5]],
    ["too easy twice", bench, 40, [5, 4, 4], easyTwice, 42.5, [5, 5, 5]],
    ["less help", pullUp, 30, [5, 5, 5], {}, 25, [5, 5, 5]],
    ["not there yet", bench, 40, [3, 3, 3], {}, 40, [4, 4, 4]],
  ])("never asks for less than 5 reps with a new weight in a range of 5 to 5: %s", (...row) => {
    const [, e, kg, last, answers, nextKg, nextReps] = row;
    const fives = { ...e, repsMin: 5, repsMax: 5 };
    const { sets } = baseTarget(fives, [session(kg, last)], { ...noAnswers, ...answers });
    expect(sets).toEqual(setsOf(nextKg, nextReps));
  });

  it("starts a set without a weight at 5 reps too, when the weight before it went up", () => {
    const past = [[...session(40, [5]), ...session(null, [5, 5])]];
    const { sets } = baseTarget({ ...bench, repsMin: 5, repsMax: 5 }, past, null);
    expect(sets).toEqual(setsOf(42.5, [5, 5, 5]));
  });

  it.each<[string, ExerciseRecentSessionSet[][]]>([
    ["one workout with only a warm-up", [session(20, [15], "warmup")]],
    ["two of them", [session(20, [15], "warmup"), session(30, [8], "drop")]],
    ["a workout without sets", [[]]],
  ])("goes back to the last working set after %s", (_case, skipped) => {
    const past = [...skipped, session(40, [10, 9, 9]), session(60, [12, 12, 12])];
    expect(baseTarget(bench, past, null)).toEqual({
      sets: setsOf(40, [11, 10, 10]),
      last: setsOf(40, [10, 9, 9]),
      why: "",
      from: "rule",
    });
  });

  it.each<Row>([
    ["6 reps before", bench, 57.5, [6, 6, 6], {}, 47.5, [12, 12, 12]],
    ["4 reps too few", bench, 57.5, [8, 8, 8], {}, 50, [12, 12, 12]],
    ["3 reps too few", bench, 57.5, [9, 9, 9], {}, 57.5, [12, 12, 12]],
    ["two of three sets", bench, 57.5, [6, 6], {}, 47.5, [12, 12, 12]],
    ["too easy twice", bench, 57.5, [6, 6, 6], easyTwice, 47.5, [12, 12, 12]],
    ["too hard twice", bench, 57.5, [6, 6, 6], hardTwice, 47.5, [12, 12, 12]],
    ["down to the empty bar", bench, 25, [3, 3, 3], {}, 20, [12, 12, 12]],
    ["the empty bar already", bench, 20, [6, 6, 6], {}, 20, [12, 12, 12]],
    ["a bar under the empty one", bench, 15, [6, 6, 6], {}, 15, [12, 12, 12]],
    ["the lightest dumbbells", dumbbells, 4, [1, 1, 1], {}, 2, [12, 12, 12]],
    ["the lightest dumbbells already", dumbbells, 2, [6, 6, 6], {}, 2, [12, 12, 12]],
    ["one step more help", pullUp, 30, [6, 6, 6], {}, 35, [12, 12, 12]],
    ["one step more help, too easy twice", pullUp, 30, [6, 6, 6], easyTwice, 35, [12, 12, 12]],
    ["no help", pullUp, 0, [6, 6, 6], {}, 0, [12, 12, 12]],
    ["no weight", pushUp, 0, [6, 6, 6], {}, 0, [12, 12, 12]],
    ["a weight without a step", pushUp, 10, [6, 6, 6], {}, 10, [12, 12, 12]],
  ])("goes down to a weight for a new range of 12 to 15: %s", (...row) => {
    const [, e, kg, last, answers, nextKg, nextReps] = row;
    const more = { ...e, repsMin: 12, repsMax: 15 };
    expect(baseTarget(more, [session(kg, last)], { ...noAnswers, ...answers })).toEqual({
      sets: setsOf(nextKg, nextReps),
      last: setsOf(kg, last),
      why: "",
      from: "rule",
    });
  });

  it("goes down at least one whole step from a weight between two steps", () => {
    // By the formula it would be 20 kg, which is only half a step
    const e = { ...dumbbells, stepKg: 4, repsMin: 24, repsMax: 30 };
    const { sets } = baseTarget(e, [session(22, [20, 20, 20])], null);
    expect(sets).toEqual(setsOf(16, [24, 24, 24]));
  });

  it("goes up step by step in a new range with fewer reps", () => {
    const fewer = { ...bench, repsMin: 4, repsMax: 6 };
    expect(baseTarget(fewer, [session(50, [12, 12, 12])], null).sets).toEqual(
      setsOf(52.5, [4, 4, 4]),
    );
    expect(
      baseTarget(fewer, [session(50, [12, 12, 12])], { ...noAnswers, ...hardOnce }).sets,
    ).toEqual(setsOf(50, [12, 12, 12]));
  });

  it("takes the new weight from the best set, and no set goes up to it", () => {
    const more = { ...bench, repsMin: 12, repsMax: 15 };
    const past = [[...session(60, [5]), ...session(50, [8]), ...session(40, [12])]];
    expect(baseTarget(more, past, null).sets).toEqual([
      ...setsOf(50, [12, 12]),
      ...setsOf(40, [13]),
    ]);
    // The best set has reps enough
    const light = [[...session(50, [12]), ...session(52.5, [6]), ...session(50, [12])]];
    expect(baseTarget(more, light, null).sets.map(({ kg }) => kg)).toEqual([50, 52.5, 50]);
  });

  it("gives each set one step more help in a new range", () => {
    const more = { ...pullUp, sets: 4, repsMin: 12, repsMax: 15 };
    const past = [[...session(30, [6]), ...session(35, [5]), ...session(40, [4])]];
    expect(baseTarget(more, past, null).sets).toEqual([
      ...setsOf(35, [12]),
      ...setsOf(40, [12]),
      ...setsOf(45, [12, 12]),
    ]);
  });

  it.each<Row>([
    ["at the top", pullUp, 30, [12, 12, 12], {}, 30, [12, 12, 12]],
    ["too hard twice", pullUp, 30, [10, 9, 9], hardTwice, 30, [10, 9, 9]],
    ["too easy twice", pullUp, 30, [10, 9, 9], easyTwice, 30, [11, 10, 10]],
    ["far under the range", pullUp, 30, [3, 3, 3], {}, 30, [8, 8, 8]],
  ])("keeps the help when it has no step: %s", (_case, e, kg, last, answers, nextKg, nextReps) => {
    const signal = { ...noAnswers, ...answers };
    const { sets } = baseTarget({ ...e, stepKg: 0 }, [session(kg, last)], signal);
    expect(sets).toEqual(setsOf(nextKg, nextReps));
  });

  it("repeats the help of the set before it when it has no step, as with a weight", () => {
    const past = [[...session(30, [10]), ...session(null, [9, 9])]];
    expect(baseTarget({ ...pullUp, stepKg: 0 }, past, null).sets).toEqual(setsOf(30, [11, 10, 10]));
  });

  it("keeps each weight in a new range when there is no step, or no reps with a weight", () => {
    const kgOf = (e: RoutineExercise, last: ExerciseRecentSessionSet[]) =>
      baseTarget({ ...e, repsMin: 12, repsMax: 15 }, [last], null).sets.map(({ kg }) => kg);
    const mixed = [...session(30, [6]), ...session(35, [7]), ...session(40, [1])];
    expect(kgOf({ ...pullUp, stepKg: 0 }, mixed)).toEqual([30, 35, 40]);
    expect(kgOf(pushUp, mixed)).toEqual([30, 35, 40]);
    const noReps = session(40, [6, 6]).map((set) => ({ ...set, reps: null }));
    expect(kgOf(bench, [...noReps, ...session(0, [6])])).toEqual([40, 40, 0]);
  });

  it.each<[string, RoutineExercise, number]>([
    ["a barbell", bench, 60],
    ["dumbbells", dumbbells, 20],
    ["help", pullUp, 30],
    ["no weight", pushUp, 0],
  ])("keeps the weight after one bad day: %s", (_case, e, kg) => {
    const past = [session(kg, [4, 4, 4]), session(kg, [10, 10, 10])];
    expect(baseTarget(e, past, null).sets).toEqual(setsOf(kg, [8, 8, 8]));
  });

  it("lowers the weight after two bad days in a row", () => {
    const bad = session(60, [4, 4, 4]);
    const past = [bad, bad, session(60, [10, 10, 10])];
    expect(baseTarget(bench, past, null).sets).toEqual(setsOf(52.5, [8, 8, 8]));
  });

  it("lowers the weight for a new range after a good workout too", () => {
    const more = { ...bench, repsMin: 12, repsMax: 15 };
    const past = [session(57.5, [6, 6, 6]), session(57.5, [7, 7, 7])];
    expect(baseTarget(more, past, null).sets).toEqual(setsOf(47.5, [12, 12, 12]));
  });

  it("has as many sets as the routine", () => {
    const past = [session(40, [10, 9, 9])];
    expect(baseTarget({ ...bench, sets: 2 }, past, null).sets).toEqual(setsOf(40, [11, 10]));
    expect(baseTarget({ ...bench, sets: 4 }, past, null).sets).toEqual(setsOf(40, [11, 10, 10, 8]));
  });
});

describe("timedTarget", () => {
  const held = (kg: number, seconds: (number | null)[], warmup = false): LoggedSet[] =>
    seconds.map((count) => ({ kg, reps: null, seconds: count, warmup }));
  const timedSets = (kg: number, seconds: number[]) =>
    seconds.map((count) => ({ kg, reps: null, seconds: count }));

  it.each<[string, RoutineExercise, number, number[], number, number[]]>([
    ["5 seconds more", plank, 0, [30, 30, 30], 0, [35, 35, 35]],
    ["not past the top", plank, 0, [60, 58, 55], 0, [60, 60, 60]],
    ["the top without a weight", plank, 0, [60, 60, 60], 0, [60, 60, 60]],
    ["two of three sets", plank, 0, [40, 40], 0, [40, 40, 40]],
    // Not in the list of the plan
    ["under the range", plank, 0, [20, 40, 40], 0, [30, 45, 45]],
    ["seconds before the weight", carry, 20, [60, 60, 55], 20, [60, 60, 60]],
    ["the weight at the top", carry, 20, [60, 60, 60], 22, [30, 30, 30]],
    ["the top with a set missing", carry, 20, [60, 60], 20, [60, 60, 60]],
    ["the top of a carry without a weight", carry, 0, [60, 60, 60], 0, [60, 60, 60]],
  ])("%s", (_case, e, kg, last, nextKg, nextSeconds) => {
    expect(timedTarget(e, held(kg, last), null)).toEqual({
      sets: timedSets(nextKg, nextSeconds),
      last: timedSets(kg, last),
      why: "",
      from: "timed",
    });
  });

  it("doesn't let an extra set hold the weight back", () => {
    const { sets } = timedTarget(carry, held(20, [60, 60, 60, 40]), null);
    expect(sets).toEqual(timedSets(22, [30, 30, 30]));
  });

  it("starts at the bottom of the range", () => {
    const start = { sets: timedSets(0, [30, 30, 30]), last: [], why: "", from: "timed" };
    expect(timedTarget(plank, [], null)).toEqual(start);
    expect(timedTarget(plank, held(0, [20], true), null)).toEqual(start);
  });

  it.each<[string, RoutineExercise, number, number[], Answers, number[]]>([
    ["too hard once", plank, 0, [45, 40, 40], hardOnce, [45, 40, 40]],
    ["too hard twice", plank, 0, [45, 40, 40], hardTwice, [40, 35, 35]],
    ["too hard once at the top", carry, 20, [60, 60, 60], hardOnce, [60, 60, 60]],
    ["too hard twice at the top", carry, 20, [60, 60, 60], hardTwice, [55, 55, 55]],
    ["too hard once under the range", plank, 0, [20, 20, 20], hardOnce, [20, 20, 20]],
    ["too hard twice at the bottom", plank, 0, [30, 30, 30], hardTwice, [25, 25, 25]],
    ["too hard twice near 10 seconds", plank, 0, [12, 10, 8], hardTwice, [10, 10, 8]],
    ["too hard twice with a set missing", plank, 0, [40, 40], hardTwice, [35, 35, 35]],
    [
      "an old answer",
      plank,
      0,
      [40, 40, 40],
      { ...hardTwice, days_since_last_performed: 60 },
      [45, 45, 45],
    ],
    ["too hard once with a pain", plank, 0, [40, 40, 40], { ...hardOnce, ...pain }, [40, 40, 40]],
    ["pain, which is not ours to answer", plank, 0, [40, 40, 40], pain, [45, 45, 45]],
  ])("%s", (_case, e, kg, last, answers, next) => {
    const signal = { ...noAnswers, ...answers };
    expect(timedTarget(e, held(kg, last), signal).sets).toEqual(timedSets(kg, next));
  });

  it("counts a warm-up or a set without seconds as not done", () => {
    const last = [...held(0, [20], true), ...held(0, [40, null, 40])];
    expect(timedTarget(plank, last, null)).toMatchObject({
      sets: timedSets(0, [40, 40, 40]),
      last: timedSets(0, [40, 40]),
    });
  });
});
