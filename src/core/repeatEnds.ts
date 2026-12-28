/**
 * A weight to repeat counts only while the workout that left it is the newest one with a working set
 * of the exercise. It is asked when the target is made and nothing is written, so a delete of the
 * newer workout brings the repeat back.
 */
import { liftDays, oldestFirst } from "./painCap";
import { isSnapshot, newestSnapshot } from "./snapshot";
import type { WorkoutRecord } from "./workoutTypes";

/** `snapshots` are the rows as stored. The newest one with `key` is of the finish that left it. */
export function isRepeatOver(all: WorkoutRecord[], snapshots: unknown[], key: string): boolean {
  const left = newestSnapshot(
    snapshots.filter(isSnapshot).filter(({ holds }) => !!holds && key in holds),
  );
  const source = left && all.find(({ id }) => id === left.sessionId);
  // Without the workout there is nothing to compare with, so the repeat stays
  if (!source) return false;
  return all.some(
    (workout) =>
      workout !== source &&
      oldestFirst(workout, source) > 0 &&
      liftDays([workout], key).some(({ sets }) => sets.length > 0),
  );
}
