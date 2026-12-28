/** Workouts of a watch, which SparkyFitness gave us. They are shown, and no rule of cardio reads them. */
import type { Record_ } from "./types";

const span = (e: Record_) => {
  const from = Date.parse(e.startedAt);
  return { from, to: from + e.done * 1000 };
};
const kindOf = (e: Record_) =>
  e.kind === "timer" ? null : e.machine === "run" ? "tread" : e.machine;

function isSame(theirs: Record_, ours: Record_): boolean {
  if (theirs.untimed) {
    return (
      theirs.date === ours.date &&
      kindOf(theirs) !== null &&
      kindOf(theirs) === kindOf(ours) &&
      Math.abs(theirs.done - ours.done) <= Math.max(theirs.done, ours.done) / 4
    );
  }
  const a = span(theirs);
  const b = span(ours);
  const shared = Math.min(a.to, b.to) - Math.max(a.from, b.from);
  return shared > Math.min(a.to - a.from, b.to - b.from) / 2;
}

/**
 * One of a watch counts not when one of ours shares more than half of the shorter one's time, or,
 * without a start time, is on the same day, of the same kind and about as long. It is worked out at
 * each read, so it holds in any order of arrival and after a delete.
 */
export function withoutDoubles(records: Record_[]): Record_[] {
  const ours = records.filter((e) => !e.watch);
  return records.filter((e) => !e.watch || !ours.some((one) => isSame(e, one)));
}
