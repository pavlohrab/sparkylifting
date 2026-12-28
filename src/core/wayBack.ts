/**
 * After a long break a lift starts at a part of its full target and comes back over some weeks.
 * It is worked out from the finished workouts each time, so a deleted or corrected workout needs no
 * repair. Strength holds for about 4 weeks without training, and with a workout each week the way
 * back takes about half as long as the break (strongerbyscience.com/detraining). The parts are our
 * own choice. Between two workouts the part goes up by one weekly step at most.
 */
import { dayBefore, daysBetween } from "./body";
import { allDone, daysUntil, wasFull, workoutsOf } from "./painCap";
import type { LiftDay } from "./painCap";

export type WayBack = {
  /** The part of the full target, from 0.5 to 1. */
  part: number;
  /** Full weeks since the last time, only for the first day back. */
  weeksAway: number | null;
  /** The last time was too hard, so the part stays. */
  tooHard: boolean;
};

/** One way back, as it was after its last workout. */
type Way = {
  firstPart: number;
  /** How many weekly steps it takes. 0: it ends with one good day. */
  weeks: number;
  /** The weekly steps up to the last workout. */
  weeksDone: number;
  /** The day that `weeksDone` counts on from. `null`: from the next good workout. */
  from: string | null;
  tooHard: boolean;
};

export const LONG_BREAK_DAYS = 21;
/** Under this one good day is enough. */
const SHORT_BREAK_DAYS = 28;
const MOST_WEEKS = 12;
const LEAST_PART = 0.5;

/** The part for the first day after a break. */
function partAfter(days: number): number {
  if (days < SHORT_BREAK_DAYS) return 0.8;
  if (days < 84) return 0.7;
  if (days < 365) return 0.6;
  return LEAST_PART;
}

/** What today is on the way back, or `null` at the full target. `history` has the oldest day first. */
export function wayBack(history: LiftDay[], today: string): WayBack | null {
  const { last, way } = follow(daysUntil(history, today));
  const now = wayOn(today, last, way);
  if (!now || last === null) return null;
  const away = daysBetween(last, today);
  const isFirstDay = away >= LONG_BREAK_DAYS;
  return {
    part: partOn(now, today),
    weeksAway: isFirstDay ? Math.floor(away / 7) : null,
    tooHard: now.tooHard,
  };
}

/** The start of each workout that was done on the way back. In one pass, for long histories. */
export function daysOnWayBack(history: LiftDay[]): Set<string> {
  const onWay = new Set<string>();
  follow(history, (at) => onWay.add(at));
  return onWay;
}

/** The way back after all these workouts. `onWay` hears of each one that was done on one. */
function follow(days: LiftDay[], onWay?: (at: string) => void) {
  let last: string | null = null;
  let way: Way | null = null;
  const tried = days.filter(({ sets, pain }) => sets.length > 0 || pain !== null);
  for (const workout of workoutsOf(tried)) {
    const { date, at } = workout[0];
    const now = wayOn(date, last, way);
    if (now && last !== null) onWay?.(at);
    const hasSets = workout.some(({ sets }) => sets.length > 0);
    // A pain before the first set is no time back after a break
    if (!hasSets && last !== null && daysBetween(last, date) >= LONG_BREAK_DAYS) continue;
    way = afterWorkout(now, workout);
    if (hasSets) last = date;
  }
  return { last, way };
}

/** The way back that a day starts with. */
function wayOn(date: string, last: string | null, way: Way | null): Way | null {
  const away = last === null ? 0 : daysBetween(last, date);
  if (last !== null && away >= LONG_BREAK_DAYS) return newWay(away, last, way);
  const isOver = way !== null && way.from !== null && weeksOn(way, date) >= way.weeks;
  return isOver ? null : way;
}

/** A second break starts from the part that was reached, and adds to the weeks that were left. */
function newWay(away: number, last: string, before: Way | null): Way {
  const start = { weeksDone: 0, from: null, tooHard: false };
  const part = partAfter(away);
  if (!before && away < SHORT_BREAK_DAYS) return { ...start, firstPart: part, weeks: 0 };
  const weeksLeft = before ? before.weeks - weeksOn(before, last) : 0;
  const reached = before ? partOn(before, last) : 1;
  return {
    ...start,
    firstPart: Math.max(LEAST_PART, reached * part),
    weeks: Math.min(MOST_WEEKS, weeksLeft + Math.ceil(Math.floor(away / 7) / 2)),
  };
}

function afterWorkout(before: Way | null, workout: [LiftDay, ...LiftDay[]]): Way | null {
  // A workout from another app shows that the person trains again
  if (!before || workout.some(({ asked }) => asked === null)) return null;
  const { date, hard } = workout[0];
  const way = withStep(before, date);
  const isGood = !hard && workout.every((day) => day.pain === null && allDone(day));
  if (workout.every(wasFull)) return isGood ? null : { ...way, tooHard: false };
  if (!isGood) return { ...way, from: null, tooHard: hard };
  return way.weeks === 0 ? null : { ...way, from: way.from ?? date, tooHard: false };
}

/**
 * Takes the step that a workout was due. The days over a full week count for the next one, so 2 or 3
 * workouts a week still give a step each week. After 2 weeks or more the next week starts here.
 */
function withStep(way: Way, date: string): Way {
  const days = way.from === null ? 0 : daysBetween(way.from, date);
  if (days < 7) return way;
  const from = days < 14 ? dayBefore(date, days - 7) : date;
  return { ...way, weeksDone: weeksOn(way, date), from };
}

/** The steps on a day: one more than at the last workout when a full week has gone by. */
const weeksOn = ({ weeksDone, from }: Way, date: string): number =>
  weeksDone + (from !== null && daysBetween(from, date) >= 7 ? 1 : 0);

const partOn = (way: Way, date: string): number =>
  way.weeks === 0
    ? way.firstPart
    : way.firstPart + ((1 - way.firstPart) * weeksOn(way, date)) / way.weeks;
