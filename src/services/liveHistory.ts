import { dayBefore } from "../core/body";
import { changedWorkout, entriesOf, strengthOf } from "../core/pastWorkouts";
import { newBests, pastOf } from "../core/lookingBack";
import { changedSwim, swimParts } from "../core/pastSwims";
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

  /** Writes what `make` gives for the workout. Only a lift has something to repeat. */
  async function correct(id: string, make: (before: WorkoutRecord) => WorkoutRecord) {
    const row = await store.row("workout", id);
    if (!row || !isWorkout(row.value)) throw new Error("The workout is no longer there");
    const before = row.value;
    const value = make(before);
    const repeats = before.sport === "lift" ? await repeatFollows(store, before, value) : [];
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

  /** Of the workouts from the day `from` to `today`. */
  async function setsOf(found: WorkoutRecord[], from: string, today: string) {
    const done = found
      .filter(({ date }) => date >= from && date <= today)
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
  }

  return {
    change: (id, sets) => correct(id, (before) => changedWorkout(before, sets)),
    changeSwim: (id, parts) => {
      // As they are now, because the caller may go on changing them
      const said = structuredClone(parts);
      return correct(id, (before) => changedSwim(before, said));
    },
    pool: async (from) =>
      (await workoutsSince(from))
        .filter(({ sport }) => sport !== "lift")
        .map(({ id, date, feel, exercises: done }) => ({
          ...{ sessionId: id, date, parts: swimParts(done), hard: feel === "hard" },
        })),
    past: async (pages, today, swims) => pastOf(await all(), pages, today, swims),
    onDay: async (date) =>
      entriesOf((await workoutsSince(date)).filter((workout) => workout.date === date)),
    strength: async (today) => {
      // One read for both
      const found = await all();
      return { lines: strengthOf(found, today), bests: newBests(found, today) };
    },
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
      const from = dayBefore(today, days - 1);
      return setsOf(await workoutsSince(from), from, today);
    },
    week: async (days, today) => {
      const found = (await all()).filter(({ date }) => date <= today);
      const from = dayBefore(today, days - 1);
      const swims = found.filter(({ sport }) => sport !== "lift");
      return {
        sets: await setsOf(found, from, today),
        swims: swims
          .filter(({ date }) => date >= from)
          .flatMap(({ exercises: done }) => swimParts(done)),
        swam: swims.length > 0,
        first: !found.some(({ exercises: done }) => done.length > 0),
      };
    },
  };
}
