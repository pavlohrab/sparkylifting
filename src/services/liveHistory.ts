import { dayBefore } from "../core/body";
import { lastSetsOf } from "../core/planGuide";
import type { ExerciseMuscles } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { ExerciseServices } from "./exercisesTypes";
import type { HistoryServices } from "./historyTypes";
import type { LocalStore } from "./store/storeTypes";
import { isWorkout } from "./workoutRow";

export function liveHistory(store: LocalStore, exercises: ExerciseServices): HistoryServices {
  const workoutsSince = async (day: string): Promise<WorkoutRecord[]> =>
    (await store.workoutsSince(day)).filter((value): value is WorkoutRecord => {
      if (isWorkout(value)) return true;
      const { id } = (value ?? {}) as { id?: unknown };
      addLog(`[Lifting] Could not read workout ${id}`, "ERROR");
      return false;
    });

  async function musclesOf(key: string): Promise<ExerciseMuscles | null> {
    const muscles = await exercises.muscles(key);
    // An own exercise can be broken too
    return Array.isArray(muscles?.main) && Array.isArray(muscles.helping) ? muscles : null;
  }

  return {
    workout: async (id) => {
      const value = await store.get<unknown>("workout", id);
      if (value === null || isWorkout(value)) return value;
      addLog(`[Lifting] Could not read workout ${id}`, "ERROR");
      return null;
    },
    lastSets: async (today) =>
      lastSetsOf((await workoutsSince(dayBefore(today, 59))).filter(({ date }) => date <= today)),
    bestOfFive: async (today) => {
      const best: Record<string, number> = {};
      const workouts = await workoutsSince(dayBefore(today, 41));
      for (const { date, exercises: all } of workouts) {
        if (date > today) continue;
        for (const { key, sets } of all) {
          for (const { kg, reps, warmup } of sets) {
            if (!warmup && (reps ?? 0) >= 5 && kg > (best[key] ?? 0)) best[key] = kg;
          }
        }
      }
      return best;
    },
    recentSets: async (days, today) => {
      const workouts = await workoutsSince(dayBefore(today, days - 1));
      const done = workouts
        .filter(({ date }) => date <= today)
        .flatMap(({ date, exercises: all }) => all.map((exercise) => ({ date, ...exercise })));
      const keys = [...new Set(done.map(({ key }) => key))];
      const known = new Map(
        await Promise.all(keys.map(async (key) => [key, await musclesOf(key)] as const)),
      );
      return done.map(({ key, date, sets }) => ({
        key,
        muscles: known.get(key) ?? null,
        date,
        sets: sets.filter((set) => !set.warmup).length,
      }));
    },
  };
}
