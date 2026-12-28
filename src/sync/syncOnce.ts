/** One sync run. The phone sends everything first and then reads. */
import { addLog } from "../log";
import type { LocalStore } from "../services/store/storeTypes";
import { pushExercises } from "./exercises";
import { ApiError } from "./http";
import { pushPlan } from "./plan";
import { pullPlan } from "./pullPlan";
import { pullWorkouts } from "./pullWorkouts";
import { pushRoutines, removeRoutines } from "./routines";
import type { SyncServer } from "./syncTypes";
import { pushWorkouts } from "./workouts";

/** A bad key, a key that may only read, too many requests, and no answer. */
const stops = (error: unknown) =>
  !(error instanceof ApiError) || [401, 403, 429].includes(error.statusCode);

/**
 * `more`: the history isn't complete yet, run again. A part that the server refuses doesn't stop
 * the others, and its error is thrown at the end.
 */
export async function syncOnce(
  store: LocalStore,
  server: SyncServer,
  account: string,
  today: string,
): Promise<{ more: boolean }> {
  let failed: ApiError | undefined;
  /** False when it failed. */
  async function part(name: string, work: () => Promise<unknown>): Promise<boolean> {
    try {
      await work();
      return true;
    } catch (error) {
      if (stops(error)) throw error;
      const refusal = error as ApiError;
      addLog(`[Lifting] The server answered ${refusal.statusCode} for the ${name}`, "ERROR");
      failed ??= refusal;
      return false;
    }
  }

  // Each of the later parts leaves out what needs an exercise without an id
  await part("exercises", () => pushExercises(store, server, account));
  const routinesSent = await part("routines", () => pushRoutines(store, server, account));
  const planSent = await part("plan", () => pushPlan(store, server, account, today));
  await part("workouts", () => pushWorkouts(store, server, account));
  if (routinesSent && planSent) {
    // A plan that still waits is the old one on the server, with the presets that we would remove
    const isOld = (await store.waiting(account, "plan")).some((w) => w.link !== null);
    if (!isOld) await part("removed routines", () => removeRoutines(store, server, account));
    await part("plan of the server", () => pullPlan(store, server, account, today));
  }
  let more = false;
  await part("history", async () => {
    ({ more } = await pullWorkouts(store, server, account, today));
  });
  if (failed) throw failed;
  return { more };
}
