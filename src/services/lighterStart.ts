/**
 * The one workout with fewer sets after a step back: which routine still waits for it, and the day
 * that it starts with. The sets are cut after the targets are worked out, so these stay.
 */
import { momentOf, dayBefore } from "../core/body";
import { keyOf } from "../core/dayPlan";
import { oneSetLess } from "../core/shorten";
import { addLog } from "../log";
import type { LocalStore } from "./store/storeTypes";
import { isWorkout } from "./workoutRow";
import type { DayView } from "./workoutTypes";

/**
 * The routine of the lighter workout, or `null`. A finished workout of it uses it up when it started
 * after the tap, because only such a one started with fewer sets.
 */
export async function lighterRoutine(store: LocalStore): Promise<string | null> {
  const row = await store.get<{ lighter?: { routineId: string; at: string } | null }>(
    "setting",
    "review",
  );
  if (!row?.lighter) return null;
  const { routineId, at } = row.lighter;
  // A workout over midnight has the day of its start
  const since = dayBefore(momentOf(new Date(at)).day, 1);
  const isOver = (await store.workoutsSince(since))
    .filter(isWorkout)
    .some((done) => done.routineId === routineId && Date.parse(done.startedAt) > Date.parse(at));
  return isOver ? null : routineId;
}

/** `day` with one set less where `oneSetLess` takes one, when its routine waits for that. */
export async function lighterDay(store: LocalStore, day: DayView): Promise<DayView> {
  const { routine } = day;
  if (routine.sport !== "lift") return day;
  try {
    if ((await lighterRoutine(store)) !== routine.id) return day;
  } catch (error) {
    // The workout has to start all the same
    addLog(`[Lifting] Could not read the weekly review: ${error}`, "ERROR");
    return day;
  }
  const sets = new Map(oneSetLess(routine.exercises).map((e) => [keyOf(e), e.sets]));
  const cut = <T>(list: T[], key: string) => list.slice(0, sets.get(key));
  return {
    ...day,
    items: day.items.map((item) => ({ ...item, sets: item.sets && cut(item.sets, item.key) })),
    targets: Object.fromEntries(
      Object.entries(day.targets).map(([key, t]) => [key, { ...t, sets: cut(t.sets, key) }]),
    ),
  };
}
