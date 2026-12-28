import { isHelp } from "../core/assisted";
import { capped } from "../core/capped";
import { dayPlan } from "../core/dayPlan";
import { explain } from "../core/explain";
import {
  isWarmupOrDropSetType,
  pastSets,
  sameSets,
  signal,
  waiting,
  wasTooHard,
} from "../core/history";
import { liftDays } from "../core/painCap";
import type { LiftDay } from "../core/painCap";
import type { RoutineExercise } from "../core/routineTypes";
import { baseTarget, fullTarget, nextTarget, timedTarget } from "../core/targets";
import type { BaseTarget, Hold } from "../core/targets";
import type { Change, DayItem, LoggedSet, TargetSet, TargetView } from "../core/targetTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { BodyServices } from "./bodyTypes";
import type { LocalStore } from "./store/storeTypes";
import { hasTargets, isRepeat, isWorkout } from "./workoutRow";
import type { WorkoutServices } from "./workoutTypes";

/** What the next target starts from, and what waits in place of it. */
type Start = { base: BaseTarget; hold: Hold | null };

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

  async function repeatOf(key: string): Promise<Hold | null> {
    const value = await store.get<unknown>("hold", key);
    if (value === null || isRepeat(value)) return value;
    addLog(`[Lifting] Could not read hold ${key}`, "ERROR");
    return null;
  }

  return {
    prepare: async (routine, today, asPlanned) => {
      if (routine.sport !== "lift") throw new Error("prepare is for lifts and not for a swim");
      const [all, bodyNow, repeats] = await Promise.all([
        finished(),
        body.read(today),
        Promise.all(routine.exercises.map((e) => repeatOf(keyOf(e)))),
      ]);

      const full: Record<string, TargetSet[]> = {};
      const starts = routine.exercises.map((e, index) => {
        const start = startOf(e, all, routine.id, today, repeats[index] ?? null);
        full[keyOf(e)] = fullTarget(start.base, start.hold);
        return start;
      });
      const plan = dayPlan(routine, bodyNow, today, full, asPlanned);

      const targets: Record<string, TargetView> = {};
      const items: DayItem[] = [];
      const changes: Change[] = [];
      routine.exercises.forEach((e, index) => {
        const key = keyOf(e);
        const item = plan.items[index];
        const start = starts[index];
        if (!item || !start) throw new Error(`No plan for ${key}`);
        const history = liftDays(all, key);
        const target = targetOf(e, item, start, history, today, asPlanned.includes(key));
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

/** What the next target starts from. `repeat` is the row `hold`, the sets that the person chose. */
function startOf(
  e: RoutineExercise,
  all: WorkoutRecord[],
  routineId: string,
  today: string,
  repeat: Hold | null,
): Start {
  const key = keyOf(e);
  const past = pastSets(all, key, routineId);
  const wait = waiting(liftDays(all, key));
  // While it waits, only what was known on the first of those days counts. Later the answers to the
  // days before it are too old, and a weight that was too hard would come back
  const waitsAt = new Set(wait?.days.map(({ at }) => at));
  const known = all.filter(({ startedAt }) => !waitsAt.has(startedAt));
  // A weight that was too hard still is after a break, so the answers don't get too old
  const lastDay = liftDays(known, key).at(-1)?.date ?? today;
  const answers = signal(known, key, lastDay);

  const base = e.timed ? timedTarget(e, lastSets(past), answers) : baseTarget(e, past, answers);
  if (repeat) return { base, hold: { ...repeat, sets: sameSets(repeat.sets, e.sets) } };
  if (!wait) return { base, hold: null };
  const sets = wait.sets ? sameSets(wait.sets, e.sets) : base.sets;
  return { base, hold: { sets, reason: wait.reason } };
}

/** The last time with a working set, as `timedTarget` wants it. */
function lastSets(past: ReturnType<typeof pastSets>): LoggedSet[] {
  const working = past.map((sets) => sets.filter(({ setType }) => !isWarmupOrDropSetType(setType)));
  return (working.find((sets) => sets.length > 0) ?? []).map(({ weight, reps, duration }) => ({
    ...{ kg: weight ?? 0, reps, seconds: duration ?? null, warmup: false },
  }));
}

/** `capped` is the last step. Nothing changes the sets after it. */
export function targetOf(
  e: RoutineExercise,
  item: DayItem,
  from: Start,
  history: LiftDay[],
  today: string,
  asPlanned: boolean,
): TargetView {
  const { base, hold } = from;
  const isPlanned = asPlanned || item.kind === "planned";
  const target = nextTarget(base, hold, isPlanned ? null : item);
  const why = target.from === "day" ? target.why : whyOf(e, target, from, history);
  return capped({ ...target, why }, e, history, item, today, asPlanned);
}

function whyOf(
  e: RoutineExercise,
  { sets }: TargetView,
  { base, hold }: Start,
  history: LiftDay[],
): string {
  const last = history.findLast((day) => day.sets.length > 0);
  // While the target waits, the last time isn't the one that it comes from
  const done = hold && last ? last.sets : base.last.map((set) => ({ ...set, warmup: false }));
  return explain({
    ...{ last: done, next: sets, range: [e.repsMin, e.repsMax], hold },
    // Only a target that waits can miss sets. Without it, the routine may just have more of them now
    planned: hold && last ? last.planned : done.length,
    assisted: isHelp(e.catalogId) && e.stepKg > 0,
    tooHard: !hold && !!last && wasTooHard(last),
    weighted: e.stepKg > 0,
  }).text;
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
