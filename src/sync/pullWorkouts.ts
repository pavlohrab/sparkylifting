/**
 * Brings in the workouts that were made elsewhere. No page number is kept, because a workout that is
 * added between two pages moves all others down by one. Every pass starts at page 1 and skips what
 * we have. Once a week a pass reads all pages, because older workouts can be added later.
 */
import { CARDIO } from "../cardio/switch";
import { daysBetween } from "../core/body";
import { matchServer } from "../core/match";
import type { ServerExercise } from "../core/match";
import { sameWorkout } from "../core/sameWorkout";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { LocalStore } from "../services/store/storeTypes";
import { cardioOf, forgetTap, isOurCardio } from "./cardio";
import { emptyWorkout, isStillEmpty } from "./emptyWorkouts";
import type { EmptyWorkouts } from "./emptyWorkouts";
import { bringExercises, exerciseIds } from "./exercises";
import { fromSession } from "./fromSession";
import { ApiError } from "./http";
import { askLate, hasNoFeedback, withOpen } from "./lateFeedback";
import type { Open } from "./lateFeedback";
import { canEditGroupedWorkout } from "./serverTypes";
import type { ExerciseSessionResponse } from "./serverTypes";
import type { SyncServer } from "./syncTypes";
import { isWorkoutOfWatch, watchRecord } from "./watchCardio";

/**
 * `later`: ids of workouts that weren't finished or that the server refused to give. `day`: of the
 * last pass over all pages. `empty`: workouts without anything to show. It is one row for each
 * account. `open`: came in without feel and pain, and they may still arrive.
 */
type PullState = {
  complete: boolean;
  later: string[];
  day?: string | undefined;
  empty?: EmptyWorkouts | undefined;
  open?: Open[] | undefined;
  /** The walks and rides of a watch: the next page of older ones, or true when all are in. */
  walks?: number | true | undefined;
};

/** Pages of older history that one pass reads for walks and rides that were skipped before. */
const PIECE = 2;

/** A pass over all pages is due after this many days. */
const WHOLE_DAYS = 7;

/**
 * How old a workout is whose answers about effort and pain are still read. A pain keeps a weight
 * down for much longer than four weeks. It is one request for each workout.
 */
const FEEDBACK_DAYS = 180;

const isNotFound = (error: unknown) => error instanceof ApiError && error.statusCode === 404;

async function orNotFound<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/**
 * For a refusal that can concern one workout only, so that it doesn't stop the others. A 401, a 429
 * and no answer go up.
 */
function logRefusal(error: unknown, id: string): void {
  if (!(error instanceof ApiError) || error.statusCode === 401 || error.statusCode === 429) {
    throw error;
  }
  addLog(`[Lifting] Workout ${id} is left for later: ${error.statusCode}`, "WARNING");
}

const exerciseIdsOf = (s: ExerciseSessionResponse): string[] =>
  (s.type === "preset" ? s.exercises : [s]).flatMap((e) => e.exercise_id ?? []);

/** A row, also a deleted one, or a link. */
async function isKnown(store: LocalStore, account: string, id: string): Promise<boolean> {
  for (const kind of ["workout", "cardio"] as const) {
    if (await store.row(kind, id)) return true;
    if ((await store.findLink(account, kind, id)) !== null) return true;
  }
  return false;
}

/**
 * A walk, a run or a ride that was logged by itself. It never becomes a lift. A grouped workout
 * always comes in as one.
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
 * True when this one is here already from a file of Hevy. Then the one here stays, and the server's
 * is remembered as a deleted row, so that no later change here touches it.
 */
