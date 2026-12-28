/**
 * Finished cardio workouts, to SparkyFitness and back. One goes as a workout with one exercise,
 * because only a workout has feedback for a pain and takes edits. The whole record goes with it, so
 * that another phone gets it back as cardio. A single entry could carry steps, which we don't know.
 */
import { endOf, entryOf, kcal } from "../cardio/services/record";
import type { Record_ } from "../cardio/services/types";
import type { Link, LocalStore } from "../services/store/storeTypes";
import { keyOf, kmOf } from "./cardioValues";
import { exerciseIds } from "./exercises";
import { forgetGone, isExerciseGone, passRefusal, statusOf } from "./refusals";
import type { CreatePresetSessionRequest, ExerciseSessionResponse } from "./serverTypes";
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
  const update = () => {
    const { name, entry_date, finished_at, exercises, activity_details } = body;
    return server.updateWorkout(e.uid, {
      name,
      entry_date,
      finished_at,
      exercises,
      activity_details,
    });
  };
  const isThere = link?.state === "linked";
  let answer;
  try {
    if (isThere) answer = await update();
    else {
      await save("sending", e.uid);
      answer = await server.createWorkout(body);
      // An earlier try can have left an older one there
      if (link) answer = await update();
    }
    const feedback = feedbackOf(e);
    if (isThere || feedback.session) await server.feedback(e.uid, feedback);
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
