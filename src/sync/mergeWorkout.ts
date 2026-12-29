/**
 * A workout that was changed on the phone and on the web keeps both changes. `base` is what both had
 * at the last sync. Each exercise takes the side that changed it, and the phone when both did.
 */
import { poolPartOf } from "../core/poolSession";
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

/** A part of a swim without a tick. It stays, so that it can be filled in later. */
const isOpen = ({ key, sets }: DoneExercise) => !sets.length && poolPartOf(key) !== null;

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
 * The pain of the server's exercise, for the sets that the phone has of it. With none of them left
 * it comes with the sets that hurt, so that the next weight goes down from them.
 */
function placedPain({ pain, sets }: DoneExercise, mine: DoneSet[]): DoneExercise["pain"] {
  if (!pain) return null;
  const after = Math.min(pain.after, mine.filter((set) => !set.warmup).length);
  if (after || !pain.after) return { ...pain, after };
  const hurt = sets.filter((set) => !set.warmup).slice(0, pain.after);
  return { after, bar: hurt.map(({ kg, reps, seconds }) => ({ kg, reps, seconds })) };
}

/**
 * Adds the feel and the pain that only the server has, and nothing else. With `base` an exercise
 * that hurt and was removed here comes back without sets, as `base` names it.
 */
export function withFeedback<T extends Snapshot>(mine: T, theirs: Snapshot, base?: Snapshot): T {
  const there = byId(theirs.exercises);
  const exercises = byId(
    mine.exercises.map((e) => {
      const t = there.get(e.entryId);
      return e.pain || !t?.pain ? e : { ...e, pain: placedPain(t, e.sets) };
    }),
  );
  for (const t of base ? theirs.exercises : []) {
    if (!t.pain || exercises.has(t.entryId)) continue;
    const known = base!.exercises.find((e) => e.entryId === t.entryId) ?? t;
    exercises.set(t.entryId, { ...known, sets: [], pain: placedPain(t, []) });
  }
  const order = inOrder(
    mine.exercises.map((e) => e.entryId),
    theirs.exercises.map((e) => e.entryId).filter((id) => exercises.has(id)),
  );
  return {
    ...mine,
    feel: mine.feel ?? theirs.feel,
    pain: mine.pain || theirs.pain,
    exercises: order.map((id) => exercises.get(id)!),
  };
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
    const added = b?.pain || !t ? null : t.pain;
    // The server never has a part of a swim that wasn't ticked, so there it wasn't removed
    if (p && !t && isOpen(p) && !b?.sets.length) return p;
    const isPhone = !sameExercise(p, b);
    const isWeb = !sameExercise(t, b);
    if (!isPhone && isWeb) {
      if (!t) return p?.pain ? { ...p, sets: [] } : null;
      if (!p) return t;
      const name = t.key === p.key ? p.name : t.name;
      const pain = p.pain ?? added;
      return { ...p, key: t.key, name, supersetGroup: t.supersetGroup, sets: t.sets, pain };
    }
    if (p) return { ...p, pain: p.pain ?? (added && placedPain(t!, p.sets)) };
    // Removed here and changed on the web
    if (isPhone && isWeb) return t ?? null;
    // Removed here before its pain was known
    return added ? { ...t!, sets: [], pain: placedPain(t!, []) } : null;
  };

  /** The time of all sets of a part, or of its last one. One that is gone on the web stays here. */
  const withTimeOf = (e: DoneExercise): DoneExercise => {
    if (!mine.has(e.entryId)) return e;
    const changed = (["seconds", "last"] as const).flatMap((key) => {
      const [p, t, b] = [mine, there, before].map((side) => side.get(e.entryId)?.[key]);
      return t && t !== b && p === b ? [[key, t]] : [];
    });
    return changed.length ? { ...e, ...Object.fromEntries(changed) } : e;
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
    return e && (e.sets.length || e.pain || isOpen(e)) ? [withTimeOf(e)] : [];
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
