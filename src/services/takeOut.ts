/** Remove set and Remove exercise in the running workout, each with its Undo. */
import { type LiveSession, removeExercise, removeSet } from "../core/running";
import { putExerciseBack, putSetBack, removableSet } from "../core/takeOut";
import type { Running, WorkoutServices } from "./workoutTypes";

type Back = (now: LiveSession, before: LiveSession) => LiveSession;

function takeOut(
  workout: WorkoutServices,
  r: Running,
  key: string,
  less: LiveSession,
  back: Back,
): () => void {
  const before = r.session;
  const pain = r.hurt.find((one) => one.key === key);
  const ids = before.exercises.flatMap((e) => e.sets.map((set) => set.id));
  void workout.change((now) => ({ ...now, session: less }));
  return () => {
    const now = workout.running();
    if (now?.session.id !== before.id) return;
    // Sets that come back are as they were. After a new pain they are new sets, and get lighter
    const isSamePain = now.hurt.find((one) => one.key === key) === pain;
    void workout.change(
      (one) => ({ ...one, session: back(one.session, before) }),
      isSamePain ? ids : [],
    );
  };
}

/** `place` is the one of the set in its exercise, or `null` when there is no set to take. */
export function takeSetOut(workout: WorkoutServices, entryId: string) {
  const r = workout.running();
  const exercise = r?.session.exercises.find((e) => e.entryId === entryId);
  const set = exercise && removableSet(exercise);
  if (!r || !exercise || !set) return null;
  const undo = takeOut(workout, r, exercise.key, removeSet(r.session, set.id), (now, before) =>
    putSetBack(now, before, set.id),
  );
  return { place: exercise.sets.indexOf(set), undo };
}

export function takeExerciseOut(workout: WorkoutServices, entryId: string) {
  const r = workout.running();
  const exercise = r?.session.exercises.find((e) => e.entryId === entryId);
  if (!r || !exercise) return null;
  const less = removeExercise(r.session, entryId);
  const undo = takeOut(workout, r, exercise.key, less, (now, before) =>
    putExerciseBack(now, before, entryId),
  );
  return { undo };
}
