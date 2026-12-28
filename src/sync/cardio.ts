/**
 * Finished cardio workouts, to SparkyFitness and back. One goes as a workout with one exercise,
 * because only a workout has feedback for a pain and takes edits. The whole record goes with it, so
 * that another phone gets it back as cardio. A single entry could carry steps, which we don't know.
 */
import { endOf, entryOf, kcal } from "../cardio/services/record";
import type { Record_, You } from "../cardio/services/types";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { Link, LocalStore } from "../services/store/storeTypes";
import { keyOf, kmOf } from "./cardioValues";
import { exerciseIds } from "./exercises";
import { forgetGone, isExerciseGone, passRefusal, statusOf } from "./refusals";
import { asSent, theirFeedback } from "./keepTheirs";
import type { SentExercise } from "./keepTheirs";
import type {
  CreatePresetSessionRequest,
  ExerciseSessionResponse,
  PresetSessionResponse,
} from "./serverTypes";
import type { SyncServer } from "./syncTypes";

const DETAIL = { provider_name: "SparkyLifting", detail_type: "cardio" };
const DIFFICULTY = { easy: "too_easy", ok: "just_right", hard: "too_hard" } as const;
const two = (n: number) => String(n).padStart(2, "0");

/** Without one, or with a key that may not read it, the calories are for 70 kg, as the server's. */
const weightOn = (server: SyncServer, day: string) =>
  server.weight(day).then(
    (kg) => kg ?? undefined,
    (error: unknown) => {
      const status = statusOf(error);
      if (status !== 403 && status !== 404) throw error;
      return undefined;
    },
  );

function toSession(e: Record_, exerciseId: string, kg: number | undefined) {
  // The marks are of this phone's body
  const { marked: _, ...record } = e;
  const start = new Date(e.startedAt);
  const seconds = Math.round(e.done);
  const finishedAt = endOf(e);
  return {
    id: e.uid,
    entry_date: e.date,
    name: e.name,
    finished_at: finishedAt,
    source: "manual",
    workout_preset_id: null,
    exercises: [
      {
        // Its own table on the server, so the id of the workout is free here
        id: e.uid,
        exercise_id: exerciseId,
        sort_order: 0,
        duration_minutes: seconds / 60,
        // Without a number the server takes 7 MET
        calories_burned: Math.round(kcal(e, kg)),
        entry_time: `${two(start.getHours())}:${two(start.getMinutes())}`,
        sets: [
          {
            set_number: 1,
            duration: seconds,
            distance: kmOf(e),
            started_at: e.startedAt,
            completed_at: finishedAt,
          },
        ],
      },
    ],
    activity_details: [{ ...DETAIL, detail_data: record }],
  } satisfies CreatePresetSessionRequest;
}

const feedbackOf = (e: Record_) => ({
  session:
    e.feel || e.hurt ? { difficulty: e.feel ? DIFFICULTY[e.feel] : null, pain: !!e.hurt } : null,
  exercises: e.hurt ? [{ exercise_entry_id: e.uid, difficulty: null, pain: true }] : [],
});

type Sent = ReturnType<typeof toSession>["exercises"][number];
type There = PresetSessionResponse["exercises"][number] & Pick<SentExercise, "notes">;

/** What was added to it on the web goes back, because an edit replaces all of it. */
function withWeb(there: PresetSessionResponse, mine: Sent): SentExercise[] {
  const setsOf = (e: There) =>
    e.sets.map((s) => ({
      ...asSent(s),
      completed_at: s.completed_at ? new Date(s.completed_at).toISOString() : null,
    }));
  const exercises = (there.exercises as There[]).map((e): SentExercise => {
    if (e.id === mine.id) {
      const [set, ...more] = setsOf(e);
      return { ...mine, notes: e.notes ?? null, sets: [{ ...set, ...mine.sets[0]! }, ...more] };
    }
    const { id, exercise_id, superset_group, duration_minutes, calories_burned, notes } = e;
    return {
      ...{ id, exercise_id, superset_group, duration_minutes, notes: notes ?? null },
      ...(typeof calories_burned === "number" ? { calories_burned } : {}),
      sets: setsOf(e),
    };
  });
  if (!exercises.some((e) => e.id === mine.id)) exercises.push(mine);
  return exercises.map((e, i) => ({ ...e, sort_order: i }));
}

/** Whether the server's copy, from an earlier try, isn't what the phone has now. */
function isStale(there: PresetSessionResponse, e: Record_): boolean {
  const sent = cardioOf(there);
  return !!sent && (sent.done !== e.done || sent.feel !== e.feel || kmOf(sent) !== kmOf(e));
}

/**
 * As for a lift: the link is `sending` before the create and `linked` only after the feedback, and
 * our id makes a second create give the same workout.
 */
