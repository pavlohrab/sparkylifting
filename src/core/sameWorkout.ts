/** Whether two records are one training: one from a file of Hevy, one that came another way. */
import type { WorkoutRecord } from "./workoutTypes";

const NEAR_MS = 5 * 60_000;

const plain = (name: string) =>
  name
    .replace(/\([^()]*\)/g, "")
    .trim()
    .toLowerCase();

const shareExercise = (a: WorkoutRecord, b: WorkoutRecord) =>
  a.exercises.some((one) =>
    b.exercises.some((other) => one.key === other.key || plain(one.name) === plain(other.name)),
  );

/** SparkyFitness' own import of Hevy keeps the day and no time of any set. */
const untimed = (w: WorkoutRecord) =>
  w.from !== "hevy" &&
  w.exercises.every((e) => e.sets.every((s) => !s.startedAt && !s.completedAt));

/** `here` is the one that is saved. */
export function sameWorkout(here: WorkoutRecord, coming: WorkoutRecord): boolean {
  // The cheap questions first, because years of workouts are compared
  if (Math.abs(Date.parse(here.startedAt) - Date.parse(coming.startedAt)) <= NEAR_MS) {
    return shareExercise(here, coming);
  }
  return (
    here.date === coming.date &&
    plain(here.name) === plain(coming.name) &&
    (untimed(here) || untimed(coming)) &&
    shareExercise(here, coming)
  );
}
