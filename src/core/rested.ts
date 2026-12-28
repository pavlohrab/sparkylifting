/**
 * Which muscles aren't rested yet. A little work needs one day of rest, a normal workout two, and
 * a lot or a workout that was too hard three.
 */
import type { Muscle } from "../catalog/types";
import { daysBetween } from "./body";
import type { Body } from "./body";

/** One workout: the sets and the minutes in the pool for each muscle. `hard` is too hard. */
export type TrainingDay = {
  date: string;
  name: string;
  sets: Partial<Record<Muscle, number>>;
  poolMinutes: Partial<Record<Muscle, number>>;
  hard: boolean;
};

type Days = 1 | 2 | 3;
type Rest = { rows: { from: number; days: Days }[]; tooHard: Days };

/** From how much work a muscle needs how many days. Less than the last row needs none. */
const AFTER_SETS: Rest = {
  rows: [
    { from: 10, days: 3 },
    { from: 3, days: 2 },
    { from: 1, days: 1 },
  ],
  tooHard: 3,
};
const AFTER_POOL_MINUTES: Rest = {
  rows: [
    { from: 30, days: 2 },
    { from: 5, days: 1 },
  ],
  tooHard: 2,
};

function daysAfter(amount: number, table: Rest, hard: boolean): Days | 0 {
  const row = table.rows.find(({ from }) => amount >= from);
  if (!row) return 0;
  return hard ? table.tooHard : row.days;
}

export function notRested(days: TrainingDay[], today: string): Body["tired"] {
  const tired: Body["tired"] = {};
  // The last workout first, so that it gives the name when two leave as many days
  const lastFirst = [...days].sort((a, b) => daysBetween(a.date, b.date));
  for (const { date, name, sets, poolMinutes, hard } of lastFirst) {
    // A date after today comes from a phone that went back over a time zone. It counts as today.
    const ago = Math.max(0, daysBetween(date, today));
    const add = (work: Partial<Record<Muscle, number>>, table: Rest) => {
      for (const [muscle, amount] of Object.entries(work) as [Muscle, number][]) {
        const left = daysAfter(amount, table, hard) - ago;
        if (left > (tired[muscle]?.daysLeft ?? 0))
          tired[muscle] = { daysLeft: left as Days, from: name };
      }
    };
    add(sets, AFTER_SETS);
    add(poolMinutes, AFTER_POOL_MINUTES);
  }
  return tired;
}
