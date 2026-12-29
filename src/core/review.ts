/**
 * What the weekly review finds in the finished workouts: an exercise that stands still, one without
 * weight that got easy, and several lifts that went down. Only complete workouts at the full target
 * count, and none with a pain. What the review offers for it is decided elsewhere.
 */
import { daysBetween } from "./body";
import { LONG_BREAK_DAYS } from "./capped";
import { keyOf } from "./dayPlan";
import { freeWentPast } from "./freeWork";
import { isUnfinished, wasTooHard } from "./history";
import { easier } from "./loads";
import { hadPain, isShort, isWeightMissing, liftDays, wasLess, workoutsOf } from "./painCap";
import type { LiftDay } from "./painCap";
import type { Routine, RoutineExercise } from "./routineTypes";
import type { LoggedSet } from "./targetTypes";
import { ladder } from "./variations";
import type { WorkoutRecord } from "./workoutTypes";

/** The day of the last answer to the review, by the key of the exercise. `lighter` is for `Down`. */
export type Said = Record<string, string>;

export type Found = { key: string; routineId: string } & (
  | {
      kind: "still";
      /** The sets that the last 3 workouts didn't go past. */
      best: LoggedSet[];
      /** One of the 3 was too hard. */
      hard: boolean;
    }
  | {
      kind: "easy";
      /** The top of the range. */
      reps: number;
    }
);

/** `workouts` is in how many of them the lifts went down. */
export type Down = {
  workouts: number;
  lifts: { key: string; before: LoggedSet[]; after: LoggedSet[] }[];
};

const LIGHTER = "lighter";
const STILL_WORKOUTS = 3;
const EASY_WORKOUTS = 2;
const DOWN_LIFTS = 3;
const DOWN_WORKOUTS = 2;
/** An older last workout says nothing about now. */
const RECENT_DAYS = 14;

/** `until` is the last day that is looked at. Only workouts of the same routine are compared. */
export function findOne(
  all: WorkoutRecord[],
  e: RoutineExercise,
  routineId: string,
  said: Said,
  until: string,
  today: string,
): Found | null {
  const key = keyOf(e);
  if (e.program) return null;

  // The workouts before a pain say nothing about doing more now
  const hurt = lastHurt(all, key);
  const sinceHurt = all.filter(({ date }) => hurt === undefined || date > hurt);
  const row = lastRow(timesOf(sinceHurt, e, routineId, said[key], until), e);
  const last = row.at(-1);
  if (!last || !isRecent(last, today)) return null;
  // The next weight goes down by itself then
  if (row.slice(-2).filter(wasTooHard).length === 2) return null;

  const hasNoWeight = e.stepKg === 0;
  const lastTwo = row.slice(-EASY_WORKOUTS);
  const isEasy =
    // A held exercise counts in seconds, and the review speaks of reps
    !e.timed &&
    lastTwo.length === EASY_WORKOUTS &&
    lastTwo.every((day) => isAtTop(day, e) && !wasTooHard(day)) &&
    ladder(key).harder !== undefined;
  if (hasNoWeight && isEasy) return { key, routineId, kind: "easy", reps: e.repsMax };
  if (hasNoWeight && isAtTop(last, e)) return null;

  const lastThree = row.slice(-STILL_WORKOUTS);
  const [first, ...others] = row.slice(0, -STILL_WORKOUTS);
  if (!first) return null;
  const best = others.reduce((a, b) => (compare(e, b.sets, a.sets) > 0 ? b : a), first).sets;
  if (lastThree.some(({ sets }) => compare(e, sets, best) > 0)) return null;
  // It doesn't stand still when it went further outside the routine
  const isPast = (sets: LoggedSet[]) => compare(e, sets, best) > 0;
  if (freeWentPast(all, e, lastThree[0]!.date, best, isPast)) return null;
  return { key, routineId, kind: "still", best, hard: lastThree.some(wasTooHard) };
}

