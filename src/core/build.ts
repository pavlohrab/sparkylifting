/**
 * A routine for the muscles, the time and the equipment that a person chose.
 */
import { CATALOG } from "../catalog/types";
import type { CatalogExercise, Muscle, Pattern } from "../catalog/types";
import { biomech } from "./biomech";
import { routineExercise } from "./routineTypes";
import { inEquipmentGroup } from "./search";
import { routineMinutes } from "./shorten";
import { familyOf } from "./variations";

export type Kit = "gym" | "dumbbells" | "none";

/** More exercises than this for one muscle in one workout add little, so the time can stay open. */
const ROUNDS = 4;

/** The lower back and the shoulders get enough from this many in one workout. */
const MOST_DEADLIFTS = 1;
const MOST_HIP_BENDS = 2;
const MOST_LUNGES = 1;
const MOST_PRESSES = 3;

/**
 * Many people can't do a pull-up, chin-up or dip yet, and the bench dip loads the front of the
 * shoulder a lot. So only the person adds them, by hand.
 */
const NOT_CHOSEN = ["pull-up", "chin-up", "chest-dip", "triceps-dip", "bench-dip"];

/** Only common exercises that a beginner can do, the most common first. */
const COMMON = CATALOG.filter(
  ({ id, rank, category }) =>
    rank > 0 &&
    category === "strength" &&
    biomech(id).level !== "expert" &&
    !NOT_CHOSEN.includes(id),
).sort((a, b) => b.rank - a.rank);

const BACK_SQUAT = "barbell-back-squat";
const ROMANIAN_DEADLIFT = "romanian deadlift";
/** Of any kind, because the names of these families all end in it. */
const isDeadlift = ({ id }: CatalogExercise): boolean => !!familyOf(id)?.endsWith("deadlift");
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

/** A sumo deadlift has the quads as a main muscle, but nobody chooses it for them. */
const trains = ({ primary, pattern }: CatalogExercise, muscle: Muscle): boolean =>
  primary.includes(muscle) && !(muscle === "quads" && pattern === "hinge");

/** Whether the workout can have the exercise beside the others, apart from the time. */
const goesWith = (exercise: CatalogExercise, others: CatalogExercise[]): boolean =>
  !others.some((each) => familyOf(each.id) === familyOf(exercise.id)) &&
  LIMITS.every(([isKind, most]) => !isKind(exercise) || others.filter(isKind).length < most);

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
 * is full. `noTime` has the muscles that didn't fit, `noExercise` those that have no exercise for
 * this equipment, or none that goes with the others.
 */
export function buildRoutine(
  muscles: Muscle[],
  minutes: 30 | 45 | 60,
  kit: Kit,
): { exercises: CatalogExercise[]; noTime: Muscle[]; noExercise: Muscle[] } {
  const inKit = COMMON.filter((exercise) => fitsKit(exercise, kit));
  // The back squat comes with these muscles, and a heavy deadlift beside it is too much
  const hasBackSquat = inKit.some(
    (each) => each.id === BACK_SQUAT && muscles.some((muscle) => trains(each, muscle)),
  );
  const usable = inKit.filter(
    (each) => !hasBackSquat || !isDeadlift(each) || familyOf(each.id) === ROMANIAN_DEADLIFT,
  );
  const picked: CatalogExercise[] = [];
  const pickedFor = (muscle: Muscle) => picked.filter((each) => trains(each, muscle));
  const canAdd = (exercise: CatalogExercise) =>
    goesWith(exercise, picked) &&
    routineMinutes([...picked, exercise].map(routineExercise)) <= minutes;

  /** The next exercise for the muscle, or nothing when no other one fits in the time. */
  const nextFor = (muscle: Muscle, round: number): CatalogExercise | undefined => {
    const fitting = usable.filter((each) => trains(each, muscle) && canAdd(each));
    const lifts = fitting.filter((each) => placeOf(each) !== TRUNK);
    const choices = lifts.length ? lifts : fitting;
    const done = picked.filter((each) => each.primary.includes(muscle)).map((each) => each.pattern);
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
    usable.some((exercise) => trains(exercise, muscle) && goesWith(exercise, picked));
  return {
    exercises: picked.sort((a, b) => placeOf(a) - placeOf(b) || b.rank - a.rank),
    noTime: missing.filter(hasExercise),
    noExercise: missing.filter((muscle) => !hasExercise(muscle)),
  };
}
