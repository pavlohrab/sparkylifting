/** What the sync does when the server refuses one workout. */
import { addLog } from "../log";
import type { LocalStore } from "../services/store/storeTypes";
import { ApiError } from "./http";
import type { SyncServer } from "./syncTypes";

export const statusOf = (error: unknown) => (error instanceof ApiError ? error.statusCode : null);

/** SparkyFitness says this with a 404 for a workout with an exercise that it no longer has. */
export const isExerciseGone = (error: unknown) =>
  error instanceof ApiError && error.statusCode === 404 && /exercise not found/i.test(error.body);

/**
 * A refusal is for one workout only, and the run goes on with the next one. No answer, a 401, a 429
 * and a 403, which is of a key that may only read, end the run.
 */
export function passRefusal(error: unknown): void {
  const status = statusOf(error);
  if (status === null || status === 401 || status === 403 || status === 429) throw error;
  addLog(`[Lifting] The server answered ${status} for a workout`, "ERROR");
}

/**
 * After a refusal for a gone exercise: clears the links of those of `keys` that the server no longer
 * lists, so that `pushExercises` finds or makes them again. False for another refusal.
 */
export async function forgetGone(
  store: LocalStore,
  server: SyncServer,
  account: string,
  keys: string[],
  error: unknown,
): Promise<boolean> {
  if (!keys.length || !isExerciseGone(error)) return false;
  const there = new Set((await server.exercises()).map((e) => e.id));
  const wanted = new Set(keys);
  const gone = (await store.links()).filter(
    (l) =>
      l.account === account &&
      l.kind === "own-exercise" &&
      l.link?.state === "linked" &&
      l.link.serverId !== null &&
      !there.has(l.link.serverId) &&
      // A second exercise of the server for one key has the server's id after a `+`.
      wanted.has(l.id.split("+")[0]!),
  );
  await store.write(
    [],
    gone.map((l) => ({ ...l, link: null })),
  );
  return true;
}
