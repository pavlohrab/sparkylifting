/**
 * GZCLP and 5/3/1 on the phone. Only the start of a lift is saved. What is due today is worked out
 * from the finished workouts each time, so a deleted workout needs no repair.
 *
 * Each routine has its own state for a lift, so a week of 5/3/1 is one workout of that routine.
 */
import { daysOnWayBack } from "../core/capped";
import { liftDays, workoutsOf } from "../core/painCap";
import type { LiftDay } from "../core/painCap";
import { programSets } from "../core/history";
import { advance, isLowerBody, setsFor, startState } from "../core/programs";
import type { ProgramStart, ProgramState } from "../core/programs";
import type { ProgramLift, Routine, RoutineExercise } from "../core/routineTypes";
import type { TargetSet } from "../core/targetTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { ProgramServices } from "./programsTypes";
import type { LocalStore } from "./store/storeTypes";
import { hasTargets, isWorkout } from "./workoutRow";

const idOf = (routineId: string, key: string): string => `${routineId}:${key}`;
const keyOf = ({ catalogId, ownId }: RoutineExercise): string => catalogId ?? ownId ?? "";
const liftsOf = (routine: Routine | null) => (routine?.sport === "lift" ? routine.exercises : []);

/** An exercise can stand twice in a workout, and the program counts that as one time. */
function asOne(days: [LiftDay, ...LiftDay[]]): LiftDay {
  const [first] = days;
  const isAsked = days.every(({ asked }) => asked !== null);
  return {
    ...first,
    pain: days.find(({ pain }) => pain !== null)?.pain ?? null,
    state:
      days.find(({ state }) => state === "injury" || state === "hurt" || state === "back")?.state ??
      first.state,
    planned: days.reduce((sum, day) => sum + day.planned, 0),
    asked: isAsked ? days.flatMap(({ asked }) => asked ?? []) : null,
    full: isAsked ? days.flatMap(({ full }) => full ?? []) : null,
    sets: days.flatMap(({ sets }) => sets),
  };
}

/** The state after the workouts of this routine since the start, and why the last one changed it. */
function stateNow(
  lift: ProgramLift,
  { start, from }: ProgramStart,
  history: LiftDay[],
  ofRoutine: LiftDay[],
  lowerBody: boolean,
): { state: ProgramState; why: string } {
  // On the way back after a long break the weight waits, also when it was done as planned
  const onWayBack = daysOnWayBack(history);
  const counted = workoutsOf(ofRoutine.filter(({ at }) => Date.parse(at) >= Date.parse(from)))
    .map(asOne)
    .filter(({ at }) => !onWayBack.has(at));
  return programSets(counted).reduce(({ state }, done) => advance(lift, state, done, lowerBody), {
    state: start,
    why: "",
  });
}

export function livePrograms(store: LocalStore): ProgramServices {
  async function finished(): Promise<WorkoutRecord[]> {
    const rows = await store.list<unknown>("workout");
    return rows.filter((value): value is WorkoutRecord => isWorkout(value) && hasTargets(value));
  }

  return {
    start: async (routineId, catalogId, bestFiveKg) => {
      for (;;) {
        const row = await store.row("routine", routineId);
        const routine = row && !row.deleted ? (row.value as Routine) : null;
        const program = liftsOf(routine).find((e) => keyOf(e) === catalogId)?.program;
        if (!row || !program) throw new Error(`No program lift ${catalogId} in ${routineId}`);
        // The person chooses the weight of a small lift in its first workout
        const isWeight = bestFiveKg > 0 && Number.isFinite(bestFiveKg);
        if (program.kind !== "t3" && !isWeight) {
          throw new Error(`No best of five for ${catalogId}: ${bestFiveKg}`);
        }
        const value: ProgramStart = {
          start: startState(program, bestFiveKg),
          from: new Date().toISOString(),
        };
        const isWritten = await store.write([
          { kind: "program", id: idOf(routineId, catalogId), value },
          { kind: "routine", id: routineId, value: routine, ifChange: row.change },
        ]);
        if (isWritten) return;
      }
    },
    target: async (routineId, e, workouts) => {
      const lift = e.program;
      if (!lift) throw new Error(`${e.name} has no program`);
      const key = keyOf(e);
      const [saved, all] = await Promise.all([
        store.get<ProgramStart>("program", idOf(routineId, key)),
        workouts ?? finished(),
      ]);
      const history = liftDays(all, key);
      const done = history.findLast(({ sets }) => sets.length > 0)?.sets ?? [];
      const last = done.map(({ kg, reps, seconds }): TargetSet => ({ kg, reps, seconds }));
      // Without a start the lift has no program to follow, so it repeats the last time
      if (!saved && last.length > 0) return { sets: last, last, why: "", from: "program" };

      const ofRoutine = liftDays(
        all.filter((workout) => workout.routineId === routineId),
        key,
      );
      const now = saved
        ? stateNow(lift, saved, history, ofRoutine, isLowerBody(e))
        : { state: startState(lift, 0), why: "" };
      // A small lift has no weight of its own before the first one that the person chose
      const kg = !saved ? 0 : now.state.kg || Math.max(0, ...last.map((set) => set.kg));
      const sets = setsFor(lift, { ...now.state, kg }).map((set): TargetSet => ({
        // Without a weight every set is left to the person, also the empty bar
        kg: kg === 0 ? 0 : set.kg,
        reps: set.reps,
        seconds: null,
        ...(set.orMore && { orMore: true }),
      }));
      return { sets, last, why: now.why, from: "program" };
    },
  };
}
