/** What the server gets of a cardio record that isn't in it as it is. */
import { entryOf } from "../cardio/services/record";
import type { Record_ } from "../cardio/services/types";
import { CARDIO } from "../cardio/switch";
import { byId } from "../catalog/types";
import type { LocalStore } from "../services/store/storeTypes";

const MACHINES = {
  ellip: "elliptical",
  row: "rowing-machine",
  bike: "stationary-bike",
  climb: "stair-climber",
  run: "running",
} as const;

/** The exercise of the catalog. */
export function keyOf(e: Record_): string {
  // One of the timer whose exercise isn't in the catalog counts as jumping jacks
  if (e.kind === "timer") return e.ex && byId(e.ex) ? e.ex : "jumping-jack";
  if (e.machine !== "tread") return MACHINES[e.machine];
  if (e.steps.some((s) => s.run)) return "treadmill-running";
  return e.steps.some((s) => (s.inc ?? 0) > 0) ? "treadmill-incline-walk" : "treadmill-walking";
}

/** Null where no speed is known, as on the bike, the elliptical and the stairs. */
export function kmOf(e: Record_): number | null {
  if (e.kind === "timer" || !["tread", "run", "row"].includes(e.machine)) return null;
  const km =
    e.km ||
    e.steps.reduce(
      (sum, s) =>
        sum +
        (e.machine === "row"
          ? s.split
            ? (s.sec / s.split) * 0.5
            : 0
          : ((s.speed ?? 0) * s.sec) / 3600),
      0,
    );
  return km > 0 ? Math.round(km * 1000) / 1000 : null;
}

/** The keys that need an exercise on the server. None with cardio off. */
export async function cardioKeys(store: LocalStore): Promise<string[]> {
  if (!CARDIO) return [];
  const all = await store.list<Record_>("cardio");
  return all.filter((e) => !e.watch).map((e) => keyOf(entryOf(e)));
}
