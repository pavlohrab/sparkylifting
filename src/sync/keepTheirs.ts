/**
 * An edit replaces the exercises on the server. A workout that this app didn't make has things
 * there that the phone never got, such as notes and sets that weren't checked off. They go back.
 */
import { poolPartOf } from "../core/poolSession";
import type { WorkoutRecord } from "../core/workoutTypes";
import { timeIn, withTime } from "./partTime";
import type {
  CreatePresetSessionRequest,
  PresetSessionResponse,
  UpdateWorkoutSessionFeedbackRequest,
  WorkoutSessionFeedbackResponse,
} from "./serverTypes";

export type SentExercise = NonNullable<CreatePresetSessionRequest["exercises"]>[number];
type SentSet = NonNullable<SentExercise["sets"]>[number];
type ThereSet = PresetSessionResponse["exercises"][number]["sets"][number];

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/offline/sessionsEqual.ts
// Copyright and license: see LICENSE.
export const sameNumber = (
  a: number | string | null | undefined,
  b: number | string | null | undefined,
): boolean => {
  const left = a == null || a === "" ? null : Number(a);
  const right = b == null || b === "" ? null : Number(b);
  if (left === null || right === null) return left === right;
  // Weights are stored to two decimals; ignore what rounding changes.
  return Math.abs(left - right) < 0.005;
};

export const sameInstant = (
  a: string | null | undefined,
  b: string | null | undefined,
): boolean => {
  if (a == null || b == null) return (a ?? null) === (b ?? null);
  return new Date(a).getTime() === new Date(b).getTime();
};

/** A workout of this app says what it asked for. One from elsewhere asked for nothing. */
export const madeElsewhere = (w: WorkoutRecord) =>
  // One from a file of Hevy was never there
  w.from !== "hevy" && w.exercises.some((e) => e.asked === null);

const sameSet = (mine: SentSet, there: ThereSet) =>
  mine.completed_at != null || there.completed_at != null
    ? sameInstant(mine.completed_at, there.completed_at)
    : (mine.set_type ?? "normal") === (there.set_type ?? "normal") &&
      sameNumber(mine.reps, there.reps) &&
      sameNumber(mine.weight, there.weight) &&
      sameNumber(mine.duration, there.duration) &&
      sameNumber(mine.distance, there.distance);

/** Also of a set that is checked off, whose time stays when its amounts are corrected. */
const sameWork = (mine: SentSet, there: ThereSet) =>
  sameSet(mine, there) &&
  sameNumber(mine.reps, there.reps) &&
  sameNumber(mine.duration, there.duration) &&
  sameNumber(mine.distance, there.distance) &&
  sameNumber(mine.rpe, there.rpe);

/** What a set has on the server and never on the phone. */
function extrasOf(set: ThereSet) {
  const { notes, side, is_pr } = set as ThereSet & Pick<SentSet, "notes" | "side" | "is_pr">;
  return {
    ...(notes === undefined ? {} : { notes }),
    ...(side === undefined ? {} : { side }),
    ...(is_pr === undefined ? {} : { is_pr }),
  };
}

/** A set that wasn't checked off, as it is. */
export const asSent = (set: ThereSet): SentSet => ({
  ...extrasOf(set),
  set_number: set.set_number,
  set_type: set.set_type,
  reps: set.reps,
  weight: set.weight,
  duration: set.duration,
  distance: set.distance ?? null,
  rest_time: set.rest_time,
  rpe: set.rpe,
  rir: set.rir ?? null,
  started_at: set.started_at ? new Date(set.started_at).toISOString() : null,
  completed_at: null,
});

/** `cameIn`: whether `fromSession` brought this set to the phone. */
function setsWith(mine: SentSet[], there: ThereSet[], cameIn: (s: ThereSet) => boolean) {
  const free = [...there];
  const sets = mine.map((set) => {
    const i = free.findIndex((one) => sameSet(set, one));
    return i < 0 ? set : { ...set, ...extrasOf(free.splice(i, 1)[0]!) };
  });
  for (const set of free.filter((s) => !cameIn(s)).sort((a, b) => a.set_number - b.set_number)) {
    sets.splice(set.set_number - 1, 0, asSent(set));
  }
  return sets.map((set, i) => ({ ...set, set_number: i + 1 }));
}

/**
 * The exercises to send: ours, with what the server has more for the same entry. A set or an
 * exercise that came to the phone and isn't there now stays removed.
 */
