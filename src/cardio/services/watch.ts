/** Workouts of a watch, which SparkyFitness gave us. They are shown, and no rule of cardio reads them. */
import type { Record_ } from "./types";

const DAY = 86_400_000;

/** A record with its time read once, because years of walks are compared at each read. */
type Span = { e: Record_; from: number; to: number };
const spanOf = (e: Record_): Span => {
  const from = Date.parse(e.startedAt);
  return { e, from, to: from + e.done * 1000 };
};
const kindOf = (e: Record_) =>
  e.kind === "timer" ? null : e.machine === "run" ? "tread" : e.machine;

function isSame(theirs: Span, ours: Span): boolean {
  if (theirs.e.untimed) {
    return (
      theirs.e.date === ours.e.date &&
      kindOf(theirs.e) !== null &&
      kindOf(theirs.e) === kindOf(ours.e) &&
      Math.abs(theirs.e.done - ours.e.done) <= Math.max(theirs.e.done, ours.e.done) / 4
    );
  }
  const shared = Math.min(theirs.to, ours.to) - Math.max(theirs.from, ours.from);
  return shared > Math.min(theirs.to - theirs.from, ours.to - ours.from) / 2;
}

/** Those that are counted, by the day of the start and by the date. None is a day long. */
function counted() {
  const starts = new Map<number, Span[]>();
  const dates = new Map<string, Span[]>();
  const put = <K>(map: Map<K, Span[]>, key: K, span: Span) => {
    const list = map.get(key);
    if (list) list.push(span);
    else map.set(key, [span]);
  };
  return {
    add(span: Span) {
      put(starts, Math.floor(span.from / DAY), span);
      put(dates, span.e.date, span);
    },
    has(span: Span): boolean {
      if (span.e.untimed) return !!dates.get(span.e.date)?.some((one) => isSame(span, one));
      const day = Math.floor(span.from / DAY);
      return [day - 1, day, day + 1].some((key) =>
        starts.get(key)?.some((one) => isSame(span, one)),
      );
    },
  };
}

/**
 * One of a watch counts not when one of ours, or another one of a watch, shares more than half of the
 * shorter one's time. Without a start time only ours count: on the same day, of the same kind and
 * about as long. It is worked out at each read, so it holds in any order of arrival and after a
 * delete.
 */
export function withoutDoubles(records: Record_[]): Record_[] {
  const ours = counted();
  const watches = counted();
  for (const e of records) if (!e.watch) ours.add(spanOf(e));
  // Of two importers of one walk, the one with a distance stays
  const theirs = records
    .filter((e) => e.watch)
    .sort(
      (a, b) => Number(!!b.km) - Number(!!a.km) || b.done - a.done || a.uid.localeCompare(b.uid),
    );
  const hidden = new Set<Record_>();
  for (const e of theirs) {
    const span = spanOf(e);
    if (ours.has(span) || (!e.untimed && watches.has(span))) hidden.add(e);
    // One without a start time says nothing about the time of another
    else if (!e.untimed) watches.add(span);
  }
  return records.filter((e) => !hidden.has(e));
}
