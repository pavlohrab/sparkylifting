/** The newest finished workout of any sport, and what starts it again. */
import type { Record_ } from "../cardio/services/types";
import { byId } from "../catalog/types";
import { routineAgain } from "../core/again";
import { dayBefore } from "../core/body";
import { isPool, type Routine } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { LiftingServices } from "../services/types";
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

export async function lastWorkout(
  { history, routines, exercises, cardio }: LiftingServices,
  today: string,
): Promise<Last | null> {
  const newest = (await history.past(1, today)).entries[0];
  if (!newest) return null;
  const when = whenText(newest.date, today);
  if (newest.sport === "cardio") {
    const record = (await cardio.list()).find(({ uid }) => uid === newest.sessionId);
    return record ? { when, sport: "cardio", record } : null;
  }
  const workout = await history.workout(newest.sessionId);
  if (!workout) return null;
  const saved = (await routines.list()).find(({ id }) => id === workout.routineId);
  if (saved && hasWork(saved)) return { when, sport: workout.sport, workout, routine: saved };
  const found = await Promise.all(
    workout.exercises.map(async ({ key }) => [key, byId(key) ?? (await exercises.find(key))]),
  );
  const known = new Map(found as [string, ReturnType<typeof byId> | null][]);
  const routine = routineAgain(workout, (key) => known.get(key) ?? null);
  return routine ? { when, sport: workout.sport, workout, routine } : null;
}
