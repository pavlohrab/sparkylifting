import type { Hold } from "../core/targets";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../core/workoutTypes";

const SPORTS: unknown[] = ["lift", "swim", "polo"] satisfies WorkoutRecord["sport"][];
const FEELS: unknown[] = ["easy", "ok", "hard", null] satisfies WorkoutRecord["feel"][];

const isTime = (value: unknown) => typeof value === "string" && !Number.isNaN(Date.parse(value));

const isExercise = (value: unknown) => {
  const done = value as DoneExercise | null;
  return (
    typeof done?.key === "string" &&
    typeof done.planned === "number" &&
    (done.pain === null || typeof done.pain === "object") &&
    Array.isArray(done.sets) &&
    done.sets.every((set) => typeof set?.warmup === "boolean")
  );
};

/** Whether a row has what the body needs of a workout. */
export function isWorkout(value: unknown): value is WorkoutRecord {
  const workout = value as WorkoutRecord | null;
  return (
    typeof workout?.id === "string" &&
    typeof workout.name === "string" &&
    [workout.date, workout.startedAt, workout.finishedAt].every(isTime) &&
    SPORTS.includes(workout.sport) &&
    FEELS.includes(workout.feel) &&
    typeof workout.pain === "boolean" &&
    Array.isArray(workout.exercises) &&
    workout.exercises.every(isExercise)
  );
}

const isAmount = (value: unknown) => value === null || typeof value === "number";

const isSet = (value: unknown) => {
  const set = value as DoneSet | null;
  return typeof set?.kg === "number" && isAmount(set.reps) && isAmount(set.seconds);
};

const isSets = (value: unknown) => Array.isArray(value) && value.every(isSet);

/** Whether a row has sets to repeat. */
export function isRepeat(value: unknown): value is Hold {
  const hold = value as Hold | null;
  return hold?.reason === "repeat" && isSets(hold.sets) && hold.sets.length > 0;
}

/** Whether a workout also has what the next weight needs: its sets and those that were asked for. */
export const hasTargets = ({ exercises }: WorkoutRecord): boolean =>
  exercises.every(
    ({ asked, full, sets }) =>
      isSets(sets) && (asked === null || isSets(asked)) && (full === null || isSets(full)),
  );
