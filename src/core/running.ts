/**
 * The workout that is going on: its sets, their ticks and the rest between them. Every function gives
 * a new session and leaves the one it gets as it is. An unknown id or key gives the same session back.
 */
import type { LoggedSet } from "./targetTypes";
import type { DoneSet } from "./workoutTypes";

/** `completedAt` is `null` while the set is open. */
/** `typed`: the person put the number in, also when it is the one that was asked for. */
export type LiveSet = DoneSet & { id: string; typed?: boolean };

export type LiveExercise = {
  entryId: string;
  /** The id in the catalog, or the id of an own exercise. */
  key: string;
  name: string;
  supersetGroup: number | null;
  timed: boolean;
  stepKg: number;
  /** The sets from last time. */
  last: LoggedSet[];
  sets: LiveSet[];
};

/** `setId` is the set that started it. `seconds` is its whole length. */
export type Rest = { setId: string; seconds: number; endsAt: string };

/** The times are ISO times. */
export type LiveSession = {
  id: string;
  name: string;
  startedAt: string;
  exercises: LiveExercise[];
  rest: Rest | null;
};

const EMPTY_SET: LoggedSet = { kg: 0, reps: null, seconds: null, warmup: false };

const later = (time: string, seconds: number) =>
  new Date(Date.parse(time) + seconds * 1000).toISOString();

function findSet(s: LiveSession, setId: string): LiveSet | undefined {
  return s.exercises.flatMap((exercise) => exercise.sets).find((set) => set.id === setId);
}

function withSet(s: LiveSession, setId: string, to: Partial<LiveSet>): LiveSession {
  if (!findSet(s, setId)) return s;
  const exercises = s.exercises.map((exercise) => {
    if (!exercise.sets.some((set) => set.id === setId)) return exercise;
    const sets = exercise.sets.map((set) => (set.id === setId ? { ...set, ...to } : set));
    return { ...exercise, sets };
  });
  return { ...s, exercises };
}

/** Without the rest, if the set that started it is gone. */
function withoutLostRest(s: LiveSession): LiveSession {
  return s.rest && !findSet(s, s.rest.setId) ? stopRest(s) : s;
}

/** An exercise whose partners are gone is in no superset. */
function withoutLoneGroups(exercises: LiveExercise[]): LiveExercise[] {
  return exercises.map((exercise) => {
    const group = exercise.supersetGroup;
    if (group === null) return exercise;
    const members = exercises.filter((other) => other.supersetGroup === group);
    return members.length > 1 ? exercise : { ...exercise, supersetGroup: null };
  });
}

/** A routine can have an exercise twice. Its key means the first one, and `entryId` a certain one. */
const isNamed = (e: LiveExercise, key: string) => e.key === key || e.entryId === key;

/**
 * The places of these exercises, or `null` when one is missing. A key that is named twice means the
 * first and the second one.
 */
function placesOf(s: LiveSession, keys: string[]): number[] | null {
  const places: number[] = [];
  for (const key of keys) {
    const place = s.exercises.findIndex((e, at) => isNamed(e, key) && !places.includes(at));
    if (place < 0) return null;
    places.push(place);
  }
  return places;
}

/** In a superset only the last exercise is followed by a rest. */
function restsAfter(s: LiveSession, setId: string): boolean {
  const exercise = s.exercises.find((e) => e.sets.some((set) => set.id === setId));
  if (!exercise || exercise.supersetGroup === null) return true;
  const { supersetGroup } = exercise;
  return s.exercises.filter((e) => e.supersetGroup === supersetGroup).at(-1) === exercise;
}

const hasOpenSet = (s: LiveSession) =>
  s.exercises.some((exercise) => exercise.sets.some((set) => set.completedAt === null));

/** A set that is done already keeps its time. After the last open set there is no rest. */
export function tick(s: LiveSession, setId: string, now: string): LiveSession {
  const set = findSet(s, setId);
  if (!set || set.completedAt !== null) return s;
  const ticked = withSet(s, setId, { completedAt: now });
  if (!hasOpenSet(ticked)) return stopRest(ticked);
  return restsAfter(s, setId) ? startRest(ticked, setId, set.restSeconds ?? 0, now) : ticked;
}

export function untick(s: LiveSession, setId: string): LiveSession {
  if (!findSet(s, setId)?.completedAt) return s;
  const open = withSet(s, setId, { completedAt: null });
  return s.rest?.setId === setId ? stopRest(open) : open;
}

