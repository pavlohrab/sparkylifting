import { dayBefore } from "../core/body";
import { changedWorkout, entriesOf, firstDayShown, strengthOf } from "../core/pastWorkouts";
import { lastSetsOf } from "../core/planGuide";
import type { ExerciseMuscles } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { ExerciseServices } from "./exercisesTypes";
import type { HistoryServices } from "./historyTypes";
import { written } from "./livePlan";
import type { Change, LocalStore } from "./store/storeTypes";
import { repeatFollows } from "./takeBackHolds";
import { isWorkout } from "./workoutRow";

export function liveHistory(store: LocalStore, exercises: ExerciseServices): HistoryServices {
  const workoutsSince = async (day: string): Promise<WorkoutRecord[]> =>
    (await store.workoutsSince(day)).filter((value): value is WorkoutRecord => {
      if (isWorkout(value)) return true;
      const { id } = (value ?? {}) as { id?: unknown };
      addLog(`[Lifting] Could not read workout ${id}`, "ERROR");
      return false;
    });

  const all = () => workoutsSince("");

  async function change(id: string, sets: Parameters<HistoryServices["change"]>[1]) {
    const row = await store.row("workout", id);
    if (!row || !isWorkout(row.value)) throw new Error("The workout is no longer there");
    const before = row.value;
    const value = changedWorkout(before, sets);
    const repeats = await repeatFollows(store, before, value);
    const saved = await written(store, [
      // First, because `written` looks at the first one after a write that threw
      { kind: "workout", id, value, ifChange: row.change },
      ...repeats.map(({ before: _, ...write }) => write),
    ]);
    if (!saved) throw new Error("The workout has changed");
    return {
      undo: async () => {
        const back: Change[] = [{ kind: "workout", id, value: before, ifChange: row.change + 1 }];
        // Not what a finish has written since
        for (const { kind, id: key, before: old, ifChange } of repeats) {
          const now = await store.row(kind, key);
          if (now?.change === ifChange + 1) {
            back.push({ kind, id: key, value: old, ifChange: now.change });
          }
        }
        if (await written(store, back)) return;
        // Undone before
        const now = await store.get<unknown>("workout", id);
        if (JSON.stringify(now) !== JSON.stringify(before)) {
          throw new Error("The workout has changed");
        }
      },
    };
  }

  async function musclesOf(key: string): Promise<ExerciseMuscles | null> {
    const muscles = await exercises.muscles(key);
    // An own exercise can be broken too
    return Array.isArray(muscles?.main) && Array.isArray(muscles.helping) ? muscles : null;
  }

  return {
    change,
    workouts: async (page) => entriesOf(await all()).slice(page * 20, (page + 1) * 20),
    onDay: async (date) =>
      entriesOf((await workoutsSince(date)).filter((workout) => workout.date === date)),
    days: async (today) => {
      const found = await workoutsSince(firstDayShown(today));
      return [...new Set(found.map(({ date }) => date).filter((date) => date <= today))].sort();
    },
    strength: async (today) => strengthOf(await workoutsSince(firstDayShown(today)), today),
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
