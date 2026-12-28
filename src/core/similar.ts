/**
 * What to do instead of an exercise, for example when its equipment is taken.
 */
import { byId, CATALOG } from "../catalog/types";
import type { CatalogExercise } from "../catalog/types";
import { musclesOf } from "./body";
import type { Body, InjuryArea } from "./body";
import { biomech } from "./biomech";
import type { Level } from "./biomech";
import { fitsBody } from "./liftRules";
import { BENCHES } from "./search";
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

const LEVELS: Level[] = ["beginner", "intermediate", "expert"];

/** An exercise without a level counts as intermediate, and is never the harder one itself. */
function isHarder(other: CatalogExercise, exercise: CatalogExercise): boolean {
  const { level } = biomech(other.id);
  return (
    level !== null &&
    LEVELS.indexOf(level) > LEVELS.indexOf(biomech(exercise.id).level ?? "intermediate")
  );
}

/** What someone else is using when the equipment is taken. A bench is easier to find. */
function takenEquipment({ equipment }: CatalogExercise): string[] {
  const withoutBench = equipment.filter((item) => !BENCHES.includes(item));
  return withoutBench.length ? withoutBench : equipment;
}

/** Whether the person can do the same movement with `other` when the equipment is taken. */
const canReplace = (exercise: CatalogExercise, other: CatalogExercise): boolean =>
  samePattern(exercise, other) &&
  !takenEquipment(exercise).some((item) => other.equipment.includes(item));

/**
 * The first one has the same movement on other equipment, if there is one. After it the common
 * lifts come first, and among them the other versions of the exercise and then the most alike.
 */
export function similar(id: string, body: Body, limit = DEFAULT_LIMIT): CatalogExercise[] {
  const exercise = byId(id);
  if (!exercise) return [];
  const all = CATALOG.filter(
    (other) =>
      other.id !== id &&
      other.category === exercise.category &&
      other.primary.some((muscle) => exercise.primary.includes(muscle)) &&
      fitsBody(other, body),
  )
    .map((other) => ({ other, score: likeness(exercise, other) }))
    .sort((a, b) => b.score - a.score)
    .map(({ other }) => other);
  const doable = all.filter((other) => !isHarder(other, exercise));
  const candidates = doable.length ? doable : all;
  const family = candidates.filter((other) => familyOf(other.id) === familyOf(id));
  const others = candidates.filter((other) => familyOf(other.id) !== familyOf(id));
  // A short list is the start of the usual one
  const size = Math.max(limit, DEFAULT_LIMIT);
  // The family gets more than its share when there are too few others
  const fromFamily = Math.max(Math.ceil(size * FAMILY_SHARE), size - others.length);
  const list = [...family.slice(0, fromFamily), ...others]
    .slice(0, size)
    .sort((a, b) => Number(b.rank > 0) - Number(a.rank > 0));
  const first = [...list, ...candidates].find((other) => canReplace(exercise, other)) ?? list[0];
  return first ? [first, ...list.filter((other) => other !== first)].slice(0, limit) : [];
}

/**
 * For an exercise that keeps hurting: other movements that load nothing of the area, or without one
 * nothing of the exercise. The most common ones come first.
 */
export function otherMovement(id: string, area: InjuryArea | null, body: Body): CatalogExercise[] {
  const exercise = byId(id);
  if (!exercise) return [];
  const spared = area ? musclesOf(area) : [...exercise.primary, ...exercise.secondary];
  return CATALOG.filter(
    (other) =>
      other.pattern !== null &&
      other.pattern !== exercise.pattern &&
      other.category === exercise.category &&
      other.mechanic === exercise.mechanic &&
      ![...other.primary, ...other.secondary].some((muscle) => spared.includes(muscle)) &&
      fitsBody(other, body),
  ).sort((a, b) => b.rank - a.rank);
}
