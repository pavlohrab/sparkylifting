/**
 * The workouts that gave no record, because they have no set that we can read and no pain. Their
 * answers are asked for again after a week, or as soon as the server shows a change.
 */
import { daysBetween } from "../core/body";
import type { ExerciseSessionResponse } from "./serverTypes";

export type EmptyWorkouts = Record<string, { day: string; seen: string }>;

const LOOK_AGAIN_DAYS = 7;

/** What of the workout can change when it gets a set, or an answer with a save. */
const seenOf = (s: ExerciseSessionResponse): string =>
  JSON.stringify(
    s.type === "preset" ? [s.revision, s.exercises.map((e) => [e.id, e.sets.length])] : s.sets,
  );

export const emptyWorkout = (s: ExerciseSessionResponse, today: string) => ({
  day: today,
  seen: seenOf(s),
});

/** Without `s` only the age is looked at. A clock that was set back counts too. */
export function isStillEmpty(
  empty: EmptyWorkouts,
  id: string,
  today: string,
  s?: ExerciseSessionResponse,
): boolean {
  const before = empty[id];
  if (!before || Math.abs(daysBetween(before.day, today)) >= LOOK_AGAIN_DAYS) return false;
  return !s || before.seen === seenOf(s);
}
