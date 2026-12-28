/**
 * Brings in the workouts that were made elsewhere. No page number is kept, because a workout that is
 * added between two pages moves all others down by one. Every pass starts at page 1 and skips what
 * we have.
 */
import { daysBetween } from "../core/body";
import { matchServer } from "../core/match";
import type { ServerExercise } from "../core/match";
import type { LocalStore } from "../services/store/storeTypes";
import { bringExercises, exerciseIds } from "./exercises";
import { fromSession } from "./fromSession";
import { ApiError } from "./http";
import { canEditGroupedWorkout } from "./serverTypes";
import type { ExerciseSessionResponse } from "./serverTypes";
import type { SyncServer } from "./syncTypes";

/** `later`: ids of workouts that weren't finished. */
type PullState = { complete: boolean; later: string[] };

/** How long the answers about effort and pain count. */
const FEEDBACK_DAYS = 28;

const isNotFound = (error: unknown) => error instanceof ApiError && error.statusCode === 404;

async function orNotFound<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

function today(): string {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const exerciseIdsOf = (s: ExerciseSessionResponse): string[] =>
  (s.type === "preset" ? s.exercises : [s]).flatMap((e) => e.exercise_id ?? []);

/** A row, also a deleted one, or a link. */
async function isKnown(store: LocalStore, account: string, id: string): Promise<boolean> {
  if (await store.row("workout", id)) return true;
  return (await store.findLink(account, "workout", id)) !== null;
}

/**
 * A walk, a run or a ride that was logged by itself. Cardio stays out for now, because it would show
 * as a lift. A grouped workout always comes in.
 */
async function isCardio(
  s: ExerciseSessionResponse,
  theirs: () => Promise<Map<string, ServerExercise>>,
): Promise<boolean> {
  if (s.type !== "individual") return false;
  if (s.sets.some((set) => (set.reps ?? 0) > 0 || (set.weight ?? 0) > 0)) return false;
  const snapshot = s.exercise_snapshot as { category?: string | null } | null;
  const category =
    snapshot?.category ??
    (s.exercise_id === null ? null : (await theirs()).get(s.exercise_id)?.category);
  return category?.toLowerCase() === "cardio";
}

/**
 * One pass over the history, the newest first. `more`: the history isn't complete yet, run again.
 * An error goes up, what was saved stays.
 */
export async function pullWorkouts(
  store: LocalStore,
  server: SyncServer,
  account: string,
): Promise<{ added: number; more: boolean }> {
  const stateId = `pull:${account}`;
  const before = (await store.get<PullState>("setting", stateId)) ?? { complete: false, later: [] };
  const saveState = (value: PullState) => store.write([{ kind: "setting", id: stateId, value }]);

  let read: Promise<Map<string, ServerExercise>> | null = null;
  /** The server's exercises, read at most once in a pass. */
  const theirs = () =>
    (read ??= server.exercises().then((all) => new Map(all.map((e) => [e.id, e]))));

  const later = new Set<string>();
  const day = today();
  let added = 0;
  let isMarked = false;

  async function bring(sessions: ExerciseSessionResponse[]): Promise<void> {
    let ids = await exerciseIds(store, account);
    const unknown = new Set(sessions.flatMap(exerciseIdsOf).filter((id) => ids.keyOf(id) === null));
    if (unknown.size) {
      const all = await theirs();
      await bringExercises(
        store,
        account,
        [...unknown].flatMap((id) => all.get(id) ?? []),
      );
      ids = await exerciseIds(store, account);
    }
    const all = read ? await read : new Map<string, ServerExercise>();
    // By its name too: of two equal exercises on the server, one may have no link that we can read
    const keyOf = (id: string) => {
      const exercise = all.get(id);
      return ids.keyOf(id) ?? (exercise ? (matchServer(exercise)?.id ?? null) : null);
    };

    for (const s of sessions) {
      const isRecent =
        s.type === "preset" &&
        s.status !== "planned" &&
        s.status !== "in_progress" &&
        s.entry_date !== null &&
        daysBetween(s.entry_date.slice(0, 10), day) <= FEEDBACK_DAYS;
      const feedback = isRecent ? await orNotFound(server.readFeedback(s.id)) : null;
      const presetId = s.type === "preset" ? s.workout_preset_id : null;
      const routine =
        presetId === null ? null : await store.findLink(account, "routine", String(presetId));
      const record = fromSession(s, feedback, keyOf, () => routine?.id ?? null);
      if (record === "later") later.add(s.id);
      if (record === "later" || record === null) continue;

      // A pass that stops after this would leave workouts behind the pages that we have, so until it
      // ends the history isn't complete
      if (before.complete && !isMarked) {
        await saveState({ complete: false, later: before.later });
        isMarked = true;
      }
      const source = s.type === "preset" ? s.source : (s.source ?? null);
      const isSaved = await store.write(
        [{ kind: "workout", id: record.id, value: record, ifChange: 0 }],
        [
          {
            account,
            kind: "workout",
            id: record.id,
            link: {
              serverId: s.id,
              state: canEditGroupedWorkout(source) ? "linked" : "kept",
              sentChange: 1,
              revision: s.type === "preset" ? (s.revision ?? null) : null,
              original: s.type === "preset" ? { source } : { entry: true },
            },
          },
        ],
      );
      if (isSaved) added += 1;
    }
  }

  let hasMore = true;
  for (let page = 1; hasMore; page += 1) {
    const { sessions, pagination } = await server.history(page);
    hasMore = pagination.hasMore;
    const fresh: ExerciseSessionResponse[] = [];
    let skipped = 0;
    for (const s of sessions) {
      if (await isKnown(store, account, s.id)) continue;
      if (await isCardio(s, theirs)) skipped += 1;
      else fresh.push(s);
    }
    if (fresh.length) await bring(fresh);
    // A page of walks only says nothing about what we have, so it doesn't end the pass
    else if (before.complete && skipped < sessions.length) break;
  }

  for (const id of before.later) {
    if (await isKnown(store, account, id)) continue;
    const workout = await orNotFound(server.getWorkout(id));
    if (workout) await bring([workout]);
  }

  // `break` leaves `hasMore` true, and only a pass that is complete already breaks
  const complete = before.complete || (!hasMore && added === 0);
  await saveState({ complete, later: [...later] });
  return { added, more: !complete };
}
