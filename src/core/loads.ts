/**
 * What one step lighter or heavier is. Nobody else calculates it, and the step is always
 * `stepKg` of the exercise.
 */
import { byId } from "../catalog/types";
import { isHelp } from "./assisted";
import { hundredths } from "./plates";
import type { RoutineExercise } from "./routineTypes";

/** `stepKg` 0: the exercise has no weight. */
export type Loaded = Pick<RoutineExercise, "catalogId" | "stepKg">;

export const EMPTY_BAR_KG = 20;

/** By Epley's formula the best single is `kg * (1 + reps / EPLEY_REPS)`. */
const EPLEY_REPS = 30;

const isBarbell = ({ catalogId }: Loaded): boolean =>
  !!catalogId && !!byId(catalogId)?.equipment.includes("barbell");

/** The empty bar, or the first step of anything else. */
const lightestKg = (e: Loaded): number => (isBarbell(e) ? EMPTY_BAR_KG : e.stepKg);

/** `kg` 0 is no weight, which stays as it is. */
const hasNoWeight = ({ stepKg }: Loaded, kg: number): boolean => stepKg === 0 || kg === 0;

/** 10% less, rounded down to a whole number of steps. */
function tenLess(kg: number, stepKg: number): number {
  const step = hundredths(stepKg);
  return (Math.floor((hundredths(kg) * 9) / (step * 10)) * step) / 100;
}

const plus = (kg: number, addKg: number): number => (hundredths(kg) + hundredths(addKg)) / 100;

/** A barbell whose 10% less, rounded down, would be under the empty bar. */
export function nearEmptyBar(e: Loaded, kg: number): boolean {
  return e.stepKg > 0 && isBarbell(e) && tenLess(kg, e.stepKg) < EMPTY_BAR_KG;
}

/**
 * The weight one step up or down, as the keys of the number pad take it. A bar without a weight goes
 * up to the empty one, and no step down takes the weight away.
 */
export function stepped(e: Loaded, kg: number, direction: 1 | -1): number {
  if (kg === 0 && direction > 0) return lightestKg(e);
  const next = plus(kg, direction * e.stepKg);
  return next > 0 ? next : kg;
}

/** One step easier. */
export function lighterKg(e: Loaded, kg: number): number {
  if (hasNoWeight(e, kg)) return kg;
  if (isHelp(e.catalogId)) return plus(kg, e.stepKg);
  // A bar that is lighter than the empty one already stays
  if (nearEmptyBar(e, kg)) return Math.min(kg, EMPTY_BAR_KG);
  return tenLess(kg, e.stepKg) || kg;
}

/** One step harder. */
export function heavierKg(e: Loaded, kg: number): number {
  if (hasNoWeight(e, kg)) return kg;
  if (!isHelp(e.catalogId)) return plus(kg, e.stepKg);
  // At least one step of help stays, and less help than that stays as it is
  return Math.min(kg, Math.max(e.stepKg, plus(kg, -e.stepKg)));
}

/** What a set would have been as a single, by Epley's formula. */
export const bestSingleKg = (kg: number, reps: number): number => kg * (1 + reps / EPLEY_REPS);

/**
 * The weight for more reps than the `reps` done with `kg`, at least one step lighter. Help can't be
 * calculated by the formula, so there it is one step more.
 */
export function kgForMoreReps(e: Loaded, kg: number, reps: number, moreReps: number): number {
  if (hasNoWeight(e, kg)) return kg;
  if (isHelp(e.catalogId)) return lighterKg(e, kg);
  const step = hundredths(e.stepKg);
  const byFormula = (hundredths(kg) * (EPLEY_REPS + reps)) / (EPLEY_REPS + moreReps);
  const fitting = Math.floor(Math.min(byFormula, hundredths(kg) - step) / step) * step;
  // What is under the empty bar or the lightest dumbbell already stays
  return Math.max(fitting / 100, Math.min(kg, lightestKg(e)));
}

/**
 * The weight of a set in a program whose heaviest set goes from `topKg` down to `mostKg`. Every set
 * gets lighter by the same part. This isn't for help, which has no parts.
 */
export function samePart(e: Loaded, kg: number, topKg: number, mostKg: number): number {
  const step = hundredths(e.stepKg);
  const steps = Math.floor((hundredths(kg) * hundredths(mostKg)) / (hundredths(topKg) * step));
  return Math.min(kg, mostKg, Math.max((steps * step) / 100, lightestKg(e)));
}

/**
 * A part of a weight, such as 0.6, rounded down. Help has no parts, so each 10% less is one step
 * more of it.
 */
export function partKg(e: Loaded, kg: number, part: number): number {
  if (hasNoWeight(e, kg)) return kg;
  // Whole numbers, because 0.7 + 0.1 is a little under 0.8
  if (isHelp(e.catalogId))
    return plus(kg, Math.ceil(Math.round(1000 * (1 - part)) / 100) * e.stepKg);
  const step = hundredths(e.stepKg);
  const steps = Math.floor(Math.round(hundredths(kg) * part) / step);
  return Math.min(kg, Math.max((steps * step) / 100, lightestKg(e)));
}

/** The easier one of two weights. */
export function easier(e: Loaded, a: number, b: number): number {
  return isHelp(e.catalogId) ? Math.max(a, b) : Math.min(a, b);
}
