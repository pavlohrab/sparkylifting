/**
 * How long a workout takes, and a shorter version of it for a day with less time.
 */
import type { Body } from "./body";
import { leftOut } from "./dayPlan";
import type { RoutineExercise } from "./routineTypes";

const SET_SECONDS = 40;
/** To get to the next exercise and set it up. */
const CHANGE_SECONDS = 60;

/** The first exercises are the most important ones, so these stay. */
const KEPT_EXERCISES = 2;
/** One set is hardly worth setting up the exercise. */
export const LEAST_SETS = 2;

export function routineMinutes(exercises: RoutineExercise[]): number {
  const seconds = exercises.reduce(
    (sum, { sets, restSeconds }) => sum + sets * (SET_SECONDS + restSeconds) + CHANGE_SECONDS,
    0,
  );
  return seconds / 60;
}

/** The exercise itself, and the others when it is in a superset. */
const supersetOf = (exercise: RoutineExercise, all: RoutineExercise[]): RoutineExercise[] =>
  exercise.supersetGroup === null
    ? [exercise]
    : all.filter((each) => each.supersetGroup === exercise.supersetGroup);

/** The lifts of a program keep the sets that it gives them. */
const canLoseSet = ({ sets, program }: RoutineExercise): boolean => !program && sets > LEAST_SETS;

/**
 * Drops what the body leaves out, then exercises from the end, and then sets, until the workout
 * fits in `minutes`. The rest between sets stays, and so do the other lifts of a program with all
 * their sets.
 * The result can still be too long, so compare it with `routineMinutes`.
 */
export function shorten(
  exercises: RoutineExercise[],
  minutes: number,
  body: Body,
): RoutineExercise[] {
  const short = exercises
    .filter((exercise) => !leftOut(exercise, body))
    .map((exercise) => ({ ...exercise }));
  while (routineMinutes(short) > minutes) {
    const last = short.findLastIndex(({ program }, at) => at >= KEPT_EXERCISES && !program);
    if (last < 0) break;
    short.splice(last, 1);
  }
  while (routineMinutes(short) > minutes) {
    const last = short.findLast((each) => supersetOf(each, short).every(canLoseSet));
    if (!last) break;
    for (const each of supersetOf(last, short)) each.sets--;
  }
  for (const each of short) if (supersetOf(each, short).length === 1) each.supersetGroup = null;
  return short;
}

/** For a lighter workout. Program lifts and exercises with 2 sets stay as they are. */
export function oneSetLess(exercises: RoutineExercise[]): RoutineExercise[] {
  return exercises.map((each) => ({ ...each, sets: canLoseSet(each) ? each.sets - 1 : each.sets }));
}
