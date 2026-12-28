/**
 * A weight to repeat counts only while the workout that left it is the newest one with a working set
 * of the exercise. It is asked when the target is made and nothing is written, so a delete of the
 * newer workout brings the repeat back.
 */
import { newestFirst } from "./history";
import { liftDays } from "./painCap";
import { isSnapshot, newestSnapshot } from "./snapshot";
import type { WorkoutRecord } from "./workoutTypes";

const didIt = (workout: WorkoutRecord, key: string): boolean =>
  liftDays([workout], key).some(({ sets }) => sets.length > 0);

/** `snapshots` are the rows as stored. The newest one with `key` is of the finish that left it. */
export function isRepeatOver(all: WorkoutRecord[], snapshots: unknown[], key: string): boolean {
  const left = newestSnapshot(
    snapshots.filter(isSnapshot).filter(({ holds }) => !!holds && key in holds),
  );
  const source = left && all.find(({ id }) => id === left.sessionId);
  // Without the workout there is nothing to compare with, so the repeat stays
  if (!source) return false;
  // In the order of `pastSets`, so that what ends the repeat is also what the history starts from
  return all.some(
    (workout) => workout !== source && newestFirst(workout, source) < 0 && didIt(workout, key),
  );
}