export function withTheirs(
  w: WorkoutRecord,
  there: PresetSessionResponse,
  mine: SentExercise[],
  keyOf: (serverId: string) => string | null,
  allCameIn = false,
): SentExercise[] {
  // As `fromSession`: when sets were checked off, the others didn't come in.
  const checked =
    there.exercises.some((e) => e.sets.some((s) => s.completed_at)) ||
    w.exercises.some((e) => e.sets.some((s) => s.completedAt));
  const cameIn = (set: ThereSet) => allCameIn || !checked || !!set.completed_at;

  // Our calories go with a change of the sets. Else a number that was written on the web stays.
  const isChanged = mine.some((exercise) => {
    const stored = there.exercises.find((e) => e.id === exercise.id)?.sets.filter(cameIn);
    const sets = exercise.sets ?? [];
    return stored?.length !== sets.length || !sets.every((set, i) => sameWork(set, stored[i]!));
  });

  const exercises = mine.map((exercise): SentExercise => {
    const stored = there.exercises.find((e) => e.id === exercise.id);
    if (!stored) return exercise;
    const { notes, calories_burned } = stored as typeof stored &
      Pick<SentExercise, "notes" | "calories_burned">;
    const { key, seconds } = w.exercises.find((e) => e.entryId === exercise.id)!;
    const isPart = poolPartOf(key) !== null;
    const isSameTime = !isPart || timeIn(notes) === (seconds ?? null);
    const written = isSameTime ? (notes ?? null) : withTime(notes, seconds);
    const isSameKey = stored.exercise_id !== null && keyOf(stored.exercise_id) === key;
    return {
      ...exercise,
      exercise_id: isSameKey ? stored.exercise_id : exercise.exercise_id,
      // The phone has no times for a set that was never checked off.
      ...(isSameTime && { duration_minutes: stored.duration_minutes }),
      ...(typeof calories_burned === "number" &&
      !(isChanged && exercise.calories_burned !== undefined)
        ? { calories_burned }
        : {}),
      // A workout of this app has none unless one was written on the web
      ...(allCameIn && notes == null && isSameTime ? {} : { notes: written }),
      sets: setsWith(exercise.sets ?? [], stored.sets, cameIn),
    };
  });

  const ids = new Set(mine.map((e) => e.id));
  there.exercises.forEach((stored, index) => {
    if (ids.has(stored.id) || stored.sets.some(cameIn)) return;
    const { notes, calories_burned } = stored as typeof stored &
      Pick<SentExercise, "notes" | "calories_burned">;
    exercises.splice(index, 0, {
      id: stored.id,
      exercise_id: stored.exercise_id,
      superset_group: stored.superset_group,
      duration_minutes: stored.duration_minutes,
      ...(typeof calories_burned === "number" ? { calories_burned } : {}),
      notes: notes ?? null,
      sets: stored.sets.map(asSent),
    });
  });
  return exercises.map((e, i) => ({ ...e, sort_order: i }));
}

/**
 * The feedback to send. It replaces all of it too, so the notes on a pain, how hard one exercise
 * was and what is said of an exercise that never came in go back. `sent` is what `withTheirs` gave.
 */
export function theirFeedback(
  w: WorkoutRecord,
  ours: UpdateWorkoutSessionFeedbackRequest | null,
  there: WorkoutSessionFeedbackResponse,
  sent: SentExercise[],
): UpdateWorkoutSessionFeedbackRequest {
  const exercises = sent.flatMap(({ id }) => {
    const before = there.exercises.find((e) => e.exercise_entry_id === id);
    const phone = w.exercises.find((e) => e.entryId === id);
    // Not on the phone
    if (!phone) return before ? [before] : [];
    const difficulty = before?.difficulty ?? null;
    if (!phone.pain && difficulty === null) return [];
    const note = phone.pain && before?.pain_note ? { pain_note: before.pain_note } : {};
    return [{ exercise_entry_id: id!, difficulty, pain: !!phone.pain, ...note }];
  });
  let session = ours?.session ?? null;
  const before = there.session;
  // The phone can't say this beside a pain of one exercise.
  if (before?.pain && w.exercises.some((e) => e.pain)) {
    session = { difficulty: session?.difficulty ?? null, pain: true };
  }
  if (session?.pain && before?.pain_note) session = { ...session, pain_note: before.pain_note };
  return { session, exercises };
}
