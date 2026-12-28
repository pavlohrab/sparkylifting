/** Sends the finished workouts of this phone to SparkyFitness, and their edits and deletes. */
import type { DoneExercise, DoneSet, Feel, WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { Link, LocalStore, Row } from "../services/store/storeTypes";
import { exerciseIds, type ExerciseIds } from "./exercises";
import { ApiError } from "./http";
import { madeElsewhere, sameInstant, sameNumber, theirFeedback, withTheirs } from "./keepTheirs";
import type { SentExercise } from "./keepTheirs";
import { snapshotOf } from "./mergeWorkout";
import { originalOf, reconcile, setLink, type Original } from "./reconcile";
import { canEditGroupedWorkout } from "./serverTypes";
import type {
  CreatePresetSessionRequest,
  PresetSessionResponse,
  UpdateWorkoutSessionFeedbackRequest,
  WorkoutSessionFeedbackResponse,
} from "./serverTypes";
import type { SyncServer } from "./syncTypes";

/** One without a set is in the record only because it hurt, and keeps the pain on the server. */
const sentOf = (w: WorkoutRecord) => w.exercises.filter((e) => e.sets.length > 0 || e.pain);

/**
 * A swim that hurt before anything was swum has no exercise to send, and the server takes no
 * workout without one. So its first part is sent with the pain.
 */
function withPainPlaced(w: WorkoutRecord): WorkoutRecord {
  const [first, ...rest] = w.exercises;
  if (w.sport === "lift" || !w.pain || !first || sentOf(w).length) return w;
  return { ...w, exercises: [{ ...first, pain: { after: 0, bar: [] } }, ...rest] };
}

const lastDone = (e: DoneExercise): number | null => {
  const times = e.sets.flatMap((s) => (s.completedAt === null ? [] : [Date.parse(s.completedAt)]));
  return times.length ? Math.max(...times) : null;
};

const minutesBetween = (from: number | null, to: number | null) =>
  from === null || to === null ? 0 : Math.max(0, (to - from) / 60_000);

const toSet = (s: DoneSet, index: number) => ({
  set_number: index + 1,
  set_type: s.setType ?? (s.warmup ? "warmup" : "normal"),
  // For an assisted machine this is the help.
  weight: s.kg === 0 ? null : s.kg,
  reps: s.reps,
  duration: s.seconds,
  distance: s.meters === null ? null : s.meters / 1000,
  rest_time: s.restSeconds,
  rir: s.rir,
  rpe: s.rpe,
  started_at: s.startedAt,
  completed_at: s.completedAt,
});

export function toSession(
  w: WorkoutRecord,
  serverIdOf: (key: string) => string,
  presetId: string | null,
): CreatePresetSessionRequest {
  const sent = sentOf(w);
  const exercises = sent.map((e, index): SentExercise => {
    const before = sent[index - 1];
    return {
      id: e.entryId,
      exercise_id: serverIdOf(e.key),
      sort_order: index,
      superset_group: e.supersetGroup,
      // A file of Hevy has no time of an exercise, so the first one has all of it
      duration_minutes:
        w.from === "hevy" && !before
          ? minutesBetween(Date.parse(w.startedAt), Date.parse(w.finishedAt))
          : minutesBetween(before ? lastDone(before) : Date.parse(w.startedAt), lastDone(e)),
      sets: e.sets.map(toSet),
    };
  });
  return {
    id: w.id,
    entry_date: w.date,
    name: w.name,
    finished_at: w.finishedAt,
    source: "manual",
    workout_preset_id: presetId === null ? null : Number(presetId),
    exercises,
  };
}

const DIFFICULTY = {
  easy: "too_easy",
  ok: "just_right",
  hard: "too_hard",
} as const satisfies Record<Feel, string>;

/** `entryIds` are those of the server, in the order of the exercises that were sent. */
export function toFeedback(
  w: WorkoutRecord,
  entryIds: string[],
): UpdateWorkoutSessionFeedbackRequest | null {
  const difficulty = w.feel === null ? null : DIFFICULTY[w.feel];
  const session = difficulty !== null || w.pain ? { difficulty, pain: w.pain } : null;
  const exercises = sentOf(w).flatMap((e, index) =>
    e.pain === null ? [] : [{ exercise_entry_id: entryIds[index]!, difficulty: null, pain: true }],
  );
  return session === null && !exercises.length ? null : { session, exercises };
}

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/offline/sessionsEqual.ts
// Copyright and license: see LICENSE.
/**
 * True when the server's copy of a workout holds exactly the exercises and
 * sets this phone sent: same exercises in the same order, same sets, same
 * logged values and completion times.
 *
 * Used when a save is refused because the workout "changed elsewhere". A
 * save can reach the server while its answer is lost; the workout then looks
 * changed although the change is this phone's own. If the server copy equals
 * what was sent, nothing was changed by anyone else and no one needs asking.
 */
function serverSessionMatchesSent(
  server: PresetSessionResponse,
  sent: readonly SentExercise[],
  /**
   * The other fields the same save carried. Matching sets alone must not let
   * a resend through: someone may have renamed the workout or changed its
   * notes or date meanwhile, and the resend would put the old values back.
   */
  fields?: {
    name?: string | null | undefined;
    notes?: string | null | undefined;
    description?: string | null | undefined;
    entry_date?: string | undefined;
    location?: string | null | undefined;
    /** A timestamp is compared as an instant; an explicit null (a resume) too. */
    finished_at?: string | null | undefined;
  },
): boolean {
  if (fields) {
    if (fields.location !== undefined && (server.location ?? null) !== (fields.location ?? null)) {
      return false;
    }
    if (fields.finished_at !== undefined && !sameInstant(server.finished_at, fields.finished_at)) {
      return false;
    }
    // A save with no name leaves the server's own name alone.
    if (fields.name != null && server.name !== fields.name) return false;
    if (fields.notes !== undefined && (server.notes ?? null) !== (fields.notes ?? null)) {
      return false;
    }
    if (
      fields.description !== undefined &&
      (server.description ?? null) !== (fields.description ?? null)
    ) {
      return false;
    }
    if (
      fields.entry_date !== undefined &&
      String(server.entry_date).slice(0, 10) !== String(fields.entry_date).slice(0, 10)
    ) {
      return false;
    }
  }
  if (server.exercises.length !== sent.length) return false;
  return sent.every((sentExercise, exerciseIndex) => {
    const stored = server.exercises[exerciseIndex]!;
    if (sentExercise.id != null && stored.id !== sentExercise.id) return false;
    if ((stored.exercise_id ?? null) !== (sentExercise.exercise_id ?? null)) {
      return false;
    }
    const sentSets = sentExercise.sets ?? [];
    if (stored.sets.length !== sentSets.length) return false;
    return sentSets.every((sentSet, setIndex) => {
      const storedSet = stored.sets[setIndex]!;
      return (
        sameNumber(storedSet.reps, sentSet.reps) &&
        sameNumber(storedSet.weight, sentSet.weight) &&
        sameNumber(storedSet.duration, sentSet.duration) &&
        sameNumber(storedSet.distance, sentSet.distance) &&
        sameInstant(storedSet.completed_at, sentSet.completed_at) &&
        // Only when sent: an omitted start leaves the server's value alone.
        (sentSet.started_at === undefined ||
          sameInstant(storedSet.started_at, sentSet.started_at)) &&
        (storedSet.set_type ?? null) === (sentSet.set_type ?? null)
      );
    });
  });
}

/**
 * What `serverSessionMatchesSent` leaves out, and the distance, where its tolerance is 5 m.
 * Only for a copy that it matched, so the exercises and sets line up.
 */
const sameDetails = (server: PresetSessionResponse, sent: readonly SentExercise[]) =>
  sent.every((exercise, i) => {
    const stored = server.exercises[i]!;
    return (
      sameNumber(stored.superset_group, exercise.superset_group) &&
      (exercise.sets ?? []).every((set, j) => {
        const there = stored.sets[j]!;
        return (
          sameNumber(there.rir, set.rir) &&
          sameNumber(there.rpe, set.rpe) &&
          sameNumber(there.rest_time, set.rest_time) &&
          Math.abs((there.distance ?? 0) - (set.distance ?? 0)) < 1e-6
        );
      })
    );
  });

const statusOf = (error: unknown) => (error instanceof ApiError ? error.statusCode : null);

/** SparkyFitness says this with a 404 for a workout with an exercise that it no longer has. */
const isExerciseGone = (error: unknown) =>
  error instanceof ApiError && error.statusCode === 404 && /exercise not found/i.test(error.body);

/** A single exercise of the server is deleted on another path than a workout. */
async function deleteThere(server: SyncServer, link: Link): Promise<void> {
  try {
    if (originalOf(link)?.entry) await server.deleteEntry(link.serverId!);
    else await server.deleteWorkout(link.serverId!);
  } catch (error) {
    if (statusOf(error) !== 404) throw error;
  }
}

/** The link is `deleting` until the server answers, so an Undo knows to send it again. */
async function remove(
  store: LocalStore,
  server: SyncServer,
  account: string,
  id: string,
  link: Link,
): Promise<void> {
  await setLink(store, account, id, { ...link, state: "deleting" });
  await deleteThere(server, link);
  await setLink(store, account, id, null);
}

/**
 * Clears the links of the exercises of this workout that the server no longer lists, so that
 * `pushExercises` finds or makes them again.
 */
async function forgetGone(
  store: LocalStore,
  server: SyncServer,
  account: string,
  w: WorkoutRecord,
): Promise<void> {
  const there = new Set((await server.exercises()).map((e) => e.id));
  const keys = new Set(sentOf(w).map((e) => e.key));
  const gone = (await store.links()).filter(
    (l) =>
      l.account === account &&
      l.kind === "own-exercise" &&
      l.link?.state === "linked" &&
      l.link.serverId !== null &&
      !there.has(l.link.serverId) &&
      // A second exercise of the server for one key has the server's id after a `+`.
      keys.has(l.id.split("+")[0]!),
  );
  await store.write(
    [],
    gone.map((l) => ({ ...l, link: null })),
  );
}

/** A 404 with a preset means that the preset is gone. */
async function create(
  server: SyncServer,
  body: CreatePresetSessionRequest,
): Promise<PresetSessionResponse> {
  try {
    return await server.createWorkout(body);
  } catch (error) {
    const isGone = statusOf(error) === 404 && !isExerciseGone(error);
    if (!isGone || body.workout_preset_id == null) throw error;
    return server.createWorkout({ ...body, workout_preset_id: null });
  }
}

/**
 * For a workout from elsewhere, `exercises` are what `withTheirs` gave. `clears`: also send an
 * empty feedback, which takes back what was there.
 */
async function sendFeedback(
  server: SyncServer,
  serverId: string,
  w: WorkoutRecord,
  answer: PresetSessionResponse,
  exercises: SentExercise[],
  clears: boolean,
  read: WorkoutSessionFeedbackResponse | null = null,
): Promise<void> {
  // The server can have more exercises than we do, so by our ids and not by its order.
  if (read || madeElsewhere(w)) {
    const ours = toFeedback(
      w,
      sentOf(w).map((e) => e.entryId),
    );
    const there = read ?? (await server.readFeedback(serverId));
    return server.feedback(serverId, theirFeedback(w, ours, there, exercises));
  }
  const feedback = toFeedback(
    w,
    answer.exercises.map((e) => e.id),
  );
  if (feedback || clears)
    await server.feedback(serverId, feedback ?? { session: null, exercises: [] });
}

/**
 * The link is saved as `sending` before the create and as `linked` only after the feedback. A run
 * that stops between them does it all again, and our id makes the create give the same workout.
 */
async function send(
  store: LocalStore,
  server: SyncServer,
  account: string,
  row: Row,
  w: WorkoutRecord,
  body: CreatePresetSessionRequest,
  ids: ExerciseIds,
  link: Link | null,
): Promise<boolean> {
  const { id, change } = row;
  // What an earlier try sent. The server's copy may have been changed on the web since.
  const earlier = link ? originalOf(link)?.base : undefined;
  const base = earlier ?? snapshotOf(w);
  const save = (
    state: "sending" | "linked" | "kept",
    serverId: string | null,
    revision: number | null,
    original: unknown,
  ) => setLink(store, account, id, { serverId, state, sentChange: change, revision, original });

  const before = earlier ? originalOf(link!)! : null;
  // Any of the tries may be the one that made the copy there
  const sending: Original = before
    ? { ...before, sent: [...(before.sent ?? []), snapshotOf(w)].slice(-5) }
    : { source: "manual", base };
  await save("sending", w.id, null, sending);
  let answer: PresetSessionResponse;
  try {
    answer = await create(server, body);
  } catch (error) {
    if (!(error instanceof ApiError) || error.statusCode !== 409) throw error;
    // The id is another person's.
    await save("kept", null, null, sending);
    return false;
  }
  // An earlier try can have left an older copy there. One from elsewhere can still be there when
  // its delete never arrived.
  const exercises = madeElsewhere(w)
    ? withTheirs(w, answer, body.exercises!, ids.keyOf)
    : body.exercises!;
  if (!serverSessionMatchesSent(answer, exercises, body) || !sameDetails(answer, exercises)) {
    if (earlier && canEditGroupedWorkout(answer.source)) {
      // As an edit, which puts what was changed there into the phone's first
      const retried: Link = {
        serverId: w.id,
        // Stays so until a run gets an answer
        state: "sending",
        sentChange: change - 1,
        revision: answer.revision ?? null,
        original: sending,
      };
      await sendEdit(store, server, account, row, w, retried, ids);
      return true;
    }
    try {
      answer = await server.updateWorkout(w.id, {
        name: w.name,
        entry_date: w.date,
        finished_at: w.finishedAt,
        exercises,
        revision: answer.revision,
      });
    } catch (error) {
      // One from elsewhere whose delete never arrived: the server takes no new sets for it.
      if (statusOf(error) !== 409 || canEditGroupedWorkout(answer.source)) throw error;
      await save("kept", w.id, answer.revision ?? null, { source: answer.source });
      return false;
    }
  }
  await sendFeedback(server, w.id, w, answer, exercises, false);
  await save("linked", w.id, answer.revision ?? null, {
    source: answer.source,
    base: snapshotOf(w),
  });
  return true;
}

/** Sends the phone's version of a workout that the server has. */
async function sendEdit(
  store: LocalStore,
  server: SyncServer,
  account: string,
  due: Row,
  phone: WorkoutRecord,
  linked: Link,
  allIds: ExerciseIds,
): Promise<void> {
  let [{ id, change }, w, link, ids] = [due, phone, linked, allIds];
  const serverId = link.serverId!;
  const save = (state: "linked" | "kept", revision: number | null, original = link.original) =>
    setLink(store, account, id, {
      ...link,
      state,
      sentChange: change,
      revision,
      original,
    });
  const keep = () => save("kept", link.revision);

  if (originalOf(link)?.entry) return keep();
  /** True when the workout of the phone can't be sent as it is. */
  const holds = async () => {
    const exercises = sentOf(w);
    // The server takes no workout without an exercise. It waits for a set.
    if (!exercises.length) return true;
    // Without this exercise in the body, the server would delete it.
    if (exercises.some((e) => e.key.startsWith("gone:"))) {
      await keep();
      return true;
    }
    return exercises.some((e) => ids.serverIdOf(e.key) === null);
  };
  if (await holds()) return;

  try {
    let there: PresetSessionResponse | null = null;
    let feedback: WorkoutSessionFeedbackResponse | null = null;
    if (originalOf(link)?.base) {
      there = await server.getWorkout(serverId);
      // One whose sets the server doesn't take
      if (!canEditGroupedWorkout(there.source)) return await keep();
      const done = await reconcile(store, server, account, due, w, link, there);
      if (!done) return;
      ({ w, link, change, feedback, ids } = done);
      if (await holds()) return;
    }

    const body = toSession(w, (key) => ids.serverIdOf(key)!, null);
    let sentExercises = body.exercises!;
    const pulled = originalOf(link)?.pulled;
    const update = (revision: number | null | undefined) =>
      server.updateWorkout(serverId, {
        name: w.name,
        entry_date: w.date,
        finished_at: w.finishedAt,
        exercises: sentExercises,
        ...(revision == null ? {} : { revision }),
      });
    /** Over the copy that is there now, keeping what it has only there. */
    const updateOver = (copy: PresetSessionResponse) => {
      if (there || madeElsewhere(w)) {
        const allCameIn = !!there && !pulled;
        sentExercises = withTheirs(w, copy, body.exercises!, ids.keyOf, allCameIn);
      }
      return update(copy.revision);
    };
    let answer: PresetSessionResponse;
    try {
      if (there) answer = await updateOver(there);
      else if (madeElsewhere(w)) answer = await updateOver(await server.getWorkout(serverId));
      else answer = await update(link.revision);
    } catch (error) {
      if (statusOf(error) !== 409) throw error;
      // Changed again since it was read: the next run reads it again.
      if (there) return;
      // One from elsewhere, whose sets the server doesn't take, or an old revision.
      if (!canEditGroupedWorkout(originalOf(link)?.source)) return await keep();
      answer = await updateOver(await server.getWorkout(serverId));
    }
    await sendFeedback(server, serverId, w, answer, sentExercises, true, feedback);
    const original = originalOf(link);
    await save(
      "linked",
      answer.revision ?? null,
      // A link from before there was a `base` gets one, when the workout is from this app
      original?.base || !madeElsewhere(w)
        ? { ...original, base: snapshotOf(w), sent: [] }
        : original,
    );
  } catch (error) {
    if (statusOf(error) !== 404 || isExerciseGone(error)) throw error;
    return keep();
  }
}

/**
 * Sends the workouts that the server doesn't have yet, then the edits, then the deletes, each the
 * oldest first. One that the server refuses waits for the next run. A 401, a 429 and no answer end
 * this run.
 */
export async function pushWorkouts(
  store: LocalStore,
  server: SyncServer,
  account: string,
): Promise<{ sent: number }> {
  const due: { row: Row; w: WorkoutRecord; link: Link | null }[] = [];
  const edits: { row: Row; w: WorkoutRecord; link: Link }[] = [];
  const deletes: { id: string; link: Link }[] = [];
  // One from a file of Hevy waits until the server's history is here, so that one that the server
  // already has isn't made there twice
  const pull = await store.get<{ complete?: boolean }>("setting", `pull:${account}`);
  for (const { id, deleted, link } of await store.waiting(account, "workout")) {
    if (deleted) {
      if (link && link.serverId !== null) deletes.push({ id, link });
      continue;
    }
    if (link?.state === "kept") continue;
    const row = await store.row("workout", id);
    if (!row || row.deleted) continue;
    const w = withPainPlaced(row.value as WorkoutRecord);
    if (!link && w.from === "hevy" && !pull?.complete) continue;
    if (link?.state === "linked") edits.push({ row, w, link });
    else due.push({ row, w, link });
  }
  const when = ({ w }: { w: WorkoutRecord }) => `${w.date} ${w.startedAt}`;
  due.sort((a, b) => when(a).localeCompare(when(b)));
  edits.sort((a, b) => when(a).localeCompare(when(b)));

  let ids = await exerciseIds(store, account);
  const presets = new Map(
    (await store.links())
      .filter((l) => l.account === account && l.kind === "routine" && l.link?.state === "linked")
      .map((l) => [l.id, l.link!.serverId]),
  );

  /** A refusal is for this workout only, and the run goes on with the next one. */
  const attempt = async (work: () => Promise<void>, w?: WorkoutRecord) => {
    try {
      await work();
    } catch (error) {
      const status = statusOf(error);
      // A 403 is of the key, which may only read
      if (status === null || status === 401 || status === 403 || status === 429) throw error;
      addLog(`[Lifting] The server answered ${status} for a workout`, "ERROR");
      if (w && isExerciseGone(error)) {
        await forgetGone(store, server, account, w);
        ids = await exerciseIds(store, account);
      }
    }
  };

  let sent = 0;
  for (const { row, w, link } of due) {
    const exercises = sentOf(w);
    if (!exercises.length) {
      // The server takes no workout without an exercise. One that may be there goes.
      // Not one from elsewhere that an Undo brought back: what it has there isn't on the phone.
      if (link?.serverId != null && !(link.state === "deleting" && madeElsewhere(w))) {
        await attempt(() => remove(store, server, account, row.id, link));
      }
      continue;
    }
    if (exercises.some((e) => ids.serverIdOf(e.key) === null)) continue;
    const presetId = w.routineId === null ? null : (presets.get(w.routineId) ?? null);
    const body = toSession(w, (key) => ids.serverIdOf(key)!, presetId);
    await attempt(async () => {
      // A single exercise can still be there, and the create wouldn't find it.
      if (link?.state === "deleting" && originalOf(link)?.entry) await deleteThere(server, link);
      if (await send(store, server, account, row, w, body, ids, link)) sent += 1;
    }, w);
  }
  for (const { row, w, link } of edits) {
    await attempt(() => sendEdit(store, server, account, row, w, link, ids), w);
  }
  for (const { id, link } of deletes) {
    // Not one that an Undo brought back since the list was read.
    if ((await store.row("workout", id))?.deleted) {
      await attempt(() => remove(store, server, account, id, link));
    }
  }
  return { sent };
}