async function send(
  store: LocalStore,
  server: SyncServer,
  account: string,
  { id, change }: { id: string; change: number },
  e: Record_,
  body: ReturnType<typeof toSession>,
  link: Link | null,
): Promise<void> {
  const save = (state: Link["state"], serverId: string | null, revision: number | null = null) =>
    store.write(
      [],
      [
        {
          account,
          kind: "cardio",
          id,
          link: { serverId, state, sentChange: change, revision, original: null },
        },
      ],
    );
  /** Over the copy that is there, as for a lift. Its name and day are not edited on the phone. */
  const update = (there: PresetSessionResponse) => {
    const { finished_at, exercises, activity_details } = body;
    return server.updateWorkout(e.uid, {
      name: there.name,
      entry_date: there.entry_date?.slice(0, 10) ?? body.entry_date,
      finished_at,
      exercises: withWeb(there, exercises[0]!),
      activity_details,
    });
  };
  const isThere = link?.state === "linked";
  let answer;
  /** An earlier try can have left something there, which may have to go. */
  let isEarlier = link !== null;
  try {
    if (isThere) answer = await update(await server.getWorkout(e.uid));
    else {
      await save("sending", e.uid);
      answer = await server.createWorkout(body);
      // An earlier try can have left an older one there, also one whose link a copy took away
      isEarlier ||= isStale(answer, e);
      if (isEarlier) answer = await update(answer);
    }
    const feedback = feedbackOf(e);
    if (isEarlier) {
      const pain = e.hurt ? { after: 0, bar: [] } : null;
      const phone = { exercises: [{ entryId: e.uid, pain }] } as unknown as WorkoutRecord;
      const there = await server.readFeedback(e.uid);
      await server.feedback(e.uid, theirFeedback(phone, feedback, there, answer.exercises));
    } else if (feedback.session) await server.feedback(e.uid, feedback);
  } catch (error) {
    // Deleted on the web, or the id is another person's
    const status = statusOf(error);
    const isDeleted = isThere && status === 404 && !isExerciseGone(error);
    if (!isDeleted && status !== 409) throw error;
    await save("kept", null);
    return;
  }
  await save("linked", e.uid, answer.revision ?? null);
}

export async function pushCardio(
  store: LocalStore,
  server: SyncServer,
  account: string,
): Promise<void> {
  const due: { id: string; change: number; e: Record_; link: Link | null }[] = [];
  const deletes: string[] = [];
  for (const { id, change, deleted, link } of await store.waiting(account, "cardio")) {
    if (deleted) {
      if (link?.serverId) deletes.push(id);
      continue;
    }
    if (link?.state === "kept") continue;
    const value = await store.get<Record_>("cardio", id);
    // One of a watch is never sent, also to another account, where it has no link
    if (value?.watch) {
      const kept = { serverId: null, state: "kept" as const, sentChange: change };
      const pulled = { ...kept, revision: null, original: { pulled: true } };
      await store.write([], [{ account, kind: "cardio", id, link: pulled }]);
      continue;
    }
    if (value) due.push({ id, change, e: entryOf(value), link });
  }
  due.sort((a, b) => a.e.startedAt.localeCompare(b.e.startedAt));

  for (const one of due) {
    const ids = await exerciseIds(store, account);
    const exerciseId = ids.serverIdOf(keyOf(one.e));
    if (exerciseId === null) continue;
    try {
      const body = toSession(one.e, exerciseId, await weightOn(server, one.e.date));
      await send(store, server, account, one, one.e, body, one.link);
    } catch (error) {
      passRefusal(error);
      await forgetGone(store, server, account, [keyOf(one.e)], error);
    }
  }
  for (const id of deletes) {
    // Not one that an Undo brought back since the list was read
    const row = await store.row("cardio", id);
    const link = await store.link(account, "cardio", id);
    if (!row?.deleted || !link) continue;
    try {
      // The link is `deleting` until the server answers, so an Undo knows to send it again
      await store.write(
        [],
        [{ account, kind: "cardio", id, link: { ...link, state: "deleting" } }],
      );
      await server.deleteWorkout(link.serverId!).catch((error: unknown) => {
        if (statusOf(error) !== 404) throw error;
      });
      await store.write([], [{ account, kind: "cardio", id, link: null }]);
    } catch (error) {
      passRefusal(error);
    }
  }
}

/** A workout from elsewhere ends the length tapped for its machine, as one that is saved here. */
export async function forgetTap(store: LocalStore, e: Record_): Promise<void> {
  if (e.kind === "timer") return;
  const row = await store.row("cardio-you", "you");
  const you = await store.get<You>("cardio-you", "you");
  if (!row || you?.len?.[e.machine] === undefined) return;
  const { [e.machine]: _, ...len } = you.len;
  // A tap in between wins the write, and it is the newer one
  await store.write([
    { kind: "cardio-you", id: "you", value: { ...you, len }, ifChange: row.change },
  ]);
}

type Detailed = { activity_details?: { provider_name?: string; detail_type?: string }[] };

/** Whether this workout of the server is one of our cardio workouts. */
export const isOurCardio = (s: ExerciseSessionResponse): boolean =>
  !!(s as Detailed).activity_details?.some(
    (d) => d.provider_name === DETAIL.provider_name && d.detail_type === DETAIL.detail_type,
  );

/** The record that another phone sent with it. Null when it can't be read. */
export function cardioOf(s: ExerciseSessionResponse): Record_ | null {
  const found = (s as { activity_details?: Record<string, unknown>[] }).activity_details?.find(
    (d) => d.detail_type === DETAIL.detail_type && d.provider_name === DETAIL.provider_name,
  );
  const record = found?.detail_data as Partial<Record_> | null | undefined;
  if (typeof record?.date !== "string" || typeof record.startedAt !== "string") return null;
  return entryOf({ ...record, uid: s.id } as Record_);
}
