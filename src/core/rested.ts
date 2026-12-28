/**
 * Which muscles aren't rested yet. A little work needs one day of rest, a normal workout two, and
 * a lot or a workout that was too hard three. All work of a day adds up.
 */
import type { Muscle } from "../catalog/types";
import { daysBetween } from "./body";
import type { Body } from "./body";

/** One workout, or a whole day: the sets and the minutes in the pool for each muscle. `hard` is too hard. */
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

/** The work for one muscle in one workout. `at` is 0 for the last workout. */
type Work = { at: number; name: string; amount: number; hard: boolean };

/** `works` are of one day. What was too hard adds up by itself too, and needs the longer rest. */
function daysAfterAll(works: Work[], table: Rest): number {
  const sum = (some: Work[]) => some.reduce((total, { amount }) => total + amount, 0);
  const hard = works.filter((work) => work.hard);
  return Math.max(daysAfter(sum(works), table, false), daysAfter(sum(hard), table, true));
}

/** The one that needs the longest rest by itself, and the last of them when some are equal. */
function mostWork(works: Work[], table: Rest): Work {
  const days = ({ amount, hard }: Work) => daysAfter(amount, table, hard);
  return works.reduce((most, work) => (days(work) > days(most) ? work : most));
}

/** One day can have more than one entry. */
export function notRested(days: TrainingDay[], today: string): Body["tired"] {
  const best: Partial<Record<Muscle, { left: number; work: Work }>> = {};
  // The last workout first, so that it gives the name when two leave as many days
  const lastFirst = [...days].sort((a, b) => daysBetween(a.date, b.date));
  const addUp = (kind: "sets" | "poolMinutes", table: Rest) => {
    const byDay = new Map<number, Map<Muscle, Work[]>>();
    lastFirst.forEach(({ date, name, hard, ...training }, at) => {
      // A date after today comes from a phone that went back over a time zone. It counts as today.
      const ago = Math.max(0, daysBetween(date, today));
      const ofDay = byDay.get(ago) ?? new Map<Muscle, Work[]>();
      byDay.set(ago, ofDay);
      for (const [muscle, amount] of Object.entries(training[kind]) as [Muscle, number][]) {
        if (amount <= 0) continue;
        ofDay.set(muscle, [...(ofDay.get(muscle) ?? []), { at, name, amount, hard }]);
      }
    });
    for (const [ago, ofDay] of byDay) {
      for (const [muscle, works] of ofDay) {
        const left = daysAfterAll(works, table) - ago;
        const work = mostWork(works, table);
        const old = best[muscle];
        if (left <= 0) continue;
        if (!old || left > old.left || (left === old.left && work.at < old.work.at)) {
          best[muscle] = { left, work };
        }
      }
    }
  };
  addUp("sets", AFTER_SETS);
  addUp("poolMinutes", AFTER_POOL_MINUTES);
  return Object.fromEntries(
    Object.entries(best).map(([muscle, { left, work }]) => [
      muscle,
      { daysLeft: left as Days, from: work.name },
    ]),
  );
}
