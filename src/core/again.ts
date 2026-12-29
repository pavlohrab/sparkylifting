/**
 * A finished workout as a routine, for "Do it again" when it has none. It is never saved, and
 * starting it goes through every rule that a routine goes through.
 */
import type { CatalogExercise } from "../catalog/types";
import { partsOf } from "./pastSwims";
import { poolPartOf } from "./poolSession";
import type { PoolPart } from "./poolTypes";
import type { PartRows } from "./rowTypes";
import { partsSwum } from "./swimNext";
import { MOST_SETS, type OwnExercise, type Routine, routineExercise } from "./routineTypes";
import type { DoneExercise, WorkoutRecord } from "./workoutTypes";

type Find = (key: string) => CatalogExercise | OwnExercise | null;

function liftExercise(done: DoneExercise, find: Find) {
  const known = find(done.key);
  if (!known) return [];
  const base = routineExercise(known);
  const working = done.sets.filter((set) => !set.warmup);
  const amounts = working.flatMap((set) => (base.timed ? set.seconds : set.reps) || []);
  const sets = Math.min(MOST_SETS, working.length || done.planned || base.sets);
  return {
    ...base,
    sets,
    restSeconds: working[0]?.restSeconds ?? base.restSeconds,
    ...(amounts.length > 0 && { repsMin: Math.min(...amounts), repsMax: Math.max(...amounts) }),
    supersetGroup: done.supersetGroup,
  };
}

/**
 * What was swum of it, as one part. Sets that differ are open rows of it, and the part itself is as
 * light as the lightest of them. A part without a tick comes as it was planned. No time comes along.
 */
function poolPart(done: DoneExercise): { part: PoolPart; rows?: PartRows }[] {
  const part = poolPartOf(done.key);
  if (!part) return [];
  const step = done.step ? { step: true as const } : {};
  const swum = partsOf(done).map(({ done: _, ok: __, ...each }) => ({ ...each, ...step }));
  if (swum.length === 1) return [{ part: swum[0]! }];
  if (swum.length > 1) {
    const [least] = partsSwum([done]);
    const { done: _, ok: __, last: ___, ...light } = least!;
    const rows = swum.flatMap(({ repeats, meters, seconds, reps, intensity }) =>
      Array.from({ length: repeats }, () => ({
        ...{ ...(meters && { meters }), ...(seconds && { seconds }), ...(reps && { reps }) },
        ...(intensity && { intensity }),
      })),
    );
    return [{ part: { ...light, repeats: rows.length, ...step }, rows: { rows } }];
  }
  if (!done.dose) return [];
  return [{ part: { ...done.dose, part, repeats: Math.max(1, done.planned), ...step } }];
}

/** `null` when nothing of it can be started. */
export function routineAgain(workout: WorkoutRecord, find: Find): Routine | null {
  const about = { id: workout.id, name: workout.name, folder: null };
  if (workout.sport === "lift") {
    const exercises = workout.exercises.flatMap((each) => liftExercise(each, find));
    return exercises.length ? { ...about, sport: "lift", exercises } : null;
  }
  const again = workout.exercises.flatMap(poolPart);
  if (!again.length) return null;
  const parts = again.map(({ part }) => part);
  const rows = Object.fromEntries(again.flatMap((each, i) => (each.rows ? [[i, each.rows]] : [])));
  const own = Object.keys(rows).length > 0 && { rows };
  return { ...about, sport: workout.sport, place: "team", parts, ...own };
}
