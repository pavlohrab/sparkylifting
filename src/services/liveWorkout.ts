import { capped } from "../core/capped";
import { dayPlan } from "../core/dayPlan";
import { isWarmupOrDropSetType, pastSets } from "../core/history";
import { liftDays } from "../core/painCap";
import type { LiftDay } from "../core/painCap";
import type { RoutineExercise } from "../core/routineTypes";
import { nextTarget } from "../core/targets";
import type { Change, DayItem, TargetSet, TargetView } from "../core/targetTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { BodyServices } from "./bodyTypes";
import type { LocalStore } from "./store/storeTypes";
import { hasTargets, isWorkout } from "./workoutRow";
import type { WorkoutServices } from "./workoutTypes";

const keyOf = ({ catalogId, ownId }: RoutineExercise): string => catalogId ?? ownId ?? "";

export function liveWorkout(store: LocalStore, body: BodyServices): WorkoutServices {
  /** One that can't be read is left out and logged, and doesn't hide the others. */
  async function finished(): Promise<WorkoutRecord[]> {
    return (await store.list<unknown>("workout")).filter((value): value is WorkoutRecord => {
      if (isWorkout(value) && hasTargets(value)) return true;
      addLog(`[Lifting] Could not read workout ${(value as { id?: unknown } | null)?.id}`, "ERROR");
      return false;
    });
  }

  return {
    prepare: async (routine, today, asPlanned) => {
      if (routine.sport !== "lift") throw new Error("prepare is for lifts and not for a swim");
      const [all, bodyNow] = await Promise.all([finished(), body.read(today)]);

      const full: Record<string, TargetSet[]> = {};
      for (const e of routine.exercises) full[keyOf(e)] = lastTime(e, all, routine.id);
      const plan = dayPlan(routine, bodyNow, today, full, asPlanned);

      const targets: Record<string, TargetView> = {};
      const items: DayItem[] = [];
      const changes: Change[] = [];
      routine.exercises.forEach((e, index) => {
        const key = keyOf(e);
        const item = plan.items[index];
        if (!item) throw new Error(`No plan for ${key}`);
        const history = liftDays(all, key);
        const target = targetOf(e, item, full[key] ?? [], history, today, asPlanned.includes(key));
        const shown = asShown(item, target);
        const kind = changeOf(item, target);
        targets[key] = target;
        items.push(shown);
        if (kind) {
          const why = kind === "out" ? item.why : target.why;
          changes.push({ key, name: e.name, kind, why });
        }
      });
      return { routine, items, changes, targets };
    },
  };
}

/** What was done last time, for as many sets as the routine has. A missing set repeats the last. */
function lastTime(e: RoutineExercise, all: WorkoutRecord[], routineId: string): TargetSet[] {
  // A workout with only warm-ups says nothing, so the one before it is the last time
  const done =
    pastSets(all, keyOf(e), routineId)
      .map((sets) => sets.filter(({ setType }) => !isWarmupOrDropSetType(setType)))
      .find((sets) => sets.length > 0) ?? [];
  return Array.from({ length: e.sets }, (_, index) => {
    const set = done[index] ?? done.at(-1);
    const kg = set?.weight ?? 0;
    // A set without a rep is nothing to repeat
    if (e.timed) return { kg, reps: null, seconds: set?.duration || e.repsMin };
    return { kg, reps: set?.reps || e.repsMin, seconds: null };
  });
}

/** `capped` is the last step. Nothing changes the sets after it. */
export function targetOf(
  e: RoutineExercise,
  item: DayItem,
  full: TargetSet[],
  history: LiftDay[],
  today: string,
  asPlanned: boolean,
): TargetView {
  const target = nextTarget({ sets: full, last: full, why: "", from: "rule" }, null, item);
  return capped(target, e, history, item, today, asPlanned);
}

/** The item with the final sets and reason, so that it never shows more weight than the target. */
function asShown(item: DayItem, { sets, why }: TargetView): DayItem {
  if (item.kind === "planned" || item.kind === "out") return item;
  return { ...item, sets: item.sets && sets, why };
}

/** A pain or a long break can make an exercise lighter that is planned otherwise. */
function changeOf({ kind }: DayItem, { from }: TargetView): Change["kind"] | null {
  if (kind === "out") return "out";
  if (from === "pain" || from === "light") return "light";
  return kind === "planned" ? null : kind;
}
