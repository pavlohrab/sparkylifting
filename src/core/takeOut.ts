/** A set or an exercise that leaves the running workout by the person's choice, and its way back. */
import {
  type LiveExercise,
  type LiveSession,
  type LiveSet,
  removeExercise,
  removeSet,
} from "./running";

/** The last set that isn't ticked. The only set stays, because Remove exercise takes that one. */
export function removableSet({ sets }: LiveExercise): LiveSet | undefined {
  return sets.length > 1 ? sets.findLast((set) => set.completedAt === null) : undefined;
}

/** `before` had the set. What happened since it was taken out stays. */
export function putSetBack(now: LiveSession, before: LiveSession, setId: string): LiveSession {
  const old = before.exercises.find((e) => e.sets.some((set) => set.id === setId));
  const place = old?.sets.findIndex((set) => set.id === setId) ?? -1;
  const live = now.exercises.find((e) => e.entryId === old?.entryId);
  if (!old || !live || live.sets.some((set) => set.id === setId)) return now;
  const sets = [...live.sets.slice(0, place), old.sets[place]!, ...live.sets.slice(place)];
  return { ...now, exercises: now.exercises.map((e) => (e === live ? { ...live, sets } : e)) };
}

/** `before` had the exercise. Its partners in a superset get the group back. */
export function putExerciseBack(
  now: LiveSession,
  before: LiveSession,
  entryId: string,
): LiveSession {
  const place = before.exercises.findIndex((e) => e.entryId === entryId);
  const old = before.exercises[place];
  if (!old || now.exercises.some((e) => e.entryId === entryId)) return now;
  // Added again since then: that one stays, and gets the sets that were done
  const known = new Set(before.exercises.map((e) => e.entryId));
  const again = now.exercises.find((e) => e.key === old.key && !known.has(e.entryId));
  if (again) {
    const has = new Set(again.sets.map((set) => set.id));
    const done = old.sets.filter((set) => set.completedAt !== null && !has.has(set.id));
    const live = { ...again, sets: [...done, ...again.sets] };
    return { ...now, exercises: now.exercises.map((e) => (e === again ? live : e)) };
  }
  const group = old.supersetGroup;
  const partners = new Set(
    before.exercises.flatMap((e) => (group !== null && e.supersetGroup === group ? e.entryId : [])),
  );
  const others = now.exercises.map((e) =>
    partners.has(e.entryId) && e.supersetGroup === null ? { ...e, supersetGroup: group } : e,
  );
  return { ...now, exercises: [...others.slice(0, place), old, ...others.slice(place)] };
}

/** What a swap takes of the old exercise. With a ticked set, the exercise stays with its ticked ones. */
export function withoutOpen(s: LiveSession, { entryId, sets }: LiveExercise): LiveSession {
  const open = sets.filter((set) => set.completedAt === null);
  if (open.length === sets.length) return removeExercise(s, entryId);
  return open.reduce((rest, { id }) => removeSet(rest, id), s);
}

/** `before` had the exercise `entryId`, and not yet the one with `newKey`. What was ticked stays. */
export function swapBack(
  now: LiveSession,
  before: LiveSession,
  entryId: string,
  newKey: string,
): LiveSession {
  const old = before.exercises.find((e) => e.entryId === entryId);
  if (!old) return now;
  const known = new Set(before.exercises.map((e) => e.entryId));
  const added = now.exercises.find((e) => e.key === newKey && !known.has(e.entryId));
  const isThere = now.exercises.some((e) => e.entryId === entryId);
  const back = isThere
    ? old.sets.reduce((s, set) => putSetBack(s, before, set.id), now)
    : putExerciseBack(now, before, entryId);
  return added ? withoutOpen(back, added) : back;
}
