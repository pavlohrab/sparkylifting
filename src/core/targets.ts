/**
 * The target of an exercise from the sets of last time. The rules are those of SparkyFitness, and
 * this is the only file that asks them. We only choose the weight that you can load.
 */
import { decideAdaptiveAdjustment } from "../sparkyfitness/adaptiveCoaching";
import { isWarmupOrDropSetType } from "../sparkyfitness/dropSetCalculator";
import { resolveLiveSetTargets } from "../sparkyfitness/setTargets";
import type { ExerciseCoachingSignal, ExerciseRecentSessionSet } from "../sparkyfitness/types";
import { isHelp } from "./assisted";
import { bestSingleKg, easier, heavierKg, kgForMoreReps, lighterKg } from "./loads";
import type { RoutineExercise } from "./routineTypes";
import type { LoggedSet, TargetSet } from "./targetTypes";

export type BaseTarget = {
  sets: TargetSet[];
  /** The sets of last time, without warm-ups and drop sets. */
  last: TargetSet[];
  why: string;
  from: "rule" | "program" | "timed";
};

type Session = ExerciseRecentSessionSet[];

/** The shared rules know an exercise by an id, and we ask about one at a time. */
const ID = "exercise";
/** Less help is harder, so the rules get this minus the help. Only their direction is used. */
const HELP_FROM_KG = 1000;
/** The best set was this many reps under the range, so the range is new and the weight too heavy. */
const NEW_RANGE_REPS = 4;
const STEP_SECONDS = 5;
const LEAST_SECONDS = 10;

const times = <T>(count: number, make: (index: number) => T): T[] =>
  Array.from({ length: count }, (_, index) => make(index));

const workingSets = (session: Session): Session =>
  session.filter((set) => !isWarmupOrDropSetType(set.setType));

const withWeight = (past: Session[], change: (kg: number | null) => number | null): Session[] =>
  past.map((session) => session.map((set) => ({ ...set, weight: change(set.weight) })));

/** The rules would take 10% off for a pain. That is not decided in this file. */
const withoutPain = (signal: ExerciseCoachingSignal | null) =>
  signal && { ...signal, last_pain: null, pain_streak: 0 };

/** The best set with a weight, by Epley's formula. With help, the one with the most reps. */
function bestSet(sets: Session, helps: boolean) {
  const done = sets.flatMap(({ weight, reps }) =>
    reps && (helps || weight) ? [{ kg: weight ?? 0, reps }] : [],
  );
  const worth = (set: { kg: number; reps: number }) =>
    helps ? set.reps : bestSingleKg(set.kg, set.reps);
  return done.reduce<(typeof done)[number] | null>(
    (best, set) => (best && worth(best) >= worth(set) ? best : set),
    null,
  );
}

/** What SparkyFitness would do next, for each set of the routine. `past` starts with the last one. */
function askRules(
  e: RoutineExercise,
  [previous, ...earlier]: Session[],
  signal: ExerciseCoachingSignal | null,
) {
  const sets = times(e.sets, (id) => ({ id, set_type: "normal", weight: null, reps: null }));
  const { values } = resolveLiveSetTargets(
    { id: ID, exercise_id: ID, sets },
    previous,
    {
      plannedSetValues: {},
      weightUnit: "kg",
      exerciseConfigs: {
        [ID]: {
          progression_mode: "double_progression",
          rep_range_min: e.repsMin,
          rep_goal: e.repsMax,
          increment_type: "weight",
          increment_value: e.stepKg,
        },
      },
      coachingSignals: { [ID]: withoutPain(signal) },
    },
    earlier,
  );
  return values.map(({ weight, reps }) => ({ kg: weight ?? 0, reps }));
}

