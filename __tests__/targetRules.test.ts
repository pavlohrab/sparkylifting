import { NO_ADAPTIVE_ADJUSTMENT, adaptiveAdjustmentForMode } from "../src/sparkyfitness/adaptiveCoaching";
import { isWarmupOrDropSetType } from "../src/sparkyfitness/dropSetCalculator";
import {
  PROGRESSION_HISTORY_SESSIONS,
  boundedDoubleProgressionTop,
  boundedRepRangeMin,
  doubleProgressionBottom,
  doubleProgressionRangeProblem,
  type ExerciseProgressionConfig,
  type ExerciseSessionPerformance,
} from "../src/sparkyfitness/progression";
import { distributeProgressionReps, evaluateProgression } from "../src/sparkyfitness/progressionEngine";
import { resolveLiveSetTargets, type LiveExerciseConfig } from "../src/sparkyfitness/setTargets";
import type { ExerciseCoachingSignal, ExerciseRecentSessionSet } from "../src/sparkyfitness/types";

describe("the next target, for 8 to 12 reps in steps of 2.5 kg after 40 kg", () => {
  const noAnswers: ExerciseCoachingSignal = {
    exercise_id: "press",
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
  const pain = { last_pain: "exercise", pain_streak: 1 } as const;
  const painInSession = { last_pain: "session", pain_streak: 1 } as const;

  /** Today's working weight and reps after last time's sets, all at `at` kg. */
  function next(
    last: number[],
    answers: Partial<ExerciseCoachingSignal>,
    { at = 40, dropReps }: { at?: number; dropReps?: number } = {},
  ) {
    const today = ["normal", "normal", "normal", ...(dropReps ? ["drop"] : [])];
    const before = [
      ...last.map((reps) => ({ setType: "normal", weight: at, reps })),
      ...(dropReps ? [{ setType: "drop", weight: at - 10, reps: dropReps }] : []),
    ];
    const { values } = resolveLiveSetTargets(
      {
        id: "1",
        exercise_id: "press",
        sets: today.map((set_type, i) => ({ id: i + 1, set_type, weight: null, reps: null })),
      },
      before.map((set, i) => ({ setNumber: i + 1, ...set })),
      {
        plannedSetValues: {},
        weightUnit: "kg",
        exerciseConfigs: {
          "1": {
            progression_mode: "double_progression",
            rep_range_min: 8,
            rep_goal: 12,
            increment_type: "weight",
            increment_value: 2.5,
          },
        },
        coachingSignals: { press: { ...noAnswers, ...answers } },
      },
    );
    const working = values.slice(0, 3);
    return { weights: working.map((set) => set.weight), reps: working.map((set) => set.reps) };
  }

  test.each([
    ["", [10, 9, 9], {}, 40, [11, 10, 10]],
    ["", [12, 12, 12], {}, 42.5, [8, 8, 8]],
    [" (two of three sets)", [12, 12], {}, 40, [12, 12, 8]],
    [", too hard once", [12, 12, 12], hardOnce, 40, [12, 12, 12]],
    [", too hard twice", [10, 9, 9], hardTwice, 35, [10, 9, 9]],
    [", pain in the exercise", [10, 9, 9], pain, 35, [10, 9, 9]],
    [", too easy twice", [10, 9, 9], easyTwice, 42.5, [8, 8, 8]],
  ])("last time%s %j", (_answer, last, answers, weight, reps) => {
    expect(next(last, answers)).toEqual({ weights: [weight, weight, weight], reps });
  });

  // More cases of the rules, which the table of the plan does not have.
  test.each([
    ["pain in the session, exercise not named", [12, 12, 12], painInSession, {}, 40, [12, 12, 12]],
    ["too hard twice, but 22 days ago", [10, 9, 9], { ...hardTwice, days_since_last_performed: 22 }, {}, 40, [11, 10, 10]],
    // 90% of 12 kg rounds down to 10 kg, which is less than one step of 2.5 kg lighter.
    ["pain in the exercise at 12 kg", [10, 9, 9], pain, { at: 12 }, 9.5, [10, 9, 9]],
    ["a drop set of 8 reps after three sets at the top", [12, 12, 12], {}, { dropReps: 8 }, 42.5, [8, 8, 8]],
    ["a drop set of 12 reps in place of the third set", [12, 12], {}, { dropReps: 12 }, 40, [12, 12, 8]],
  ])("%s: %j", (_case, last, answers, options, weight, reps) => {
    expect(next(last, answers, options)).toEqual({ weights: [weight, weight, weight], reps });
  });
});

test("the rules look at 7 sessions", () => {
  expect(PROGRESSION_HISTORY_SESSIONS).toBe(7);
});

test("warm-ups and drop sets are no working sets", () => {
  expect(["warmup", "drop", "normal", "failure", null].map(isWarmupOrDropSetType)).toEqual([
    true,
    true,
    false,
    false,
    false,
  ]);
});

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessServer/tests/doubleProgression.test.ts
// Copyright and license: see LICENSE. Changes: the imports, and without the test of a workout program file.
// 3 working sets of 8-12 reps, +2.5 kg once every set reached 12.
const config: ExerciseProgressionConfig = {
  progressionMode: 'double_progression',
  targetSets: 3,
  repGoal: 12,
  repRangeMin: 8,
  incrementType: 'weight',
  incrementValue: 2.5,
  weightUnit: 'kg',
};

function session(
  weight: number,
  reps: readonly number[]
): ExerciseSessionPerformance {
  return {
    baseWeight: weight,
    sets: reps.map((r, i) => ({ setNumber: i + 1, reps: r, weight })),
  };
}

function lastSession(
  weight: number,
  reps: readonly number[],
  earlier: readonly ExerciseSessionPerformance[] = []
) {
  return { ...session(weight, reps), earlierSessions: [...earlier] };
}

describe('double progression: reps climb through the range', () => {
  it('adds one rep to every set at the same weight', () => {
    const result = evaluateProgression(config, lastSession(40, [8, 8, 8]));
    expect(result.status).toBe('PROGRESSION_REPS_INCREASE');
    expect(result.suggestedWeight).toBe(40);
    expect(result.repTargets).toEqual([9, 9, 9]);
  });

  it('raises each set from its own reps and never past the top', () => {
    const result = evaluateProgression(config, lastSession(40, [12, 11, 10]));
    expect(result.status).toBe('PROGRESSION_REPS_INCREASE');
    expect(result.repTargets).toEqual([12, 12, 11]);
  });

  it('uses the rep step and stops at the top of the range', () => {
    const result = evaluateProgression(
      { ...config, repStep: 3 },
      lastSession(40, [8, 10, 10])
    );
    expect(result.repTargets).toEqual([11, 12, 12]);
  });

  it('starts a set with no counterpart last time at the bottom', () => {
    const result = evaluateProgression(
      { ...config, targetSets: 4 },
      lastSession(40, [9, 9, 9])
    );
    expect(result.repTargets).toEqual([10, 10, 10, 8]);
  });

  it('keeps climbing on the first session after a weight increase', () => {
    const result = evaluateProgression(
      config,
      lastSession(42.5, [8, 8, 8], [session(40, [12, 12, 12])])
    );
    expect(result.status).toBe('PROGRESSION_REPS_INCREASE');
    expect(result.repTargets).toEqual([9, 9, 9]);
  });
});

describe('double progression: weight goes up once every set reached the top', () => {
  it('adds the increment and starts again at the bottom', () => {
    const result = evaluateProgression(config, lastSession(40, [12, 12, 12]));
    expect(result.goalAchieved).toBe(true);
    expect(result.status).toBe('PROGRESSION_WEIGHT_INCREASE');
    expect(result.suggestedWeight).toBe(42.5);
    expect(result.suggestedRepGoal).toBe(8);
    expect(result.repTargets).toEqual([8, 8, 8]);
  });

  it('does not go up while one set is still below the top', () => {
    const result = evaluateProgression(config, lastSession(40, [12, 12, 11]));
    expect(result.status).toBe('PROGRESSION_REPS_INCREASE');
    expect(result.suggestedWeight).toBe(40);
    expect(result.repTargets).toEqual([12, 12, 12]);
  });

  it('does not go up when a working set is missing', () => {
    const result = evaluateProgression(config, lastSession(40, [12, 12]));
    expect(result.status).not.toBe('PROGRESSION_WEIGHT_INCREASE');
    expect(result.repTargets).toEqual([12, 12, 8]);
  });

  it('uses 8 to 12 when the range is left empty, as the editors show', () => {
    const empty = { ...config, repGoal: null, repRangeMin: null };
    const atTop = evaluateProgression(empty, lastSession(40, [12, 12, 12]));
    expect(atTop.status).toBe('PROGRESSION_WEIGHT_INCREASE');
    expect(atTop.repTargets).toEqual([8, 8, 8]);

    const climbing = evaluateProgression(empty, lastSession(40, [11, 10, 9]));
    expect(climbing.status).toBe('PROGRESSION_REPS_INCREASE');
    expect(climbing.repTargets).toEqual([12, 11, 10]);
  });

  it('keeps the bottom at least one rep under the top', () => {
    // An empty bottom (8) under a top of 6 works from 5.
    const result = evaluateProgression(
      { ...config, repGoal: 6, repRangeMin: null },
      lastSession(40, [6, 6, 6])
    );
    expect(result.status).toBe('PROGRESSION_WEIGHT_INCREASE');
    expect(result.repTargets).toEqual([5, 5, 5]);
  });
});

describe('double progression: missed sessions', () => {
  it('holds the weight when the reps did not go up (failure handling off)', () => {
    const result = evaluateProgression(
      config,
      lastSession(40, [10, 10, 9], [session(40, [10, 10, 9])])
    );
    expect(result.goalAchieved).toBe(false);
    expect(result.status).toBe('MAINTAIN_TARGET');
    expect(result.suggestedWeight).toBe(40);
    expect(result.repTargets).toEqual([11, 11, 10]);
  });

  it('counts fewer reps than last time as a miss', () => {
    const result = evaluateProgression(
      { ...config, failuresAllowed: 2 },
      lastSession(40, [10, 9, 9], [session(40, [10, 10, 9])])
    );
    expect(result.status).toBe('FAILURE_HOLD');
    expect(result.consecutiveFailures).toBe(1);
  });

  it('counts a set below the bottom as a miss, also at a new weight', () => {
    const result = evaluateProgression(
      { ...config, failuresAllowed: 1 },
      lastSession(42.5, [8, 7, 6], [session(40, [12, 12, 12])])
    );
    expect(result.status).toBe('FAILURE_HOLD');
    expect(result.consecutiveFailures).toBe(1);
    expect(result.repTargets).toEqual([9, 8, 8]);
  });

  it('deloads once the misses in a row exceed the failures allowed', () => {
    // 29 -> 29 -> 28 -> 28 reps at 40 kg: three misses, two allowed.
    const result = evaluateProgression(
      { ...config, failuresAllowed: 2, deloadPercent: 10 },
      lastSession(
        40,
        [10, 9, 9],
        [
          session(40, [10, 9, 9]),
          session(40, [10, 10, 9]),
          session(40, [10, 10, 9]),
          session(40, [10, 9, 9]),
        ]
      )
    );
    expect(result.status).toBe('DELOAD');
    expect(result.consecutiveFailures).toBe(3);
    // 36 kg rounded down to a loadable 2.5 kg step.
    expect(result.suggestedWeight).toBe(35);
    // With less weight the reps keep climbing from the last session.
    expect(result.repTargets).toEqual([11, 10, 10]);
  });

  it('takes 5% off when no deload percentage is set', () => {
    // 3 misses at 42.5 kg after reaching the top at 40 kg; two allowed.
    const result = evaluateProgression(
      { ...config, failuresAllowed: 2 },
      lastSession(
        42.5,
        [9, 8, 8],
        [
          session(42.5, [9, 8, 8]),
          session(42.5, [9, 9, 8]),
          session(42.5, [9, 9, 8]),
          session(42.5, [8, 7, 6]),
        ]
      )
    );
    expect(result.status).toBe('DELOAD');
    expect(result.loadFactor).toBeCloseTo(0.95);
    // 40.375 kg rounded down: back to the 40 kg the sets reached the top with.
    expect(result.suggestedWeight).toBe(40);
    expect(result.repTargets).toEqual([10, 9, 9]);
  });

  it('ends the run of misses at a session with more reps', () => {
    const result = evaluateProgression(
      { ...config, failuresAllowed: 1 },
      lastSession(
        40,
        [10, 10, 9],
        [session(40, [10, 10, 9]), session(40, [10, 9, 9])]
      )
    );
    expect(result.status).toBe('FAILURE_HOLD');
    expect(result.consecutiveFailures).toBe(1);
  });

  it('ends the run of misses at another weight', () => {
    const result = evaluateProgression(
      { ...config, failuresAllowed: 1 },
      lastSession(
        40,
        [9, 9, 9],
        [session(40, [9, 9, 9]), session(37.5, [12, 12, 12])]
      )
    );
    // 27 -> 27 at 40 kg is one miss; the 37.5 kg session is not compared.
    expect(result.status).toBe('FAILURE_HOLD');
    expect(result.consecutiveFailures).toBe(1);
  });
});

describe('distributeProgressionReps with double progression', () => {
  it('passes the per-set targets through on a hold too', () => {
    const result = evaluateProgression(
      config,
      lastSession(40, [10, 10, 9], [session(40, [10, 10, 9])])
    );
    expect(distributeProgressionReps(result, 'double_progression', 3)).toEqual([
      11, 11, 10,
    ]);
  });
});

describe('double progression in the live set targets', () => {
  const liveConfig: LiveExerciseConfig = {
    progression_mode: 'double_progression',
    rep_goal: 12,
    rep_range_min: 8,
    rep_step: 1,
    // A stored rep increment type does not turn the weight step into reps.
    increment_type: 'reps',
    increment_value: 2.5,
  };
  const exercise = {
    id: 'ex-1',
    exercise_id: 'lib-1',
    sets: [
      { id: 'w', set_type: 'warmup', weight: null, reps: null },
      { id: 1, set_type: 'normal', weight: null, reps: null },
      { id: 2, set_type: 'normal', weight: null, reps: null },
      { id: 3, set_type: 'normal', weight: null, reps: null },
    ],
  };
  const previous = (
    weight: number,
    reps: readonly number[]
  ): ExerciseRecentSessionSet[] => [
    { setNumber: 1, setType: 'warmup', weight: 20, reps: 10 },
    ...reps.map((r, i) => ({
      setNumber: i + 2,
      setType: 'normal',
      weight,
      reps: r,
    })),
  ];
  const sources = {
    plannedSetValues: {},
    exerciseConfigs: { 'ex-1': liveConfig },
    weightUnit: 'kg' as const,
  };

  it('suggests one more rep per working set at the same weight', () => {
    const targets = resolveLiveSetTargets(
      exercise,
      previous(40, [10, 9, 9]),
      sources,
      []
    );
    expect(targets.values.slice(1).map((v) => v.weight)).toEqual([40, 40, 40]);
    expect(targets.values.slice(1).map((v) => v.reps)).toEqual([11, 10, 10]);
    // The warm-up keeps last time's reps.
    expect(targets.values[0]!.reps).toBe(10);
  });

  it('adds the weight step and starts again at the bottom', () => {
    const targets = resolveLiveSetTargets(
      exercise,
      previous(40, [12, 12, 12]),
      sources,
      []
    );
    expect(targets.progressionIncrementKg).toBe(2.5);
    expect(targets.values.slice(1).map((v) => v.weight)).toEqual([
      42.5, 42.5, 42.5,
    ]);
    expect(targets.values.slice(1).map((v) => v.reps)).toEqual([8, 8, 8]);
  });

  it('does not add weight for sets logged as easy (RPE) at the bottom', () => {
    const easy: ExerciseCoachingSignal = {
      exercise_id: 'lib-1',
      last_performed_date: '2026-12-15',
      days_since_last_performed: 3,
      last_difficulty: null,
      last_pain: null,
      too_easy_streak: 0,
      too_hard_streak: 0,
      pain_streak: 0,
      avg_rpe: 6,
      avg_rir: null,
      sessions_in_variation_window: 1,
    };
    const targets = resolveLiveSetTargets(
      exercise,
      previous(40, [8, 8, 8]),
      { ...sources, coachingSignals: { 'lib-1': easy } },
      []
    );
    expect(targets.progressionIncrementKg).toBeNull();
    expect(targets.values.slice(1).map((v) => v.reps)).toEqual([9, 9, 9]);
  });

  it('still adds the weight at the top for sets taken to failure (RIR 0)', () => {
    const atLimit: ExerciseCoachingSignal = {
      exercise_id: 'lib-1',
      last_performed_date: '2026-12-15',
      days_since_last_performed: 3,
      last_difficulty: null,
      last_pain: null,
      too_easy_streak: 0,
      too_hard_streak: 0,
      pain_streak: 0,
      avg_rpe: null,
      avg_rir: 0,
      sessions_in_variation_window: 1,
    };
    const targets = resolveLiveSetTargets(
      exercise,
      previous(40, [12, 12, 12]),
      { ...sources, coachingSignals: { 'lib-1': atLimit } },
      []
    );
    expect(targets.progressionIncrementKg).toBe(2.5);
    expect(targets.values.slice(1).map((v) => v.reps)).toEqual([8, 8, 8]);
  });

  it('keeps a bodyweight set at the top when feedback asks for more', () => {
    const tooEasyTwice: ExerciseCoachingSignal = {
      exercise_id: 'lib-1',
      last_performed_date: '2026-12-15',
      days_since_last_performed: 3,
      last_difficulty: 'too_easy',
      last_pain: null,
      too_easy_streak: 2,
      too_hard_streak: 0,
      pain_streak: 0,
      avg_rpe: null,
      avg_rir: null,
      sessions_in_variation_window: 1,
    };
    const targets = resolveLiveSetTargets(
      exercise,
      previous(0, [12, 12, 12]),
      { ...sources, coachingSignals: { 'lib-1': tooEasyTwice } },
      []
    );
    expect(targets.values.slice(1).map((v) => v.reps)).toEqual([12, 12, 12]);
  });

  it('works with the range left empty (8 to 12)', () => {
    const targets = resolveLiveSetTargets(
      exercise,
      previous(40, [12, 12, 12]),
      {
        ...sources,
        exerciseConfigs: {
          'ex-1': { ...liveConfig, rep_goal: null, rep_range_min: null },
        },
      },
      []
    );
    expect(targets.progressionIncrementKg).toBe(2.5);
    expect(targets.values.slice(1).map((v) => v.reps)).toEqual([8, 8, 8]);
  });

  it('compares with the session before to spot a miss', () => {
    const targets = resolveLiveSetTargets(
      exercise,
      previous(40, [10, 10, 9]),
      sources,
      [previous(40, [10, 10, 9])]
    );
    expect(targets.progression?.status).toBe('MAINTAIN_TARGET');
    expect(targets.values.slice(1).map((v) => v.reps)).toEqual([11, 11, 10]);
  });
  it('starts at the bottom when adaptive coaching adds the weight step', () => {
    const tooEasyTwice: ExerciseCoachingSignal = {
      exercise_id: 'lib-1',
      last_performed_date: '2026-12-15',
      days_since_last_performed: 3,
      last_difficulty: 'too_easy',
      last_pain: null,
      too_easy_streak: 2,
      too_hard_streak: 0,
      pain_streak: 0,
      avg_rpe: null,
      avg_rir: null,
      sessions_in_variation_window: 1,
    };
    const targets = resolveLiveSetTargets(
      exercise,
      previous(40, [10, 9, 9]),
      {
        ...sources,
        // The preset's own 5 kg step, although a rep increment type is stored.
        exerciseConfigs: { 'ex-1': { ...liveConfig, increment_value: 5 } },
        coachingSignals: { 'lib-1': tooEasyTwice },
      },
      []
    );
    expect(targets.progressionIncrementKg).toBe(5);
    expect(targets.values.slice(1).map((v) => v.weight)).toEqual([45, 45, 45]);
    expect(targets.values.slice(1).map((v) => v.reps)).toEqual([8, 8, 8]);
  });

  it('keeps the reps when only a set with no counterpart today could go up', () => {
    const tooEasyTwice: ExerciseCoachingSignal = {
      exercise_id: 'lib-1',
      last_performed_date: '2026-12-15',
      days_since_last_performed: 3,
      last_difficulty: 'too_easy',
      last_pain: null,
      too_easy_streak: 2,
      too_hard_streak: 0,
      pain_streak: 0,
      avg_rpe: null,
      avg_rir: null,
      sessions_in_variation_window: 1,
    };
    // One working set today, at the top of a stack that ends at 40 kg; last
    // time's lighter second set has no counterpart today.
    const oneSet = {
      ...exercise,
      sets: exercise.sets.slice(0, 2),
    };
    const targets = resolveLiveSetTargets(
      oneSet,
      [
        { setNumber: 1, setType: 'warmup', weight: 20, reps: 10 },
        { setNumber: 2, setType: 'normal', weight: 40, reps: 12 },
        { setNumber: 3, setType: 'normal', weight: 30, reps: 10 },
      ],
      {
        ...sources,
        exerciseConfigs: {
          'ex-1': {
            ...liveConfig,
            increment_type: 'weight',
            machine: {
              id: 'machine-1',
              name: 'Leg extension',
              label: null,
              brand: null,
              notes: null,
              weight_stack: {
                unit: 'kg',
                ranges: [{ from: 10, step: 10, to: 40 }],
                add_ons: [],
              },
            },
          },
        },
        coachingSignals: { 'lib-1': tooEasyTwice },
      },
      []
    );
    expect(targets.values[1]!.weight).toBe(40);
    expect(targets.values[1]!.reps).toBe(12);
  });
});

describe('double progression range helpers', () => {
  it('holds a typed bottom at least one rep under the top', () => {
    expect(boundedRepRangeMin(10, 7)).toBe(6);
    expect(boundedRepRangeMin(8, 12)).toBe(8);
    expect(boundedRepRangeMin(15, null)).toBe(11);
    expect(boundedRepRangeMin(0, 12)).toBe(1);
    expect(boundedRepRangeMin(null, 12)).toBeNull();
    // A top of 1 leaves no room: the default bottom applies.
    expect(boundedRepRangeMin(3, 1)).toBeNull();
  });

  it('holds a typed top at 2 or more', () => {
    expect(boundedDoubleProgressionTop(1)).toBe(2);
    expect(boundedDoubleProgressionTop(0)).toBe(2);
    expect(boundedDoubleProgressionTop(12)).toBe(12);
    expect(boundedDoubleProgressionTop(null)).toBeNull();
  });

  it('shows the bottom the range works with', () => {
    expect(doubleProgressionBottom(null, null)).toBe(8);
    expect(doubleProgressionBottom(7, null)).toBe(6);
    expect(doubleProgressionBottom(12, 10)).toBe(10);
  });
});

describe('double progression edge cases from real use', () => {
  it('keeps the sets at the top when there is no load to add (bodyweight)', () => {
    const result = evaluateProgression(config, lastSession(0, [12, 12, 12]));
    expect(result.status).toBe('MAINTAIN_TARGET');
    expect(result.goalAchieved).toBe(true);
    expect(result.repTargets).toEqual([12, 12, 12]);
  });

  it('deloads with the most misses allowed (5)', () => {
    // 24 reps at 42.5 kg six times in a row after 25 the session before.
    const misses = Array.from({ length: 5 }, () => session(42.5, [8, 8, 8]));
    const result = evaluateProgression(
      { ...config, failuresAllowed: 5 },
      lastSession(42.5, [8, 8, 8], [...misses, session(42.5, [9, 8, 8])])
    );
    expect(result.status).toBe('DELOAD');
    expect(result.consecutiveFailures).toBe(6);
  });
});

describe('adaptive coaching in double progression', () => {
  it('leaves out the logged-effort rules, keeps feedback and pain', () => {
    const lowEffort = {
      ...NO_ADAPTIVE_ADJUSTMENT,
      kind: 'increase' as const,
      addIncrement: true,
      reason: 'low_effort' as const,
    };
    const tooEasy = { ...lowEffort, reason: 'too_easy_repeated' as const };
    expect(adaptiveAdjustmentForMode(lowEffort, 'double_progression')).toEqual(
      NO_ADAPTIVE_ADJUSTMENT
    );
    expect(adaptiveAdjustmentForMode(lowEffort, 'fixed')).toBe(lowEffort);
    expect(adaptiveAdjustmentForMode(tooEasy, 'double_progression')).toBe(
      tooEasy
    );
  });
});

describe('double progression review cases', () => {
  it('keeps the sets at the top of a machine stack that has no heavier weight', () => {
    const result = evaluateProgression(
      {
        ...config,
        machineStack: {
          unit: 'kg',
          ranges: [{ from: 10, step: 10, to: 40 }],
          add_ons: [],
        },
      },
      lastSession(40, [12, 12, 12])
    );
    expect(result.status).toBe('MAINTAIN_TARGET');
    expect(result.suggestedWeight).toBe(40);
    expect(result.repTargets).toEqual([12, 12, 12]);
  });

  it('refuses ranges with no room to climb, wherever they are written', () => {
    expect(doubleProgressionRangeProblem('double_progression', 1, null)).toBe(
      'rep_goal'
    );
    expect(doubleProgressionRangeProblem('double_progression', 8, 12)).toBe(
      'rep_range_min'
    );
    expect(doubleProgressionRangeProblem('double_progression', null, 15)).toBe(
      'rep_range_min'
    );
    expect(
      doubleProgressionRangeProblem('double_progression', null, null)
    ).toBe(null);
    expect(doubleProgressionRangeProblem('fixed', 1, 12)).toBeNull();
  });
});
