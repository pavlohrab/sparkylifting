/**
 * How much was trained: the sets for each muscle and the weight lifted.
 */
import type { Muscle } from "../catalog/types";
import type { ExerciseMuscles } from "./routineTypes";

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
 * On an assisted pull-up or dip machine the weight is help, so nobody lifts it. The ids of
 * these machines are the only ones in the catalog that start like this.
 */
const isHelp = (catalogId: string | null): boolean => !!catalogId?.startsWith("assisted-");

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