async function isImported(
  store: LocalStore,
  account: string,
  theirs: WorkoutRecord,
  saved: WorkoutRecord[],
  taken: Set<string>,
): Promise<boolean> {
  // A pain is never left out
  if (theirs.pain || theirs.exercises.some((e) => e.pain)) return false;
  const here = saved.find((w) => w.from === "hevy" && !taken.has(w.id) && sameWorkout(w, theirs));
  if (!here) return false;
  taken.add(here.id);
  // One that wasn't sent yet is on the server now, and is never sent
  const link = await store.link(account, "workout", here.id);
  const kept = { serverId: null, state: "kept" as const, revision: null, original: null };
  const row = await store.row("workout", here.id);
  await store.write(
    [
      { kind: "workout", id: theirs.id, value: theirs },
      { kind: "workout", id: theirs.id, value: null },
    ],
    link
      ? []
      : [{ account, kind: "workout", id: here.id, link: { ...kept, sentChange: row!.change } }],
  );
  return true;
}

/**
 * One pass over the history, the newest first. `more`: the history isn't complete yet, run again.
 * An error goes up, what was saved stays.
 */
export async function pullWorkouts(
  store: LocalStore,
  server: SyncServer,
  account: string,
  today: string,
): Promise<{ added: number; more: boolean }> {
  const stateId = `pull:${account}`;
  const before = (await store.get<PullState>("setting", stateId)) ?? { complete: false, later: [] };
  // A day ahead of today also counts, for a phone whose clock was set back
  const isQuick =
    before.complete &&
    before.day !== undefined &&
    Math.abs(daysBetween(before.day, today)) < WHOLE_DAYS;
  const saveState = ({ empty, open, ...state }: PullState) => {
    const value = {
      ...state,
      ...(empty && Object.keys(empty).length && { empty }),
      ...(open?.length && { open }),
    };
    return store.write([{ kind: "setting", id: stateId, value }]);
  };

  let read: Promise<Map<string, ServerExercise>> | null = null;
  /** The server's exercises, read at most once in a pass. */
  const theirs = () =>
    (read ??= server.exercises().then((all) => new Map(all.map((e) => [e.id, e]))));

  const later = new Set<string>();
  const empty: EmptyWorkouts = { ...before.empty };
  let open: Open[] = before.open ?? [];
  let added = 0;
  let isMarked = false;
  const taken = new Set<string>();
  let imported: Promise<WorkoutRecord[]> | null = null;
  /** The workouts that are saved, read at most once in a pass. */
  const saved = () => (imported ??= store.list<WorkoutRecord>("workout"));

  /** False: the row was there already. */
  async function bringWatch(s: ExerciseSessionResponse & { type: "individual" }) {
    const isSaved = await store.write(
      [{ kind: "cardio", id: s.id, value: watchRecord(s), ifChange: 0 }],
      [
        {
          account,
          kind: "cardio",
          id: s.id,
          link: {
            serverId: s.id,
            // Never sent and never changed there
            state: "kept",
            sentChange: 1,
            revision: null,
            original: { pulled: true },
          },
        },
      ],
    );
    if (isSaved) added += 1;
  }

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

    /**
     * A pass that stops after a save would leave workouts behind the pages that we have, so until
     * it ends the history isn't complete. Before the save, because a saved one isn't read again.
     */
    async function mark(isOpen = false): Promise<void> {
      if (!isOpen && (!before.complete || isMarked)) return;
      await saveState({ ...before, complete: false, empty, open });
      isMarked = true;
    }

    for (const s of sessions) {
      // One of our cardio workouts never becomes a lift, also when it can't be read
      if (isOurCardio(s)) {
        const cardio = cardioOf(s);
        if (!cardio) continue;
        await mark();
        // Before the save, because a saved one isn't read again
        await forgetTap(store, cardio);
        const isSaved = await store.write(
          [{ kind: "cardio", id: s.id, value: cardio, ifChange: 0 }],
          [
            {
              account,
              kind: "cardio",
              id: s.id,
              link: {
                serverId: s.id,
                state: "linked",
                sentChange: 1,
                revision: null,
                // As for a lift: not made here, so Health Connect doesn't get it
                original: { pulled: true },
              },
            },
          ],
        );
        if (isSaved) added += 1;
        continue;
      }
      if (CARDIO && s.type === "individual" && (await isCardio(s, theirs))) {
        // Without `mark`: a walk a day must not have the whole history read each time
        await bringWatch(s);
        continue;
      }
      const isRecent =
        s.type === "preset" &&
        s.status !== "planned" &&
        s.status !== "in_progress" &&
        s.entry_date !== null &&
        daysBetween(s.entry_date.slice(0, 10), today) <= FEEDBACK_DAYS;
      let feedback = null;
      if (isRecent) {
        try {
          feedback = await orNotFound(server.readFeedback(s.id));
        } catch (error) {
          // Not saved without its pain
          logRefusal(error, s.id);
          later.add(s.id);
          delete empty[s.id];
          continue;
        }
      }
      const presetId = s.type === "preset" ? s.workout_preset_id : null;
      const routine =
        presetId === null ? null : await store.findLink(account, "routine", String(presetId));
      const record = fromSession(s, feedback, keyOf, () => routine?.id ?? null);
      if (record === "later") later.add(s.id);
      const isOpen = !!feedback && s.type === "preset" && hasNoFeedback(feedback);
      // Saved at once, so that a pass that is cut off doesn't ask again
      if (record === null && feedback) {
        empty[s.id] = emptyWorkout(s, today);
        if (isOpen) open = withOpen(open, s, today, true);
        await saveState({ ...before, complete: before.complete && !isMarked, empty, open });
      }
      if (record === "later" || record === null) continue;
      delete empty[s.id];
      if (await isImported(store, account, record, await saved(), taken)) continue;

      if (isOpen) open = withOpen(open, s, today);
      await mark(isOpen);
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
              original:
                s.type === "preset" ? { source, base: record, pulled: true } : { entry: true },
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
      if (isStillEmpty(empty, s.id, today, s)) continue;
      if (isOurCardio(s)) {
        if (CARDIO) fresh.push(s);
        else skipped += 1;
      } else if (!(await isCardio(s, theirs))) fresh.push(s);
      else if (!CARDIO || !isWorkoutOfWatch(s, today)) skipped += 1;
      // Older ones that were skipped before come in by pieces, below
      else if (!isQuick || before.walks === true || page === 1) fresh.push(s);
    }
    if (fresh.length) await bring(fresh);
    // A page of walks only says nothing about what we have, so it doesn't end the pass
    else if (isQuick && skipped < sessions.length) break;
  }

  for (const id of before.later) {
    if ((await isKnown(store, account, id)) || isStillEmpty(empty, id, today)) continue;
    let workout;
    try {
      workout = await orNotFound(server.getWorkout(id));
    } catch (error) {
      logRefusal(error, id);
      later.add(id);
      continue;
    }
    if (workout && (CARDIO || !isOurCardio(workout))) await bring([workout]);
  }

  // Without those of this pass, which were asked just now
  const old = new Set(before.open?.map((o) => o.id));
  const asked = await askLate(
    store,
    server,
    account,
    today,
    open.filter((o) => old.has(o.id)),
    async (workout) => {
      delete empty[workout.id];
      await bring([workout]);
      return (await store.row("workout", workout.id)) !== null;
    },
  );
  open = [...open.filter((o) => !old.has(o.id)), ...asked].sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  // `break` leaves `hasMore` true, and only a quick pass breaks
  const complete = before.complete || (!hasMore && added === 0);
  const state = { complete, later: [...later], day: hasMore ? before.day : today, empty, open };
  // A pass over all pages has brought every one of them
  let walks = CARDIO && !isQuick && !hasMore ? true : before.walks;
  await saveState({ ...state, walks });
  if (CARDIO && walks !== true) {
    let page = walks ?? 1;
    for (let read = 0; read < PIECE && walks !== true; read += 1, page += 1) {
      const { sessions, pagination } = await server.history(page);
      for (const s of sessions) {
        if (s.type !== "individual" || isOurCardio(s) || !isWorkoutOfWatch(s, today)) continue;
        if (!(await isKnown(store, account, s.id)) && (await isCardio(s, theirs))) {
          await bringWatch(s);
        }
      }
      walks = pagination.hasMore ? page + 1 : true;
      await saveState({ ...state, walks });
    }
  }
  return { added, more: !complete || (CARDIO && walks !== true) };
}
