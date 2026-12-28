/**
 * What to do instead of an exercise, for example when its equipment is taken.
 */
import { byId, CATALOG } from "../catalog/types";
import type { CatalogExercise } from "../catalog/types";
import { familyOf } from "./variations";

const DEFAULT_LIMIT = 12;
/**
 * The bench press has more than 40 versions. They get this share of the list, so a chest press
 * machine is in it too.
 */
const FAMILY_SHARE = 1 / 3;

const SAME_PATTERN = 30;
const SAME_MECHANIC = 12;
const SHARED_MAIN_MUSCLE = 8;
const SHARED_HELPING_MUSCLE = 4;
/** Enough to bring a common exercise forward, and less than another movement costs. */
const RANK_WEIGHT = 0.6;

/** Exercises of one joint have no pattern, and neither do a few big ones that are like nothing else. */
const samePattern = (a: CatalogExercise, b: CatalogExercise): boolean =>
  a.pattern === b.pattern && (a.pattern !== null || a.mechanic === b.mechanic);

function likeness(a: CatalogExercise, b: CatalogExercise): number {
  const mainShared = a.primary.filter((muscle) => b.primary.includes(muscle)).length;
  const helpingShared = a.secondary.filter((muscle) => b.secondary.includes(muscle)).length;
  return (
    (samePattern(a, b) ? SAME_PATTERN : 0) +
    (a.mechanic === b.mechanic ? SAME_MECHANIC : 0) +
    mainShared * SHARED_MAIN_MUSCLE +
    helpingShared * SHARED_HELPING_MUSCLE +
    b.rank * RANK_WEIGHT
  );
}

/**
 * Other versions of the exercise first, then others for the same main muscle, the most alike first.
 */
export function similar(id: string, limit = DEFAULT_LIMIT): CatalogExercise[] {
  const exercise = byId(id);
  if (!exercise) return [];
  const candidates = CATALOG.filter(
    (other) =>
      other.id !== id &&
      other.category === exercise.category &&
      other.primary.some((muscle) => exercise.primary.includes(muscle)),
  )
    .map((other) => ({ other, score: likeness(exercise, other) }))
    .sort((a, b) => b.score - a.score)
    .map(({ other }) => other);
  const family = candidates.filter((other) => familyOf(other.id) === familyOf(id));
  const others = candidates.filter((other) => familyOf(other.id) !== familyOf(id));
  // The family gets more than its share when there are too few others
  const fromFamily = Math.max(Math.ceil(limit * FAMILY_SHARE), limit - others.length);
  return [...family.slice(0, fromFamily), ...others].slice(0, limit);
}