/** Each exercise is compared with its last time in the same routine, and it is named once. */
export function wentDown(
  all: WorkoutRecord[],
  routines: Routine[],
  said: Said,
  until: string,
  today: string,
): Down | null {
  const lifts = new Map<string, { before: LiftDay; after: LiftDay }>();
  for (const routine of routines) {
    if (routine.sport !== "lift") continue;
    for (const e of routine.exercises) {
      const [before, after] = timesOf(all, e, routine.id, said[LIGHTER], until).slice(-2);
      if (e.program || !before || !after || lifts.has(keyOf(e))) continue;
      const isDown =
        isRecent(after, today) &&
        after.sets.length === before.sets.length &&
        compare(e, after.sets, before.sets) < 0;
      if (isDown && wasTooHard(after) && !wasTooHard(before))
        lifts.set(keyOf(e), { before, after });
    }
  }
  const workouts = new Set([...lifts.values()].map(({ after }) => after.at)).size;
  if (lifts.size < DOWN_LIFTS || workouts < DOWN_WORKOUTS) return null;
  return {
    workouts,
    lifts: [...lifts].map(([key, { before, after }]) => ({
      key,
      before: before.sets,
      after: after.sets,
    })),
  };
}

// ---- The workouts that count

/** The workouts of the routine that can be compared, the oldest first. Each is one day. */
function timesOf(
  all: WorkoutRecord[],
  e: RoutineExercise,
  routineId: string,
  answered: string | undefined,
  until: string,
): LiftDay[] {
  const possible = all.filter(
    (workout) =>
      workout.routineId === routineId &&
      workout.date <= until &&
      (answered === undefined || workout.date > answered) &&
      !hadPain(workout),
  );
  return workoutsOf(liftDays(possible, keyOf(e)))
    .filter((parts) => parts.every((day) => counts(day, e)))
    .map((parts) => ({ ...parts[0], sets: parts.flatMap(({ sets }) => sets) }));
}

/** Any state of the body leaves the workout out, also a tired muscle. */
const counts = (day: LiftDay, e: RoutineExercise): boolean =>
  day.state === null &&
  !wasLess(day) &&
  !isUnfinished(day) &&
  !isShort(day) &&
  day.sets.length > 0 &&
  day.sets.every((set) => amountOf(set, e) !== null && !isWeightMissing(set, e));

/**
 * The day of the last workout with the exercise, in any routine, where something hurt, or where an
 * injury held the exercise back or was just over.
 */
function lastHurt(all: WorkoutRecord[], key: string): string | undefined {
  const isHeld = ({ state }: LiftDay) => state === "hurt" || state === "injury" || state === "back";
  const hurt = all.filter((workout) => {
    const days = liftDays([workout], key);
    return days.length > 0 && (hadPain(workout) || days.some(isHeld));
  });
  return hurt
    .map(({ date }) => date)
    .sort()
    .at(-1);
}

/** The count starts again after a long break, a lower weight or another number of sets. */
function lastRow(times: LiftDay[], e: RoutineExercise): LiftDay[] {
  const start = times.findLastIndex((day, index) => {
    const before = times[index - 1];
    return (
      !before ||
      daysBetween(before.date, day.date) >= LONG_BREAK_DAYS ||
      before.sets.length !== day.sets.length ||
      compareKg(e, day.sets, before.sets) < 0
    );
  });
  return times.slice(Math.max(0, start));
}

export const isRecent = ({ date }: Pick<LiftDay, "date">, today: string): boolean =>
  daysBetween(date, today) <= RECENT_DAYS;

// ---- Better or worse

/** The reps, or the seconds of a `timed` exercise. `null` when nobody noted them. */
const amountOf = ({ reps, seconds }: LoggedSet, { timed }: RoutineExercise): number | null =>
  timed ? seconds : reps;

const isAtTop = ({ sets }: LiftDay, e: RoutineExercise): boolean =>
  sets.every((set) => (amountOf(set, e) ?? 0) >= e.repsMax);

/** Over 0 when `a` is better: more weight, or the same weight and more reps in all. */
function compare(e: RoutineExercise, a: LoggedSet[], b: LoggedSet[]): number {
  const total = (sets: LoggedSet[]) => sets.reduce((sum, set) => sum + (amountOf(set, e) ?? 0), 0);
  return compareKg(e, a, b) || total(a) - total(b);
}

/** By the hardest set, and when that is the same by the next one. */
function compareKg(e: RoutineExercise, a: LoggedSet[], b: LoggedSet[]): number {
  const harderFirst = (x: number, y: number) => (x === y ? 0 : easier(e, x, y) === x ? 1 : -1);
  const weights = (sets: LoggedSet[]) => sets.map(({ kg }) => kg).sort(harderFirst);
  const [ofA, ofB] = [weights(a), weights(b)];
  const at = ofA.findIndex((kg, index) => index < ofB.length && kg !== ofB[index]);
  return at < 0 ? 0 : -harderFirst(ofA[at]!, ofB[at]!);
}
