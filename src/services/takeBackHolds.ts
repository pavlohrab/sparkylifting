/**
 * What to repeat, when a workout is deleted or brought back. Each finish with an exercise decides its
 * hold, and the next one keeps it as what there was before. So a hold goes back only when no later
 * finish decided it, and otherwise the one from before goes into the snapshot of that later finish.
 */
import { sameSets } from "../core/history";
import { bySnapshotAge, isSnapshot } from "../core/snapshot";
import type { FinishSnapshot } from "../core/snapshot";
import type { Hold } from "../core/targets";
import type { WorkoutRecord } from "../core/workoutTypes";
import { toTarget } from "./finishRecord";
import type { Change, Kind, LocalStore } from "./store/storeTypes";
import { isRepeat, isWorkout } from "./workoutRow";

/** A change, with what the row had before it. */
export type Step = Change & { ifChange: number; before: unknown };

/** `null` when the row already has this value. */
export async function step(
  store: LocalStore,
  kind: Kind,
  id: string,
  value: unknown,
): Promise<Step | null> {
  const row = await store.row(kind, id);
  const before = row?.value ?? null;
  if (JSON.stringify(before) === JSON.stringify(value)) return null;
  return { kind, id, value, ifChange: row?.change ?? 0, before };
}

/** The keys for which a finish decided what to repeat, as in `finishRecord`. */
const decided = ({ exercises }: WorkoutRecord): string[] =>
  exercises
    .filter(({ program, sets }) => !program && sets.some(({ warmup }) => !warmup))
    .map(({ key }) => key);

/** A hold in a snapshot, where `undefined` is no entry. It means the same as `null`. */
export type Kept = Hold | null | undefined;

/** Where what a finish left for `key` is now. `next` is `null` for the row `hold` itself. */
export type Slot = { key: string; next: FinishSnapshot | null; value: Kept };

const isSame = (a: Kept, b: Kept) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The slot of each key that the finish of `own` decided. */
export async function slotsAfter(
  store: LocalStore,
  all: FinishSnapshot[],
  own: FinishSnapshot,
  workout: unknown,
): Promise<Slot[]> {
  // Without holds it has nothing to give back
  if (!own.holds) return [];
  const keys = new Set([
    ...Object.keys(own.holds),
    ...(isWorkout(workout) ? decided(workout) : []),
  ]);
  const later = await Promise.all(
    all
      .filter((s) => s.sessionId !== own.sessionId && bySnapshotAge(s, own) > 0)
      .sort(bySnapshotAge)
      .map(async (snapshot) => {
        const record = await store.get<unknown>("workout", snapshot.sessionId);
        const done = isWorkout(record) ? decided(record) : [];
        return { snapshot, keys: new Set([...Object.keys(snapshot.holds ?? {}), ...done]) };
      }),
  );
  return Promise.all(
    [...keys].map(async (key): Promise<Slot> => {
      const next = later.find((l) => l.keys.has(key))?.snapshot ?? null;
      if (next) return { key, next, value: next.holds?.[key] };
      const row = await store.get<unknown>("hold", key);
      return { key, next, value: isRepeat(row) ? row : null };
    }),
  );
}

/** The snapshot with these holds. One that doesn't change stays as it is. */
export function withHolds(snapshot: FinishSnapshot, values: [string, Kept][]): FinishSnapshot {
  const changed = values.filter(([key, value]) => !isSame(snapshot.holds?.[key], value));
  if (changed.length === 0) return snapshot;
  const holds = { ...snapshot.holds };
  for (const [key, value] of changed) {
    if (value === undefined) delete holds[key];
    else holds[key] = value;
  }
  return { ...snapshot, holds };
}

/** Puts `valueOf` into each slot where it isn't there yet. */
export async function fill(
  store: LocalStore,
  slots: Slot[],
  valueOf: (key: string) => Kept,
): Promise<(Step | null)[]> {
  const rows = slots
    .filter(({ next, key, value }) => !next && !isSame(value, valueOf(key)))
    .map(({ key }) => step(store, "hold", key, valueOf(key) ?? null));
  const snapshots = new Map<FinishSnapshot, [string, Kept][]>();
  for (const { key, next } of slots) {
    if (next) snapshots.set(next, [...(snapshots.get(next) ?? []), [key, valueOf(key)]]);
  }
  return Promise.all([
    ...rows,
    ...[...snapshots].map(([s, values]) =>
      step(store, "snapshot", s.sessionId, withHolds(s, values)),
    ),
  ]);
}

/** The last working sets of the exercise in the workout, as something to repeat. */
const doneIn = ({ exercises }: WorkoutRecord, key: string) =>
  exercises
    .filter((e) => e.key === key)
    .map(({ sets }) => sets.filter((set) => !set.warmup).map(toTarget))
    .findLast((sets) => sets.length > 0) ?? [];

/**
 * A repeat that the finish of `before` left has its sets, so it follows their correction to `after`.
 */
export async function repeatFollows(
  store: LocalStore,
  before: WorkoutRecord,
  after: WorkoutRecord,
): Promise<Step[]> {
  const all = (await store.list<unknown>("snapshot")).filter(isSnapshot);
  const own = all.find((s) => s.sessionId === before.id);
  if (!own) return [];
  const slots = await slotsAfter(store, all, own, before);
  // Without a set of it the workout decides nothing about an exercise anymore
  const gone = new Set<string>();
  const corrected = ({ key, value }: Slot): Kept => {
    const done = doneIn(after, key);
    if (JSON.stringify(done) === JSON.stringify(doneIn(before, key))) return value;
    // So there is nothing to repeat, and what was there before this finish is back
    if (done.length === 0) {
      gone.add(key);
      return own.holds?.[key] ?? null;
    }
    if (!isRepeat(value)) return value;
    return { sets: sameSets(done, Math.max(value.sets.length, done.length)), reason: "repeat" };
  };
  const values = new Map(slots.map((slot) => [slot.key, corrected(slot)]));
  const steps = await fill(store, slots, (key) => values.get(key));
  // It keeps no entry, so that no later delete takes it for the finish that decided last
  if (gone.size > 0) {
    const holds = Object.entries(own.holds ?? {}).filter(([key]) => !gone.has(key));
    const value = { ...own, holds: Object.fromEntries(holds) };
    steps.push(await step(store, "snapshot", own.sessionId, value));
  }
  return steps.filter((s) => s !== null);
}
