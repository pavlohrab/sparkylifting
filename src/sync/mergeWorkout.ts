/**
 * A workout that was changed on the phone and on the web keeps both changes. `base` is what both had
 * at the last sync. Each exercise takes the side that changed it, and the phone when both did.
 */
import type { DoneExercise, DoneSet, WorkoutRecord } from "../core/workoutTypes";
import { sameInstant, sameNumber } from "./keepTheirs";

export type Snapshot = Pick<WorkoutRecord, "name" | "date" | "feel" | "pain" | "exercises">;

export const snapshotOf = ({ name, date, feel, pain, exercises }: Snapshot): Snapshot => ({
  name,
  date,
  feel,
  pain,
  exercises,
});

const typeOf = (s: DoneSet) => s.setType ?? (s.warmup ? "warmup" : "normal");

/** Only what the server keeps of a set. */
const sameSet = (a: DoneSet, b: DoneSet) =>
  typeOf(a) === typeOf(b) &&
  sameNumber(a.kg, b.kg) &&
  sameNumber(a.reps, b.reps) &&
  sameNumber(a.seconds, b.seconds) &&
  Math.abs((a.meters ?? 0) - (b.meters ?? 0)) < 0.01 &&
  sameNumber(a.restSeconds, b.restSeconds) &&
  sameNumber(a.rir, b.rir) &&
  sameNumber(a.rpe, b.rpe) &&
  sameInstant(a.completedAt, b.completedAt);

/** The pain is not a part of it, because a pain is kept however the sets go. */
const sameExercise = (a: DoneExercise | undefined, b: DoneExercise | undefined) =>
  a && b
    ? a.key === b.key &&
      a.supersetGroup === b.supersetGroup &&
      a.sets.length === b.sets.length &&
      a.sets.every((set, i) => sameSet(set, b.sets[i]!))
    : a === b;

const byId = (list: DoneExercise[]) => new Map(list.map((e) => [e.entryId, e]));

/** The order of `first`, with what only `second` has after the one that it follows there. */
function inOrder(first: string[], second: string[]): string[] {
  const order = [...first];
  second.forEach((id, i) => {
    if (order.includes(id)) return;
    order.splice(i === 0 ? 0 : order.indexOf(second[i - 1]!) + 1, 0, id);
  });
  return order;
}

/**
 * `theirs` is the server's copy, read as `fromSession` reads it. `sent` are versions that the server
 * may have from us, after an answer that never came: they are no change of the web.
 */
export function merge(
  w: WorkoutRecord,
  theirs: Snapshot,
  base: Snapshot,
  sent: Snapshot[],
): WorkoutRecord {
  const mine = byId(w.exercises);
  const there = byId(theirs.exercises);
  const before = byId(base.exercises);
  const ours = sent.map((s) => byId(s.exercises));

  const exerciseOf = (id: string): DoneExercise | null => {
    const p = mine.get(id);
    const t = there.get(id);
    const b =
      [...ours.map((s) => s.get(id)), before.get(id)].find(
        (one) => one && t && sameExercise(one, t),
      ) ?? before.get(id);
    // A pain is never taken away by the web
    const pain = p?.pain ?? (b?.pain ? null : (t?.pain ?? null));
    const isPhone = !sameExercise(p, b);
    const isWeb = !sameExercise(t, b);
    if (!isPhone && isWeb) {
      if (!t) return p?.pain ? { ...p, sets: [] } : null;
      if (!p) return t;
      const name = t.key === p.key ? p.name : t.name;
      return { ...p, key: t.key, name, supersetGroup: t.supersetGroup, sets: t.sets, pain };
    }
    if (p) return { ...p, pain };
    // Removed here and changed on the web
    return isPhone && isWeb ? (t ?? null) : null;
  };

  const phoneIds = w.exercises.map((e) => e.entryId);
  const webIds = theirs.exercises.map((e) => e.entryId);
  const known = new Set(base.exercises.map((e) => e.entryId));
  const movedHere =
    String(phoneIds.filter((id) => known.has(id))) !==
    String([...known].filter((id) => mine.has(id)));
  const order = movedHere ? inOrder(phoneIds, webIds) : inOrder(webIds, phoneIds);

  const exercises = order.flatMap((id) => {
    const e = exerciseOf(id);
    return e && (e.sets.length || e.pain) ? [e] : [];
  });
  return {
    ...w,
    name: w.name === base.name ? theirs.name : w.name,
    date: w.date === base.date ? theirs.date : w.date,
    feel: w.feel === base.feel ? (theirs.feel ?? w.feel) : w.feel,
    pain: w.pain || (!base.pain && theirs.pain),
    exercises,
  };
}
