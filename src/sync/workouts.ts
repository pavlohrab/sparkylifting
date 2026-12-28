/** Sends the finished workouts of this phone to SparkyFitness. */
import type { DoneExercise, DoneSet, Feel, WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { LocalStore, Row } from "../services/store/storeTypes";
import { exerciseIds } from "./exercises";
import { ApiError } from "./http";
import type {
  CreatePresetSessionRequest,
  PresetSessionResponse,
  UpdateWorkoutSessionFeedbackRequest,
} from "./serverTypes";
import type { SyncServer } from "./syncTypes";

type SentExercise = NonNullable<CreatePresetSessionRequest["exercises"]>[number];

/** One without a set is in the record only because it hurt, and isn't sent. */
const sentOf = (w: WorkoutRecord) => w.exercises.filter((e) => e.sets.length > 0);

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
      duration_minutes: minutesBetween(
        before ? lastDone(before) : Date.parse(w.startedAt),
        lastDone(e),
      ),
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
const sameNumber = (
  a: number | string | null | undefined,
  b: number | string | null | undefined,
): boolean => {
  const left = a == null || a === "" ? null : Number(a);
  const right = b == null || b === "" ? null : Number(b);
  if (left === null || right === null) return left === right;
  // Weights are stored to two decimals; ignore what rounding changes.
  return Math.abs(left - right) < 0.005;
};

const sameInstant = (a: string | null | undefined, b: string | null | undefined): boolean => {
  if (a == null || b == null) return (a ?? null) === (b ?? null);
  return new Date(a).getTime() === new Date(b).getTime();
};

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

/** A 404 with a preset means that the preset is gone. */
async function create(
  server: SyncServer,
  body: CreatePresetSessionRequest,
): Promise<PresetSessionResponse> {
  try {
    return await server.createWorkout(body);
  } catch (error) {
    const isGone = error instanceof ApiError && error.statusCode === 404;
    if (!isGone || body.workout_preset_id == null) throw error;
    return server.createWorkout({ ...body, workout_preset_id: null });
  }
}

/**
 * The link is saved as `sending` before the create and as `linked` only after the feedback. A run
 * that stops between them does it all again, and our id makes the create give the same workout.
 */
async function send(
  store: LocalStore,
  server: SyncServer,
  account: string,
  { id, change }: Row,
  w: WorkoutRecord,
  body: CreatePresetSessionRequest,
): Promise<boolean> {
  const save = (
    state: "sending" | "linked" | "kept",
    serverId: string | null,
    revision: number | null,
    original: unknown,
  ) =>
    store.write(
      [],
      [
        {
          account,
          kind: "workout",
          id,
          link: { serverId, state, sentChange: change, revision, original },
        },
      ],
    );

  await save("sending", w.id, null, body);
  let answer: PresetSessionResponse;
  try {
    answer = await create(server, body);
  } catch (error) {
    if (!(error instanceof ApiError) || error.statusCode !== 409) throw error;
    // The id is another person's.
    await save("kept", null, null, body);
    return false;
  }
  // An earlier try can have left an older copy there.
  if (
    !serverSessionMatchesSent(answer, body.exercises!, body) ||
    !sameDetails(answer, body.exercises!)
  ) {
    answer = await server.updateWorkout(w.id, {
      name: w.name,
      entry_date: w.date,
      finished_at: w.finishedAt,
      exercises: body.exercises,
      revision: answer.revision,
    });
  }
  const feedback = toFeedback(
    w,
    answer.exercises.map((e) => e.id),
  );
  if (feedback) await server.feedback(w.id, feedback);
  await save("linked", w.id, answer.revision ?? null, { source: answer.source });
  return true;
}

/**
 * Sends the workouts that the server doesn't have yet, the oldest first. One that the server refuses
 * waits for the next run. A 401, a 429 and no answer end this run.
 */
export async function pushWorkouts(
  store: LocalStore,
  server: SyncServer,
  account: string,
): Promise<{ sent: number }> {
  const waiting = await store.waiting(account, "workout");
  const due: { row: Row; w: WorkoutRecord }[] = [];
  for (const { id, deleted, link } of waiting) {
    if (deleted || link?.state === "linked" || link?.state === "kept") continue;
    const row = await store.row("workout", id);
    if (row && !row.deleted) due.push({ row, w: row.value as WorkoutRecord });
  }
  const when = ({ w }: (typeof due)[number]) => `${w.date} ${w.startedAt}`;
  due.sort((a, b) => when(a).localeCompare(when(b)));

  const ids = await exerciseIds(store, account);
  const presets = new Map(
    (await store.links())
      .filter((l) => l.account === account && l.kind === "routine" && l.link?.state === "linked")
      .map((l) => [l.id, l.link!.serverId]),
  );

  let sent = 0;
  for (const { row, w } of due) {
    const exercises = sentOf(w);
    // The pool comes later, and the server takes no workout without an exercise.
    if (w.sport !== "lift" || !exercises.length) continue;
    if (exercises.some((e) => ids.serverIdOf(e.key) === null)) continue;
    const presetId = w.routineId === null ? null : (presets.get(w.routineId) ?? null);
    const body = toSession(w, (key) => ids.serverIdOf(key)!, presetId);
    try {
      if (await send(store, server, account, row, w, body)) sent += 1;
    } catch (error) {
      const status = error instanceof ApiError ? error.statusCode : null;
      if (status === null || status === 401 || status === 429) throw error;
      addLog(`[Lifting] The server answered ${status} for a workout`, "ERROR");
    }
  }
  return { sent };
}
