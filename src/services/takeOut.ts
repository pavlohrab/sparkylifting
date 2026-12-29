/** Remove set, Remove exercise and Swap in the running workout, each with its Undo. */
import type { RoutineExercise } from "../core/routineTypes";
import { type LiveSession, removeExercise, removeSet } from "../core/running";
import { putExerciseBack, putSetBack, removableSet, swapBack } from "../core/takeOut";
import type { AddResult, Running, WorkoutServices } from "./workoutTypes";

type Back = (now: LiveSession, before: LiveSession) => LiveSession;

const asItIs = (r: Running): Running => r;

/** `before` is as it was when the sets of `key` left. `also` is what comes back with them. */
function undoer(workout: WorkoutServices, before: Running, key: string, back: Back, also = asItIs) {
  const { session } = before;
  const pain = before.hurt.find((one) => one.key === key);
  const ids = session.exercises.flatMap((e) => e.sets.map((set) => set.id));
  return () => {
    const now = workout.running();
    if (now?.session.id !== session.id) return;
    // Sets that come back are as they were. After a new pain they are new sets, and get lighter
    const isSamePain = now.hurt.find((one) => one.key === key) === pain;
    void workout.change(
      (one) => also({ ...one, session: back(one.session, session) }),
      isSamePain ? ids : [],
    );
  };
}

/** `isMissed`: another set doesn’t stand in for the one that leaves. */
function takeOut(
  workout: WorkoutServices,
  r: Running,
  key: string,
  less: LiveSession,
  back: Back,
  isMissed = false,
): () => void {
  const counted =
    (by: 1 | -1) =>
    (now: Running): Running =>
      isMissed
        ? {
            ...now,
            removed: { ...now.removed, [key]: Math.max(0, (now.removed?.[key] ?? 0) + by) },
          }
        : now;
  const undo = undoer(workout, r, key, back, counted(-1));
  void workout.change((now) => counted(1)({ ...now, session: less }));
  return undo;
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
  // Without it the others can all look good, and the weight would go up. An added one wasn't planned
  const place = working.indexOf(set);
  const isMissed = set.completedAt !== null && place >= 0 && place < (r.planned[exercise.key] ?? 0);
  const undo = takeOut(
    ...([workout, r, exercise.key, removeSet(r.session, set.id)] as const),
    (now, before) => putSetBack(now, before, set.id),
    isMissed,
  );
  return { number: set.warmup ? "W" : `${place + 1}`, undo };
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
