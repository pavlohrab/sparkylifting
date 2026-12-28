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

const isBarbell = ({ catalogId }: Loaded): boolean =>
  !!catalogId && !!byId(catalogId)?.equipment.includes("barbell");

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

/** The easier one of two weights. */
export function easier(e: Loaded, a: number, b: number): number {
  return isHelp(e.catalogId) ? Math.max(a, b) : Math.min(a, b);
}
