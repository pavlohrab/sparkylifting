/** Remove set, Remove exercise and Swap in the running workout, each with its Undo. */
import type { RoutineExercise } from "../core/routineTypes";
import { type LiveSession, removeExercise, removeSet } from "../core/running";
import { putExerciseBack, putSetBack, removableSet, swapBack } from "../core/takeOut";
import type { AddResult, Running, WorkoutServices } from "./workoutTypes";

type Back = (now: LiveSession, before: LiveSession) => LiveSession;

/** `before` is as it was when the sets of `key` left. */
function undoer(workout: WorkoutServices, before: Running, key: string, back: Back) {
  const { session } = before;
  const pain = before.hurt.find((one) => one.key === key);
  const ids = session.exercises.flatMap((e) => e.sets.map((set) => set.id));
  return () => {
    const now = workout.running();
    if (now?.session.id !== session.id) return;
    // Sets that come back are as they were. After a new pain they are new sets, and get lighter
    const isSamePain = now.hurt.find((one) => one.key === key) === pain;
    void workout.change(
      (one) => ({ ...one, session: back(one.session, session) }),
      isSamePain ? ids : [],
    );
  };
}

/** `removed` counts the planned sets that leave with it. */
function takeOut(
  workout: WorkoutServices,
  r: Running,
  key: string,
  less: LiveSession,
  back: Back,
  removed = 0,
): () => void {
  const undoSets = undoer(workout, r, key, back);
  const count = (now: Running, by: number) =>
    by ? { ...now.removed, [key]: (now.removed?.[key] ?? 0) + by } : now.removed;
  void workout.change((now) => ({ ...now, session: less, removed: count(now, removed) }));
  return () => {
    undoSets();
    if (removed) void workout.change((now) => ({ ...now, removed: count(now, -removed) }));
  };
}

/** `swap` of the service, with an Undo when the exercise came in. */
export async function swapOut(
  workout: WorkoutServices,
  entryId: string,
  to: RoutineExercise,
  today: string,
  asPlanned: boolean,
): Promise<AddResult & { undo?: () => void; kept?: boolean; added?: boolean }> {
  const result = await workout.swap(entryId, to, today, asPlanned);
  if (result.state !== "added" || !result.before) return result;
  const { before } = result;
  const old = before.session.exercises.find((e) => e.entryId === entryId);
  if (!old) return result;
  const newKey = to.catalogId ?? to.ownId ?? "";
  const back = undoer(workout, before, old.key, (now, was) => swapBack(now, was, entryId, newKey));
  const undo = () => {
    back();
    // Why the new one is as it is today goes with it, and how many sets it was to have
    void workout.change((r) =>
      r.session.id !== before.session.id || r.session.exercises.some((e) => e.key === newKey)
        ? r
        : {
            ...r,
            planned: Object.fromEntries(
              Object.entries(r.planned).filter(([key]) => key !== newKey || key in before.planned),
            ),
            day: {
              ...r.day,
              changes: [
                ...r.day.changes.filter((one) => one.key !== newKey),
                ...before.day.changes.filter((one) => one.key === newKey),
              ],
            },
          },
    );
  };
  const kept = old.sets.some((set) => set.completedAt !== null);
  // With every set ticked nothing gives way, so the new one only comes on top
  return { ...result, undo, kept, added: old.sets.every((set) => set.completedAt !== null) };
}

/** `number` is the one of the set among the working sets, or "W" for a warm-up. */
export function takeSetOut(workout: WorkoutServices, entryId: string, setId: string) {
  const r = workout.running();
  const exercise = r?.session.exercises.find((e) => e.entryId === entryId);
  const set = exercise && removableSet(exercise, setId);
  if (!r || !exercise || !set) return null;
  const working = exercise.sets.filter((one) => !one.warmup);
  const had = r.planned[exercise.key];
  // A set that the person removes isn't missing. One that they had added wasn't planned
  const isPlanned = !set.warmup && had !== undefined && working.length <= had;
  const undo = takeOut(
    ...([workout, r, exercise.key, removeSet(r.session, set.id)] as const),
    (now, before) => putSetBack(now, before, set.id),
    isPlanned ? 1 : 0,
  );
  return { number: set.warmup ? "W" : `${working.indexOf(set) + 1}`, undo };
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
