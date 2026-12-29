import { byId, type Muscle } from "../catalog/types";
import { muscles as cardioMinutes } from "../cardio/core/rules/muscles";
import { entryOf } from "../cardio/services/record";
import type { Record_ } from "../cardio/services/types";
import { withoutDoubles } from "../cardio/services/watch";
import { CARDIO } from "../cardio/switch";
import { dayBefore } from "../core/body";
import { changedWorkout, entriesOf } from "../core/pastWorkouts";
import { newBests, pastOf } from "../core/lookingBack";
import { muscleRows } from "../core/muscleStrength";
import { changedSwim, swimParts } from "../core/pastSwims";
import { lastSetsOf } from "../core/planGuide";
import type { ExerciseMuscles } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { cardioMuscles } from "./cardioTired";
import type { ExerciseServices } from "./exercisesTypes";
import type { HistoryServices } from "./historyTypes";
import { written } from "./livePlan";
import type { Change, LocalStore } from "./store/storeTypes";
import type { BodyServices } from "./bodyTypes";
import { liveBody } from "./liveBody";
import type { SwimSettings } from "./swimsTypes";
import { repeatFollows } from "./takeBackHolds";
import { isWorkout } from "./workoutRow";

export function liveHistory(
  store: LocalStore,
  exercises: ExerciseServices,
  body: Pick<BodyServices, "forTargets"> = liveBody(store, exercises),
): HistoryServices {
  const workoutsSince = async (day: string): Promise<WorkoutRecord[]> =>
    (await store.workoutsSince(day)).filter((value): value is WorkoutRecord => {
      if (isWorkout(value)) return true;
      const { id } = (value ?? {}) as { id?: unknown };
      addLog(`[Lifting] Could not read workout ${id}`, "ERROR");
      return false;
    });

  const all = () => workoutsSince("");

  const swimPace = async () =>
    (await store.get<Partial<SwimSettings>>("setting", "swim"))?.pace ?? null;

  const cardioRecords = async (): Promise<Record_[]> =>
    CARDIO ? withoutDoubles((await store.list<Record_>("cardio")).map(entryOf)) : [];

  const cardioDone = (records: Record_[]) =>
    records.map(({ uid, date, name, startedAt, finishedAt = startedAt, done }) => ({
      ...{ uid, date, name, finishedAt },
      minutes: Math.max(1, Math.round(done / 60)),
    }));

  function musclesOfCardio(records: Record_[]) {
    const sum: Partial<Record<Muscle, number>> = {};
    for (const record of records) {
      for (const [muscle, minutes] of Object.entries(cardioMinutes(record, cardioMuscles))) {
        // An effort of a newer version gives no number, which would show as "A lot"
        if (!Number.isFinite(minutes)) continue;
        sum[muscle as Muscle] = (sum[muscle as Muscle] ?? 0) + minutes;
      }
    }
    return sum;
  }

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
    past: async (pages, today) =>
      pastOf(await all(), pages, today, cardioDone(await cardioRecords()), await swimPace()),
    onDay: async (date) => {
      const lifted = (await workoutsSince(date)).filter((workout) => workout.date === date);
      const cardio = (await cardioRecords()).filter((record) => record.date === date);
      return entriesOf(lifted, 0, Infinity, cardioDone(cardio), await swimPace());
    },
    strength: async (today) => {
      // One read for both
      const found = await all();
      const done = found.filter(({ sport }) => sport === "lift").flatMap((w) => w.exercises);
      const own: Record<string, Muscle[]> = {};
      for (const key of new Set(done.map((e) => e.key))) {
        if (!byId(key)) own[key] = (await musclesOf(key))?.main ?? [];
      }
      return {
        ...muscleRows(found, today, own),
        lifted: done.some(({ sets }) => sets.length > 0),
        bests: newBests(found, today),
      };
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
      // They start a program, so the lifts of a file from during an injury set none
      const workouts = await body.forTargets(await workoutsSince(dayBefore(today, 41)));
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
      const records = (await cardioRecords()).filter(({ date }) => date <= today);
      const cardio = musclesOfCardio(records.filter(({ date }) => date >= from));
      return {
        sets: await setsOf(found, from, today),
        swims: swims
          .filter(({ date }) => date >= from)
          .flatMap(({ exercises: done, feel }) =>
            swimParts(done).map((part) => ({ ...part, ...(feel === "hard" && { hard: true }) })),
          ),
        ...(records.length > 0 && { cardio }),
        swam: swims.length > 0,
        lifted: found.some((one) => one.sport === "lift" && one.exercises.length > 0),
        first: !records.length && !found.some(({ exercises: done }) => done.length > 0),
      };
    },
  };
}
