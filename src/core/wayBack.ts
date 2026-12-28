/**
 * After a long break a lift starts at a part of its full target and comes back over some weeks.
 * It is worked out from the finished workouts each time, so a deleted or corrected workout needs no
 * repair. The table and the steps are in `longBreak.ts`.
 */
import { follow, type Training, type WayBack, wayBackOf } from "./longBreak";
import { allDone, daysUntil, wasFull, workoutsOf } from "./painCap";
import type { LiftDay } from "./painCap";

export { LONG_BREAK_DAYS, type WayBack } from "./longBreak";

/** What today is on the way back, or `null` at the full target. `history` has the oldest day first. */
export function wayBack(history: LiftDay[], today: string): WayBack | null {
  return wayBackOf(trainings(daysUntil(history, today)), today);
}

/** The start of each workout that was done on the way back. In one pass, for long histories. */
export function daysOnWayBack(history: LiftDay[]): Set<string> {
  const onWay = new Set<string>();
  follow(trainings(history), (at) => onWay.add(at));
  return onWay;
}

/** The lifts, one for each workout. */
function trainings(days: LiftDay[]): Training[] {
  const tried = days.filter(({ sets, pain }) => sets.length > 0 || pain !== null);
  return workoutsOf(tried).map((workout) => {
    const { date, at, hard } = workout[0];
    return {
      ...{ date, at, hard },
      hasSets: workout.some(({ sets }) => sets.length > 0),
      pain: workout.some(({ pain }) => pain !== null),
      good: !hard && workout.every((day) => day.pain === null && allDone(day)),
      full: workout.every(wasFull),
      foreign: workout.some(({ asked }) => asked === null),
    };
  });
}
