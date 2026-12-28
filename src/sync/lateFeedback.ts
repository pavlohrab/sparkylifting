/**
 * A workout can reach the server before its feel and pain do. One that came in without them is
 * asked for again for a few days, and only what the answer says is added to it.
 */
import { daysBetween } from "../core/body";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { LocalStore } from "../services/store/storeTypes";
import { repeatFollows } from "../services/takeBackHolds";
import { exerciseIds } from "./exercises";
import { fromSession } from "./fromSession";
import { ApiError, NoAnswerError } from "./http";
import { withFeedback } from "./mergeWorkout";
import { originalOf } from "./reconcile";
import type { PresetSessionResponse, WorkoutSessionFeedbackResponse } from "./serverTypes";
import type { SyncServer } from "./syncTypes";

/**
 * `date` is the day of the workout and `since` the one on which it came in. `empty`: it had nothing
 * to show without its pain, so the phone has no workout yet.
 */
export type Open = { id: string; date: string; since: string; empty?: true };

/** How old a workout can be, and for how long after it came in it is asked for. */
const LATE_DAYS = 28;
const ASK_DAYS = 3;
const MOST_IN_A_PASS = 10;

export const hasNoFeedback = (f: WorkoutSessionFeedbackResponse): boolean =>
  !f.session && !f.exercises.length;

/** The list with this workout in it, when it is one to ask for again. The newest come first. */
export function withOpen(
  open: Open[],
  s: PresetSessionResponse,
  today: string,
  empty?: true,
): Open[] {
  const date = s.entry_date?.slice(0, 10);
  if (!date || daysBetween(date, today) > LATE_DAYS) return open;
  if (open.some((o) => o.id === s.id)) return open;
  const one: Open = { id: s.id, date, since: today, ...(empty && { empty }) };
  return [...open, one].sort((a, b) => b.date.localeCompare(a.date));
}

/** Adds what the server says to the workout of the phone. It is no change to send. */
async function add(
  store: LocalStore,
  server: SyncServer,
  account: string,
  id: string,
  feedback: WorkoutSessionFeedbackResponse,
): Promise<"done" | "later"> {
  const link = await store.findLink(account, "workout", id);
  const row = link && (await store.row("workout", link.id));
  if (!link?.link || !row || row.deleted) return "done";
  const there = await server.getWorkout(id);
  const ids = await exerciseIds(store, account);
  const theirs = fromSession(there, feedback, ids.keyOf, () => null);
  if (theirs === "later") return "later";
  if (!theirs) return "done";

  const before = row.value as WorkoutRecord;
  const original = originalOf(link.link);
  const after = withFeedback(before, theirs, original?.base);
  const repeats = await repeatFollows(store, before, after);
  const isWaiting = link.link.sentChange < row.change;
  const isSaved = await store.write(
    [
      { kind: "workout", id: row.id, value: after, ifChange: row.change },
      ...repeats.map(({ before: _, ...write }) => write),
    ],
    [
      {
        account,
        kind: "workout",
        id: row.id,
        link: {
          ...link.link,
          sentChange: isWaiting ? link.link.sentChange : row.change + 1,
          // What both have now, so that no later sync takes it for a change of one side
          original: original && {
            ...original,
            ...(original.base && {
              base: withFeedback(original.base, theirs),
            }),
            ...(original.sent && {
              sent: original.sent.map((one) => withFeedback(one, theirs)),
            }),
          },
        },
      },
    ],
  );
  // Changed meanwhile on the phone: the next pass adds it
  return isSaved ? "done" : "later";
}

/**
 * Asks for the newest ones of the list, and gives what stays on it. `came` is false for one that
 * brought no workout in, and `bring` saves one that had nothing to show.
 */
export async function askLate(
  store: LocalStore,
  server: SyncServer,
  account: string,
  today: string,
  open: Open[],
  bring: (workout: PresetSessionResponse) => Promise<boolean>,
): Promise<Open[]> {
  const stays: Open[] = [];
  let asked = 0;
  for (const one of open) {
    if (Math.abs(daysBetween(one.since, today)) > ASK_DAYS) continue;
    const row = await store.row("workout", one.id);
    // A workout of the server has its id here too
    if (row ? row.deleted : !one.empty) continue;
    if (asked === MOST_IN_A_PASS) {
      stays.push(one);
      continue;
    }
    asked += 1;
    try {
      const feedback = await server.readFeedback(one.id);
      let isDone = false;
      if (!hasNoFeedback(feedback)) {
        isDone = row
          ? (await add(store, server, account, one.id, feedback)) === "done"
          : await bring(await server.getWorkout(one.id));
      }
      if (!isDone) stays.push(one);
    } catch (error) {
      if (error instanceof NoAnswerError) throw error;
      if (error instanceof ApiError) {
        // Deleted on the server
        if (error.statusCode === 404) continue;
        if (error.statusCode === 401 || error.statusCode === 429) throw error;
      }
      addLog(`[Lifting] Workout ${one.id} is asked for again later`, "WARNING");
      stays.push(one);
    }
  }
  return stays;
}
