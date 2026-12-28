/**
 * How long a workout takes, and a shorter version of it for a day with less time.
 */
import type { RoutineExercise } from "./routineTypes";

const SET_SECONDS = 40;
/** To get to the next exercise and set it up. */
const CHANGE_SECONDS = 60;

/** The first exercises are the most important ones, so these stay. */
const KEPT_EXERCISES = 2;
const LEAST_SETS = 2;
/** The three main sets of 5/3/1 belong together. */
const LEAST_SETS_531 = 3;

export function routineMinutes(exercises: RoutineExercise[]): number {
  const seconds = exercises.reduce(
    (sum, { sets, restSeconds }) => sum + sets * (SET_SECONDS + restSeconds) + CHANGE_SECONDS,
    0,
  );
  return seconds / 60;
}

const canLoseSet = ({ sets, program }: RoutineExercise): boolean =>
  sets > (program?.kind === "w531" ? LEAST_SETS_531 : LEAST_SETS);

/**
 * Drops exercises from the end, and then sets, until the workout fits in `minutes`. It can still
 * take longer when nothing more may go. The rest between sets stays.
 */
export function shorten(exercises: RoutineExercise[], minutes: number): RoutineExercise[] {
  const short = exercises.map((exercise) => ({ ...exercise }));
  while (short.length > KEPT_EXERCISES && routineMinutes(short) > minutes) short.pop();
  while (routineMinutes(short) > minutes) {
    const last = short.findLast(canLoseSet);
    if (!last) break;
    last.sets--;
  }
  return short;
}
