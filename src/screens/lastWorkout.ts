/** The newest finished workouts of any sport, and what starts them again. */
import type { Record_ } from "../cardio/services/types";
import { byId } from "../catalog/types";
import { routineAgain } from "../core/again";
import { dayBefore } from "../core/body";
import { isPool, type Routine } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { LiftingServices } from "../services/types";
import { comesAgain } from "./cardioAgain";
import { dayText } from "./pastWords";

export type Last = { when: string } & (
  | { sport: "cardio"; record: Record_ }
  /** `routine` is the saved one, or one made of the workout. */
  | { sport: "lift" | "swim" | "polo"; workout: WorkoutRecord; routine: Routine }
);

const whenText = (date: string, today: string) =>
  date === today ? "Today" : date === dayBefore(today, 1) ? "Yesterday" : dayText(date);

const hasWork = (routine: Routine) =>
  (isPool(routine) ? routine.parts : routine.exercises).length > 0;

/** So many are looked at when the newest can't be started today. */
const MOST = 5;

/** The newest first, without those that nothing can start again. */
export async function lastWorkouts(services: LiftingServices, today: string): Promise<Last[]> {
  const { history, routines, exercises, cardio } = services;
  const [{ entries }, all] = await Promise.all([history.past(1, today), routines.list()]);
  const found: Last[] = [];
  for (const { date, sport, sessionId } of entries) {
    if (found.length === MOST) break;
    const when = whenText(date, today);
    if (sport === "cardio") {
      // Not from `list`, which leaves out those of a watch
      const record = await cardio.get(sessionId);
      if (record && comesAgain(record)) found.push({ when, sport, record });
      continue;
    }
    const workout = await history.workout(sessionId);
    if (!workout) continue;
    const saved = all.find(({ id }) => id === workout.routineId);
    const known = new Map(
      await Promise.all(
        workout.exercises.map(
          async ({ key }) => [key, byId(key) ?? (await exercises.find(key))] as const,
        ),
      ),
    );
    const routine =
      saved && hasWork(saved) ? saved : routineAgain(workout, (key) => known.get(key) ?? null);
    if (routine) found.push({ when, sport: workout.sport, workout, routine });
  }
  return found;
}