/** The target of an exercise that counts reps. `past` starts with the last workout. */
export function baseTarget(
  e: RoutineExercise,
  past: Session[],
  signal: ExerciseCoachingSignal | null,
): BaseTarget {
  // A workout with only warm-ups says nothing, so the one before it is the last time
  const lastTime = past.findIndex((session) => workingSets(session).length > 0);
  const previous = workingSets(past[lastTime] ?? []);
  if (previous.length === 0) {
    const sets = times(e.sets, () => ({ kg: 0, reps: e.repsMin, seconds: null }));
    return { sets, last: [], why: "", from: "rule" };
  }

  const helps = isHelp(e.catalogId) && e.stepKg !== 0;
  const forRules = (kg: number | null) => (helps ? HELP_FROM_KG - (kg ?? 0) : kg);
  const sessions = past.slice(lastTime);
  const answers = askRules(e, withWeight(sessions, forRules), signal);
  const noWeight = withWeight(sessions, () => null);
  const repsWithoutWeight = askRules(e, noWeight, signal).map((answer) => answer.reps);

  const best = bestSet(previous, helps);
  // Enough for this range the time before: only a bad day, so the weight stays
  const before = bestSet(
    sessions
      .slice(1)
      .map(workingSets)
      .find((s) => s.length > 0) ?? [],
    helps,
  );
  const couldBefore =
    best !== null &&
    before !== null &&
    (helps
      ? before.kg <= best.kg && before.reps >= e.repsMin
      : bestSingleKg(before.kg, before.reps) >= bestSingleKg(best.kg, e.repsMin));
  const isNewRange =
    e.stepKg !== 0 && best !== null && e.repsMin - best.reps >= NEW_RANGE_REPS && !couldBefore;

  // Without a weight of its own from last time, a set takes the one of the set before it
  let kg = 0;
  let isHarder = false;
  let isHardest = false;
  let isForNewRange = false;
  const sets = answers.map((answer, i): TargetSet => {
    const weight = previous[i]?.weight ?? null;
    const asked = previous[i] ? forRules(weight) : null;
    if (asked !== null) {
      const before = weight ?? 0;
      kg = before;
      if (answer.kg > asked) kg = heavierKg(e, before);
      if (answer.kg < asked) kg = lighterKg(e, before);
      isHarder = answer.kg > asked;
      isHardest = isHarder && kg === before;
      if (isNewRange) {
        // The weight of the best set counts for all. Help goes up from what each set had
        const from = helps ? before : best.kg;
        const byRule = kg;
        kg = easier(e, byRule, kgForMoreReps(e, from, best.reps, e.repsMin));
        isForNewRange = kg !== byRule;
      }
    }
    if (isForNewRange) return { kg, reps: e.repsMin, seconds: null };
    // The reps start again only with a harder weight. After the last step of help there is none
    if (isHardest) return { kg, reps: repsWithoutWeight[i] ?? null, seconds: null };
    // In a range such as 5 to 5 the rules start again one rep under it
    const reps = isHarder ? Math.max(e.repsMin, answer.reps ?? 0) : answer.reps;
    return { kg, reps, seconds: null };
  });
  const last = previous.map((set) => ({
    kg: set.weight ?? 0,
    reps: set.reps,
    seconds: set.duration ?? null,
  }));
  return { sets, last, why: "", from: "rule" };
}

/** The target of an exercise that counts seconds, which SparkyFitness has no rule for. */
export function timedTarget(
  e: RoutineExercise,
  last: LoggedSet[],
  signal: ExerciseCoachingSignal | null,
): BaseTarget {
  const done = last.flatMap(({ kg, reps, seconds, warmup }) =>
    warmup || !seconds ? [] : [{ kg, reps, seconds }],
  );
  const inRange = (seconds: number) => Math.min(e.repsMax, Math.max(e.repsMin, seconds));
  const isComplete = done.length >= e.sets;
  const isAtTop = isComplete && done.slice(0, e.sets).every((set) => set.seconds >= e.repsMax);

  const { reason } = decideAdaptiveAdjustment(withoutPain(signal));

  const sets = times(e.sets, (i): TargetSet => {
    // A set that was missing last time repeats the last one
    const before = done[i] ?? done.at(-1);
    if (!before) return { kg: 0, reps: null, seconds: e.repsMin };
    if (reason === "too_hard" || reason === "too_hard_repeated") {
      const less = reason === "too_hard" ? 0 : STEP_SECONDS;
      const seconds = Math.max(before.seconds - less, Math.min(before.seconds, LEAST_SECONDS));
      return { kg: before.kg, reps: null, seconds: Math.min(e.repsMax, seconds) };
    }
    const kg = isAtTop ? heavierKg(e, before.kg) : before.kg;
    if (kg !== before.kg) return { kg, reps: null, seconds: e.repsMin };
    return { kg, reps: null, seconds: inRange(before.seconds + (isComplete ? STEP_SECONDS : 0)) };
  });
  return { sets, last: done, why: "", from: "timed" };
}
