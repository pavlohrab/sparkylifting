/**
 * Exercises for a workout: for the muscles, the time and the equipment that a person chose, for
 * today without a plan, or to add to a routine.
 */
import { byId } from "../catalog/types";
import type { CatalogExercise, Muscle, Pattern } from "../catalog/types";
import type { Body } from "./body";
import {
  BACK_SQUAT,
  BIG_LIFT,
  CHOSEN,
  COMMON,
  fitsBody,
  fitsKit,
  goesWith,
  isHeavyDeadlift,
  minutesOf,
  noneBecause,
  placeOf,
  trains,
  TRUNK,
} from "./liftRules";
import { LEAST_SETS } from "./shorten";
import type { Kit } from "./liftRules";

export type { Kit };

/** More exercises than this for one muscle in one workout add little, so the time can stay open. */
const ROUNDS = 4;

/**
 * Gives each muscle a big lift first, and then in turns another movement for each until the time
 * is full. `noTime` has the muscles that didn't fit, `noExercise` those that have no exercise for
 * this equipment and this body, or none that goes with the others.
 */
export function buildRoutine(
  muscles: Muscle[],
  minutes: 30 | 45 | 60,
  kit: Kit,
  body: Body,
): { exercises: CatalogExercise[]; noTime: Muscle[]; noExercise: Muscle[] } {
  const inKit = CHOSEN.filter((each) => fitsKit(each, kit) && fitsBody(each, body));
  // The back squat comes with these muscles, and a heavy deadlift beside it is too much
  const hasBackSquat = inKit.some(
    (each) => each.id === BACK_SQUAT && muscles.some((muscle) => trains(each, muscle)),
  );
  const usable = inKit.filter((each) => !hasBackSquat || !isHeavyDeadlift(each));
  const picked: CatalogExercise[] = [];
  const pickedFor = (muscle: Muscle) => picked.filter((each) => trains(each, muscle));
  const canAdd = (exercise: CatalogExercise) =>
    goesWith(exercise, picked) && minutesOf([...picked, exercise]) <= minutes;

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

export type TodayArea = "whole" | "upper" | "lower" | "push" | "pull";

/**
 * The movements of the big lifts, the most important first, and the muscles that get an exercise
 * of one joint. A movement that comes twice gets two different lifts.
 */
const AREAS: Record<TodayArea, { movements: Pattern[]; small: Muscle[] }> = {
  whole: {
    movements: [
      "squat",
      "horizontal-push",
      "horizontal-pull",
      "hinge",
      "vertical-push",
      "vertical-pull",
    ],
    small: ["calves", "abs", "side-delts"],
  },
  upper: {
    movements: [
      "horizontal-push",
      "horizontal-pull",
      "vertical-push",
      "vertical-pull",
      "horizontal-push",
      "horizontal-pull",
    ],
    small: ["side-delts", "biceps", "triceps"],
  },
  lower: {
    movements: ["squat", "hinge", "lunge", "squat", "hinge"],
    small: ["calves", "hamstrings", "quads"],
  },
  push: {
    movements: ["horizontal-push", "vertical-push", "horizontal-push"],
    small: ["side-delts", "triceps"],
  },
  pull: {
    movements: ["vertical-pull", "horizontal-pull", "vertical-pull", "horizontal-pull"],
    small: ["biceps", "rear-delts"],
  },
};

/** An area that has these gets them before any small exercise. */
const FIRST_MOVEMENTS: Pattern[] = ["squat", "horizontal-push", "horizontal-pull", "hinge"];
/** With small exercises too, no other big lift starts after this part of the time. */
const BIG_LIFT_SHARE = 0.6;

/**
 * The big lifts for an area that fit in the time, one for each movement. Without `onlyCompound`
 * the last part of the time is for exercises of one joint. It is for a gym, so nothing here goes
 * without equipment. The time can stay open, and the caller may give it to more sets.
 */
export function today(
  area: TodayArea,
  minutes: number,
  onlyCompound: boolean,
  body: Body,
): CatalogExercise[] {
  const { movements, small } = AREAS[area];
  const loaded = CHOSEN.filter((each) => each.equipment.length > 0 && fitsBody(each, body));
  const picked: CatalogExercise[] = [];
  const add = (fits: (exercise: CatalogExercise) => boolean): void => {
    const next = loaded.find(
      (each) => fits(each) && goesWith(each, picked) && minutesOf([...picked, each]) <= minutes,
    );
    if (next) picked.push(next);
  };

  const bigLiftMinutes = onlyCompound ? minutes : minutes * BIG_LIFT_SHARE;
  const isBigLift = ({ pattern, mechanic }: CatalogExercise, movement: Pattern): boolean =>
    pattern === movement && mechanic === "compound";
  // One that the body leaves out can't be missing
  const isMissing = (movement: Pattern): boolean =>
    FIRST_MOVEMENTS.includes(movement) &&
    !picked.some(({ pattern }) => pattern === movement) &&
    loaded.some((each) => isBigLift(each, movement));

  for (const movement of movements) {
    if (!isMissing(movement) && minutesOf(picked) >= bigLiftMinutes) break;
    add((each) => isBigLift(each, movement));
  }
  if (!onlyCompound && !movements.some(isMissing)) {
    for (const muscle of small) {
      add((each) => each.mechanic === "isolation" && trains(each, muscle));
    }
  }
  return picked.sort((a, b) => placeOf(a) - placeOf(b));
}

/** So a common lift comes before a rare one that trains one new muscle more. */
const NEW_MUSCLE_SCORE = 5;
const RANK_SCORE = 0.4;

/**
 * At most `count` compound lifts that add something to a routine. A movement that it doesn't have
 * comes first, then a lift for `watched` muscles that nothing in it trains. A pull-up can be one of
 * them, because the person chooses here.
 *
 * With `targets`, the muscles that the routine is for, only exercises that mainly train one of them
 * come, and those of one joint too.
 */
export function suggest(
  ids: string[],
  watched: Muscle[],
  count: number,
  body: Body,
  targets: Muscle[] = [],
): CatalogExercise[] {
  const routine = ids.map(byId).filter((each) => each !== undefined);
  const trained = new Set(routine.flatMap(({ primary, secondary }) => [...primary, ...secondary]));
  const score = ({ primary, secondary, rank }: CatalogExercise): number => {
    const added = [...primary, ...secondary].filter(
      (muscle) => (targets.length ? targets : watched).includes(muscle) && !trained.has(muscle),
    );
    return added.length * NEW_MUSCLE_SCORE + rank * RANK_SCORE;
  };
  const lifts = COMMON.filter(
    (each) =>
      fitsBody(each, body) &&
      (targets.length
        ? !ids.includes(each.id) && each.primary.some((muscle) => targets.includes(muscle))
        : each.mechanic === "compound" && placeOf(each) === BIG_LIFT),
  ).sort((a, b) => score(b) - score(a));

  const found: CatalogExercise[] = [];
  while (found.length < count) {
    const all = [...routine, ...found];
    const fitting = lifts.filter((each) => goesWith(each, all));
    const next =
      fitting.find(({ pattern }) => !all.some((each) => each.pattern === pattern)) ?? fitting[0];
    if (!next) break;
    found.push(next);
  }
  return found;
}

/** Twice a week this gives a muscle at least 4 sets. */
const ENOUGH_SETS = 2;
const HELPING_SHARE = 0.5;
/** Less than the smallest step in sets, so these only decide between lifts that train the same. */
const SAME_EXERCISE_BONUS = 0.2;
const COMPOUND_BONUS = 0.1;

/** What one set counts for the muscle. */
function shareOf(exercise: CatalogExercise, muscle: Muscle): number {
  if (trains(exercise, muscle)) return 1;
  return [...exercise.primary, ...exercise.secondary].includes(muscle) ? HELPING_SHARE : 0;
}

/**
 * The fewest sets that give every muscle enough. It adds one set at a time where that helps most,
 * and then takes away what isn't needed. `noExercise` has the muscles that have no exercise for
 * this equipment and this body, or none that goes with the others.
 */
export function fewest(
  muscles: Muscle[],
  kit: Kit,
  body: Body,
): { exercises: { id: string; sets: number }[]; noExercise: Muscle[]; sets: number } {
  const inKit = CHOSEN.filter((each) => fitsKit(each, kit) && fitsBody(each, body));
  // A lift where a bad muscle only helps is no way to train that muscle
  const trainable = muscles.filter((muscle) => !noneBecause(muscle, kit, body));
  const sets = new Map<CatalogExercise, number>();
  const missing = (muscle: Muscle): number => {
    const done = [...sets].reduce((sum, [each, n]) => sum + n * shareOf(each, muscle), 0);
    return Math.max(0, ENOUGH_SETS - done);
  };
  /** How much one more set of the exercise helps, and 0 when it does nothing. */
  const gainOf = (exercise: CatalogExercise): number => {
    const gain = trainable.reduce(
      (sum, muscle) => sum + Math.min(missing(muscle), shareOf(exercise, muscle)),
      0,
    );
    if (!gain) return 0;
    return (
      gain +
      (sets.has(exercise) ? SAME_EXERCISE_BONUS : 0) +
      (exercise.mechanic === "compound" ? COMPOUND_BONUS : 0)
    );
  };
  /** The most common one of those that help most. */
  const best = (): CatalogExercise | undefined => {
    const gains = inKit
      .filter((each) => sets.has(each) || goesWith(each, [...sets.keys()]))
      .map((exercise) => ({ exercise, gain: gainOf(exercise) }))
      .filter(({ gain }) => gain > 0);
    const most = Math.max(...gains.map(({ gain }) => gain));
    return gains.find(({ gain }) => gain === most)?.exercise;
  };

  for (let next = best(); next; next = best()) sets.set(next, (sets.get(next) ?? 0) + 1);
  const noExercise = muscles.filter((muscle) => !trainable.includes(muscle) || missing(muscle) > 0);

  for (const [each, n] of sets) sets.set(each, Math.max(n, LEAST_SETS));
  const isEnough = () => muscles.every((each) => noExercise.includes(each) || !missing(each));
  for (const each of [...sets.keys()].reverse()) {
    sets.delete(each);
    for (let fewer = LEAST_SETS; !isEnough(); fewer++) sets.set(each, fewer);
  }

  const exercises = [...sets]
    .sort(([a], [b]) => placeOf(a) - placeOf(b) || b.rank - a.rank)
    .map(([{ id }, n]) => ({ id, sets: n }));
  return { exercises, noExercise, sets: exercises.reduce((sum, each) => sum + each.sets, 0) };
}
