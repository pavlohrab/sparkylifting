/** Reads the server's copy of a workout and puts what was changed there into the phone's. */
import type { WorkoutRecord } from "../core/workoutTypes";
import type { Link, LocalStore, Row } from "../services/store/storeTypes";
import { repeatFollows } from "../services/takeBackHolds";
import { bringExercises, exerciseIds } from "./exercises";
import { fromSession } from "./fromSession";
import { merge, snapshotOf, type Snapshot } from "./mergeWorkout";
import type { PresetSessionResponse } from "./serverTypes";
import type { SyncServer } from "./syncTypes";

/**
 * What `original` of the link says of a workout that the server has. `base` is what both had at the
 * last sync, and `sent` what may have arrived since. `pulled`: it was made elsewhere.
 */
export type Original = {
  source?: string;
  entry?: true;
  pulled?: true;
  base?: Snapshot;
  sent?: Snapshot[];
};
export const originalOf = (link: Link) => link.original as Original | null;

export async function setLink(store: LocalStore, account: string, id: string, link: Link | null) {
  await store.write([], [{ account, kind: "workout", id, link }]);
}

/**
 * Puts what was changed on the web into the workout of the phone, and saves it before anything is
 * sent. So the phone has it, whatever becomes of the answer. Null when the phone has changed it
 * meanwhile, or the web has not finished it: then this run sends nothing.
 */
export async function reconcile(
  store: LocalStore,
  server: SyncServer,
  account: string,
  { id, change }: Row,
  w: WorkoutRecord,
  link: Link,
  there: PresetSessionResponse,
) {
  const original = originalOf(link)!;
  const unknown = new Set(there.exercises.flatMap((e) => e.exercise_id ?? []));
  let ids = await exerciseIds(store, account);
  if ([...unknown].some((one) => ids.keyOf(one) === null)) {
    const all = await server.exercises();
    await bringExercises(
      store,
      account,
      all.filter((e) => unknown.has(e.id)),
    );
    ids = await exerciseIds(store, account);
  }
  const feedback = await server.readFeedback(there.id);
  const read = fromSession(there, feedback, ids.keyOf, () => w.routineId, !original.pulled);
  if (read === "later") return null;
  const theirs: Snapshot = read ?? { ...snapshotOf(w), pain: false, exercises: [] };
  // One without a set and, after a lost feedback, without its pain is still there
  const listed = new Set(theirs.exercises.map((e) => e.entryId));
  const bare = w.exercises.filter(
    (e) =>
      !listed.has(e.entryId) && there.exercises.some((t) => t.id === e.entryId && !t.sets.length),
  );
  theirs.exercises = [...theirs.exercises, ...bare.map((e) => ({ ...e, sets: [], pain: null }))];

  const merged = merge(w, theirs, original.base!, original.sent ?? []);
  // Nothing is left. A record without an exercise would never be read again, or would delete the
  // workout there. So it waits until one side has a set.
  if (!merged.exercises.length) return null;
  const next: Link = {
    ...link,
    revision: there.revision ?? null,
    original: {
      ...original,
      base: snapshotOf(theirs),
      // What was sent before this read has arrived or never will
      sent: [snapshotOf(merged)],
    },
  };
  // Not written when the web changed nothing, so that the change of the row stays
  if (JSON.stringify(merged) === JSON.stringify(w)) {
    await setLink(store, account, id, next);
    return { w, link: next, change, feedback, ids };
  }
  const repeats = await repeatFollows(store, w, merged);
  const isSaved = await store.write(
    [
      { kind: "workout", id, value: merged, ifChange: change },
      ...repeats.map(({ before: _, ...write }) => write),
    ],
    [{ account, kind: "workout", id, link: next }],
  );
  if (!isSaved) return null;
  const row = (await store.row("workout", id))!;
  return { w: merged, link: next, change: row.change, feedback, ids };
}