export function changeSet(
  s: LiveSession,
  setId: string,
  to: Partial<Pick<LiveSet, "kg" | "reps" | "seconds" | "rir" | "rpe" | "typed">>,
): LiveSession {
  return withSet(s, setId, to);
}

/** An open copy of the last set. Without one, it is like the last set of last time. */
export function addSet(s: LiveSession, key: string, id: string): LiveSession {
  const exercise = s.exercises.find((e) => isNamed(e, key));
  if (!exercise || findSet(s, id)) return s;
  const from = exercise.sets.at(-1);
  const { kg, reps, seconds, warmup } = from ?? exercise.last.at(-1) ?? EMPTY_SET;
  const added: LiveSet = {
    id,
    kg,
    reps,
    seconds,
    warmup,
    meters: from?.meters ?? null,
    setType: from?.setType ?? null,
    restSeconds: from?.restSeconds ?? null,
    // How a set felt and when it was done are only known afterwards.
    rir: null,
    rpe: null,
    startedAt: null,
    completedAt: null,
  };
  const longer = { ...exercise, sets: [...exercise.sets, added] };
  return { ...s, exercises: s.exercises.map((e) => (e === exercise ? longer : e)) };
}

export function removeSet(s: LiveSession, setId: string): LiveSession {
  if (!findSet(s, setId)) return s;
  const exercises = s.exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.filter((set) => set.id !== setId),
  }));
  return withoutLostRest({ ...s, exercises });
}

/** At the end without a place. An exercise that is there already is not added again. */
export function addExercise(
  s: LiveSession,
  e: LiveExercise,
  place = s.exercises.length,
): LiveSession {
  const isThere = s.exercises.some((exercise) => exercise.key === e.key);
  if (isThere || e.sets.some((set) => findSet(s, set.id))) return s;
  const at = Math.max(0, place);
  return { ...s, exercises: [...s.exercises.slice(0, at), e, ...s.exercises.slice(at)] };
}

export function removeExercise(s: LiveSession, key: string): LiveSession {
  const removed = s.exercises.find((e) => isNamed(e, key));
  if (!removed) return s;
  const others = s.exercises.filter((exercise) => exercise !== removed);
  return withoutLostRest({ ...s, exercises: withoutLoneGroups(others) });
}

/** Exercises that `keys` doesn't name come after the others, in the order they had. */
export function reorder(s: LiveSession, keys: string[]): LiveSession {
  const places = placesOf(s, keys);
  if (!places) return s;
  const named = places.flatMap((place) => s.exercises[place] ?? []);
  const others = s.exercises.filter((_, at) => !places.includes(at));
  return { ...s, exercises: [...named, ...others] };
}

/** Off: they stand alone again, and so does a partner that is left over. */
export function superset(s: LiveSession, keys: string[], on: boolean): LiveSession {
  const places = placesOf(s, keys);
  if (!places || (on && places.length < 2)) return s;
  const used = s.exercises.map((exercise) => exercise.supersetGroup ?? 0);
  const supersetGroup = on ? Math.max(0, ...used) + 1 : null;
  const exercises = s.exercises.map((exercise, at) =>
    places.includes(at) ? { ...exercise, supersetGroup } : exercise,
  );
  return { ...s, exercises: withoutLoneGroups(exercises) };
}

/** It takes the place of the rest before. One of 0 seconds changes nothing. */
export function startRest(
  s: LiveSession,
  setId: string,
  seconds: number,
  now: string,
): LiveSession {
  if (seconds <= 0 || !findSet(s, setId)) return s;
  return { ...s, rest: { setId, seconds, endsAt: later(now, seconds) } };
}

/** Adds seconds or, with a negative number, takes them away. With none left the rest is gone. */
export function changeRest(s: LiveSession, seconds: number, now: string): LiveSession {
  if (!s.rest) return s;
  const isOver = Date.parse(s.rest.endsAt) <= Date.parse(now);
  const endsAt = later(isOver ? now : s.rest.endsAt, seconds);
  if (Date.parse(endsAt) <= Date.parse(now)) return stopRest(s);
  return { ...s, rest: { ...s.rest, seconds: s.rest.seconds + seconds, endsAt } };
}

export function stopRest(s: LiveSession): LiveSession {
  return s.rest ? { ...s, rest: null } : s;
}

/** Whole seconds, rounded up. 0 without a rest and when it is over. */
export function restLeft(s: LiveSession, now: string): number {
  if (!s.rest) return 0;
  return Math.max(0, Math.ceil((Date.parse(s.rest.endsAt) - Date.parse(now)) / 1000));
}
