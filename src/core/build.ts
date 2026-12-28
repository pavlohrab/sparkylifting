/**
 * A routine for the muscles, the time and the equipment that a person chose.
 */
import { CATALOG } from "../catalog/types";
import type { CatalogExercise, Muscle, Pattern } from "../catalog/types";
import { routineExercise } from "./routineTypes";
import { inEquipmentGroup } from "./search";
import { routineMinutes } from "./shorten";
import { familyOf } from "./variations";

export type Kit = "gym" | "dumbbells" | "none";

/** More exercises than this for one muscle in one workout add little, so the time can stay open. */
const ROUNDS = 4;

/** Only common exercises, the most common first. */
const COMMON = CATALOG.filter(({ rank, category }) => rank > 0 && category === "strength").sort(
  (a, b) => b.rank - a.rank,
);

const BIG_PATTERNS: Pattern[] = [
  "squat",
  "hinge",
  "lunge",
  "horizontal-push",
  "vertical-push",
  "horizontal-pull",
  "vertical-pull",
];

/** The order in a workout. The trunk comes last, because the big lifts need it fresh. */
const BIG_LIFT = 0;
const ONE_JOINT = 1;
const TRUNK = 2;

function placeOf({ pattern, mechanic }: CatalogExercise): number {
  if (pattern) return BIG_PATTERNS.includes(pattern) ? BIG_LIFT : TRUNK;
  return mechanic === "isolation" ? ONE_JOINT : TRUNK;
}

function fitsKit(exercise: CatalogExercise, kit: Kit): boolean {
  switch (kit) {
    case "gym":
      return true;
    case "dumbbells":
      // Bodyweight has the exercises that need only a bench
      return inEquipmentGroup(exercise, "dumbbell") || inEquipmentGroup(exercise, "bodyweight");
    case "none":
      return exercise.equipment.length === 0;
  }
}

/**
 * Gives each muscle a big lift first, and then in turns another movement for each until the time
 * is full. `noTime` has the muscles that didn't fit, `noExercise` those that the equipment has
 * nothing for.
 */
export function buildRoutine(
  muscles: Muscle[],
  minutes: 30 | 45 | 60,
  kit: Kit,
): { exercises: CatalogExercise[]; noTime: Muscle[]; noExercise: Muscle[] } {
  const usable = COMMON.filter((exercise) => fitsKit(exercise, kit));
  const picked: CatalogExercise[] = [];
  const pickedFor = (muscle: Muscle) => picked.filter((each) => each.primary.includes(muscle));
  const canAdd = (exercise: CatalogExercise) =>
    !picked.some((each) => familyOf(each.id) === familyOf(exercise.id)) &&
    routineMinutes([...picked, exercise].map(routineExercise)) <= minutes;

  /** The next exercise for the muscle, or nothing when no other one fits in the time. */
  const nextFor = (muscle: Muscle, round: number): CatalogExercise | undefined => {
    const fitting = usable.filter((each) => each.primary.includes(muscle) && canAdd(each));
    const lifts = fitting.filter((each) => placeOf(each) !== TRUNK);
    const choices = lifts.length ? lifts : fitting;
    // A dip for the triceps is also one for the chest, so helping counts here
    const done = picked
      .filter((each) => [...each.primary, ...each.secondary].includes(muscle))
      .map((each) => each.pattern);
    return (
      (round === 0 && choices.find((each) => placeOf(each) === BIG_LIFT)) ||
      choices.find((each) => !done.includes(each.pattern)) ||
      choices[0]
    );
  };

  for (let round = 0; round < ROUNDS; round++) {
    for (const muscle of muscles) {
      if (round === 0 && pickedFor(muscle).length) continue;
      const next = nextFor(muscle, round);
      if (next) picked.push(next);
    }
  }

  const missing = muscles.filter((muscle) => !pickedFor(muscle).length);
  const hasExercise = (muscle: Muscle) =>
    usable.some((exercise) => exercise.primary.includes(muscle));
  return {
    exercises: picked.sort((a, b) => placeOf(a) - placeOf(b) || b.rank - a.rank),
    noTime: missing.filter(hasExercise),
    noExercise: missing.filter((muscle) => !hasExercise(muscle)),
  };
}
