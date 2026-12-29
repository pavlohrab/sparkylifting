/**
 * Which work of an empty or imported workout counts for a routine. It counts when it says something
 * about the routine's own target: the reps are in its range, or the weight is at least its weight.
 * After a pain, an injury or a break the routine goes by its own past, as before.
 */
import { isWarmupOrDropSetType } from "../sparkyfitness/dropSetCalculator";
import { daysBetween } from "./body";
import { LONG_BREAK_DAYS, lightAgain } from "./capped";
import { keyOf } from "./dayPlan";
import { newestFirst, whyKept } from "./history";
import { easier } from "./loads";
import { daysUntil, hadPain, hardest, isWeightMissing, liftDays, painCap, wasLess } from "./painCap";
import type { LiftDay } from "./painCap";
import type { RoutineExercise } from "./routineTypes";
import type { TargetSet } from "./targetTypes";
import type { DoneSet, WorkoutRecord } from "./workoutTypes";

/** A pain or an injury day is left behind after 12 weeks, if nothing of it is left by then. */
const CAREFUL_DAYS = 84;
/** Fewer reps than this under the range say nothing, and neither does a single under it. */
const UNDER_RANGE = 3;

const isFree = ({ routineId }: WorkoutRecord): boolean => routineId === null;

/**
 * The workouts with only those sets of empty and imported ones that count for this exercise of the
 * routine. `null` when the routine goes by its own past alone: it has none, or today or lately
 * something holds the exercise back. `held` says that today's body does.
 */
export function withFreeWork(
  all: WorkoutRecord[],
  e: RoutineExercise,
  routineId: string,
  today: string,
  held: boolean,
): WorkoutRecord[] | null {
  const key = keyOf(e);
  const own = all.filter((w) => w.routineId === routineId);
  const ownDays = liftDays(own, key).filter(({ sets }) => sets.length > 0);
  const history = liftDays(all, key);
  const lastOwn = ownDays.at(-1);
  if (!lastOwn || held || isCareful(all, history, e, lastOwn, today)) return null;
  const counted = ownDays.findLast((day) => whyKept(history, day) === null) ?? lastOwn;
  const ownKg = hardest(e, "kg", counted.sets) ?? 0;
  return all.map((workout) => {
    if (!isFree(workout)) return workout;
    const exercises = workout.exercises.flatMap((done) => {
      if (done.key !== key) return [done];
      // A lighter day and a muscle that wasn't rested say nothing, as in a routine
      const sets = done.state === null && !wasLess(done) ? telling(done.sets, e, ownKg) : [];
      // What it asked for was not the routine's, so it counts like a workout from another app
      const asNone = { asked: null, full: null, left: undefined, planned: sets.length };
      return sets.length > 0 ? [{ ...done, ...asNone, sets }] : [];
    });
    return { ...workout, exercises };
  });
}

function isCareful(
  all: WorkoutRecord[],
  history: LiftDay[],
  e: RoutineExercise,
  lastOwn: LiftDay,
  today: string,
): boolean {
  const key = keyOf(e);
  const isLately = (date: string) => daysBetween(date, today) <= CAREFUL_DAYS;
  const hurt = all.some(
    (w) => isLately(w.date) && hadPain(w) && w.exercises.some((done) => done.key === key),
  );
  const bad = history.some(
    ({ state, date }) => isLately(date) && ["injury", "hurt", "back"].includes(state ?? ""),
  );
  // A break since the last day of the routine, whatever was done on its way back
  const days = daysUntil(history, today)
    .filter(({ sets, date }) => sets.length > 0 && date >= lastOwn.date)
    .map(({ date }) => date);
  const afterBreak = days.some(
    (date, i) => i > 0 && daysBetween(days[i - 1]!, date) >= LONG_BREAK_DAYS,
  );
  const stopped = daysBetween(days.at(-1) ?? lastOwn.date, today) >= LONG_BREAK_DAYS;
  return (
    hurt ||
    bad ||
    afterBreak ||
    stopped ||
    painCap(history, e, today) !== null ||
    lightAgain(history, today) !== null
  );
}

/** The working sets that count. The lighter ones that led up to the weight are left out. */
function telling(sets: DoneSet[], e: RoutineExercise, ownKg: number): DoneSet[] {
  const floor = Math.min(e.repsMin, Math.max(2, e.repsMin - UNDER_RANGE));
  const isAsHeavy = ({ kg }: DoneSet) => easier(e, kg, ownKg) === ownKg;
  const found = sets.filter((set) => {
    const amount = e.timed ? set.seconds : set.reps;
    if (amount === null || set.warmup || isWarmupOrDropSetType(set.setType)) return false;
    if (ownKg > 0 && isWeightMissing(set, e)) return false;
    const isInRange = amount >= e.repsMin && amount <= e.repsMax;
    return isInRange || (isAsHeavy(set) && amount >= floor);
  });
  return found.some(isAsHeavy) ? found.filter(isAsHeavy) : found;
}

/**
 * A workout outside the routine can have fewer sets than it. The other sets are then as the last one
 * of those, and not a rep under it. `free` is what `withFreeWork` gave.
 */
export function filled(sets: TargetSet[], done: number, free: WorkoutRecord[], key: string) {
  const [last] = free.filter((w) => w.exercises.some((d) => d.key === key)).sort(newestFirst);
  if (!last || !isFree(last) || done === 0) return sets;
  return sets.map((set, index) => (index < done ? set : (sets[done - 1] ?? set)));
}

/** An empty or imported workout after `since` that went past `sets`, by `isPast`. */
export function freeWentPast(
  all: WorkoutRecord[],
  key: string,
  since: string,
  isPast: (day: LiftDay) => boolean,
): boolean {
  const newer = all.filter((w) => isFree(w) && !hadPain(w) && w.date > since).sort(newestFirst);
  return liftDays(newer, key).some((day) => day.sets.length > 0 && isPast(day));
}
