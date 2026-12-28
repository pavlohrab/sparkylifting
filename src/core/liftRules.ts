/**
 * Which exercises we choose for a person, and which of them go together in one workout.
 */
import { CATALOG } from "../catalog/types";
import type { CatalogExercise, Muscle, Pattern } from "../catalog/types";
import { biomech } from "./biomech";
import type { Body } from "./body";
import { leftOut, outBecause } from "./dayPlan";
import { routineExercise } from "./routineTypes";
import type { Lift } from "./targetTypes";
import { inEquipmentGroup } from "./search";
import { routineMinutes } from "./shorten";
import { familyOf } from "./variations";

export type Kit = "gym" | "dumbbells" | "none";

/** The lower back and the shoulders get enough from this many in one workout. */
const MOST_DEADLIFTS = 1;
const MOST_HIP_BENDS = 2;
const MOST_LUNGES = 1;
const MOST_PRESSES = 3;

/** The common exercises that need no expert, the most common first. */
export const COMMON = CATALOG.filter(
  ({ id, rank, category }) => rank > 0 && category === "strength" && biomech(id).level !== "expert",
).sort((a, b) => b.rank - a.rank);

/**
 * Many people can't do a pull-up, chin-up or dip yet, and the bench dip loads the front of the
 * shoulder a lot. So only the person adds them, by hand.
 */
const NOT_CHOSEN = ["pull-up", "chin-up", "chest-dip", "triceps-dip", "bench-dip"];

/** What we put in a workout ourselves. */
export const CHOSEN = COMMON.filter(({ id }) => !NOT_CHOSEN.includes(id));

export const BACK_SQUAT = "barbell-back-squat";
const ROMANIAN_DEADLIFT = "romanian deadlift";
/** Of any kind, because the names of these families all end in it. */
const isDeadlift = ({ id }: CatalogExercise): boolean => !!familyOf(id)?.endsWith("deadlift");
/** Next to a back squat only the Romanian one is light enough. */
export const isHeavyDeadlift = (exercise: CatalogExercise): boolean =>
  isDeadlift(exercise) && familyOf(exercise.id) !== ROMANIAN_DEADLIFT;
/** A deadlift, swing, back extension or good morning. A hip thrust spares the lower back. */
const isHipBend = ({ pattern, primary, secondary }: CatalogExercise): boolean =>
  pattern === "hinge" && [...primary, ...secondary].includes("lower-back");
/** Split squats have this pattern too. */
const isLunge = ({ pattern }: CatalogExercise): boolean => pattern === "lunge";
/** Dips and push-ups count too. */
const isPress = ({ pattern }: CatalogExercise): boolean =>
  pattern === "horizontal-push" || pattern === "vertical-push";

const LIMITS: [kind: (exercise: CatalogExercise) => boolean, most: number][] = [
  [isDeadlift, MOST_DEADLIFTS],
  [isHipBend, MOST_HIP_BENDS],
  [isLunge, MOST_LUNGES],
  [isPress, MOST_PRESSES],
];

const asLift = ({ id, primary, secondary }: CatalogExercise): Lift => ({
  catalogId: id,
  muscles: { main: primary, helping: secondary },
});
/** Whether we can suggest the exercise to this body. */
export const fitsBody = (exercise: CatalogExercise, body: Body): boolean =>
  !leftOut(asLift(exercise), body);

/** A sumo deadlift has the quads as a main muscle, but nobody chooses it for them. */
export const trains = ({ primary, pattern }: CatalogExercise, muscle: Muscle): boolean =>
  primary.includes(muscle) && !(muscle === "quads" && pattern === "hinge");

const isTooMuch = (one: CatalogExercise, other: CatalogExercise): boolean =>
  one.id === BACK_SQUAT && isHeavyDeadlift(other);

/** Whether the workout can have the exercise beside the others, apart from the time. */
export const goesWith = (exercise: CatalogExercise, others: CatalogExercise[]): boolean =>
  !others.some((each) => familyOf(each.id) === familyOf(exercise.id)) &&
  !others.some((each) => isTooMuch(each, exercise) || isTooMuch(exercise, each)) &&
  LIMITS.every(([isKind, most]) => !isKind(exercise) || others.filter(isKind).length < most);

/** How long the exercises take with the sets and the rest that they start with. */
export const minutesOf = (exercises: CatalogExercise[]): number =>
  routineMinutes(exercises.map(routineExercise));

/** The movements that use the most muscles. */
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
export const BIG_LIFT = 0;
const ONE_JOINT = 1;
export const TRUNK = 2;

export function placeOf({ pattern, mechanic }: CatalogExercise): number {
  if (pattern) return BIG_PATTERNS.includes(pattern) ? BIG_LIFT : TRUNK;
  return mechanic === "isolation" ? ONE_JOINT : TRUNK;
}

export function fitsKit(exercise: CatalogExercise, kit: Kit): boolean {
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
 * Why the body leaves out every exercise for the muscle that we would choose, or `null` when one is
 * left. When this equipment has none, it looks whether other equipment would help.
 */
export function noneBecause(muscle: Muscle, kit: Kit, body: Body): string | null {
  const all = CHOSEN.filter((each) => trains(each, muscle));
  const inKit = all.filter((each) => fitsKit(each, kit));
  const choices = inKit.length ? inKit : all;
  if (!choices[0] || choices.some((each) => fitsBody(each, body))) return null;
  return outBecause(asLift(choices[0]), body);
}
