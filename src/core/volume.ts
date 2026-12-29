/**
 * How much was trained: the sets for each muscle and the weight lifted.
 */
import { byId, type Muscle } from "../catalog/types";
import { isHelp } from "./assisted";
import { gearOf } from "./gear";
import type { ExerciseMuscles } from "./routineTypes";
import type { LoggedSet } from "./targetTypes";

/** A set counts in full for a main muscle and in part for a helping one, as in SparkyFitness. */
const MAIN_SHARE = 1;
const HELPING_SHARE = 0.5;

/** An exercise with unknown muscles counts nothing. */
export function setsPerMuscle(
  items: { muscles: ExerciseMuscles | null; sets: number }[],
): Partial<Record<Muscle, number>> {
  const total: Partial<Record<Muscle, number>> = {};
  const add = (muscle: Muscle, sets: number) => {
    total[muscle] = (total[muscle] ?? 0) + sets;
  };
  for (const { muscles, sets } of items) {
    muscles?.main.forEach((muscle) => add(muscle, sets * MAIN_SHARE));
    muscles?.helping.forEach((muscle) => add(muscle, sets * HELPING_SHARE));
  }
  return total;
}

/**
 * The weight of the finished sets of one exercise, without warm-ups. `perHand` says that
 * `kg` is one of a pair, such as two dumbbells. `catalogId` is `null` for an own exercise.
 */
export function kgLifted(
  sets: { kg: number; reps: number; warmup: boolean; done: boolean }[],
  perHand: boolean,
  catalogId: string | null,
): number {
  if (isHelp(catalogId)) return 0;
  // In hundredths of a kg, so that 0.1 and 0.2 give 0.3
  const hundredths = sets
    .filter(({ warmup, done }) => done && !warmup)
    .reduce((sum, { kg, reps }) => sum + Math.round(kg * 100) * reps, 0);
  return (hundredths * (perHand ? 2 : 1)) / 100;
}

/** Exercises with one dumbbell, or with one that isn't lifted by each hand. */
const ONE_DUMBBELL =
  /goblet|pullover|overhead-triceps|plie|sumo|glute-bridge|hip-thrust|waiter|leg-raise|leg-curl/;

/** Two dumbbells, so the weight of a set counts twice. An own exercise counts once. */
export function isPair(key: string): boolean {
  const exercise = byId(key);
  return (
    !!exercise &&
    exercise.laterality === "bilateral" &&
    gearOf(exercise) === "dumbbell" &&
    !ONE_DUMBBELL.test(key)
  );
}

/** Also two dumbbells, where each hand or leg takes its turn. */
const SAID_TOO =
  /^dumbbell-(bulgarian-split-squat|split-squat|step-up|step-up-to-curl|kickstand-deadlift)$/;
const ONE_IN_TURN = /cossack-squat|woodchop/;

/** Whether the weight is said as that of one dumbbell. The kg lifted goes by `isPair` alone. */
export function isSaidEach(key: string): boolean {
  if (isPair(key) || SAID_TOO.test(key)) return true;
  const exercise = byId(key);
  return (
    !!exercise &&
    exercise.laterality === "alternating" &&
    gearOf(exercise) === "dumbbell" &&
    !ONE_IN_TURN.test(key)
  );
}

type Done = { key: string; sets: Pick<LoggedSet, "kg" | "reps" | "warmup">[] };

/** The kg lifted of a finished workout. Every screen that shows it takes it from here. */
export function workoutKg(exercises: Done[]): number {
  const hundredths = exercises.reduce((total, { key, sets }) => {
    const finished = sets.map(({ kg, reps, warmup }) => ({
      ...{ kg, reps: reps ?? 0, warmup, done: true },
    }));
    return total + Math.round(kgLifted(finished, isPair(key), key) * 100);
  }, 0);
  return hundredths / 100;
}
