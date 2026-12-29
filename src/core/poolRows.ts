/**
 * The rows of a part of the running swim, as in lifting: each repeat has its own numbers and tick.
 * A part has none stored until one row is changed, so old running swims open unchanged.
 */
import { intensityOf } from "./poolParts";
import { poolPartOf } from "./poolSession";
import type { PoolPart, PoolPartId } from "./poolTypes";
import type { DonePart } from "./swim";
import {
  type PartRows,
  type PoolRow,
  ROW_KEYS,
  type RowCard,
  type RowKey,
  type RowValues,
  type ShownRow,
} from "./rowTypes";
import { type SwimPlan, type Swimmer, swimNow } from "./swimNow";
import type { WorkoutRecord } from "./workoutTypes";

/** As many sets as a part can have. */
const MOST_ROWS = 99;

const valuesOf = (part: RowValues): RowValues =>
  Object.fromEntries(ROW_KEYS.flatMap((key) => (part[key] ? [[key, part[key]]] : [])));

/** Never more than `most` in any value. */
function atMost(part: PoolPart, most: PoolPart): PoolPart {
  const next = { ...part };
  for (const key of ["meters", "seconds", "reps"] as const) {
    const [value, limit] = [next[key], most[key]];
    if (value && limit) next[key] = Math.min(value, limit);
  }
  return {
    ...next,
    intensity: Math.min(intensityOf(part), intensityOf(most)) as NonNullable<PoolPart["intensity"]>,
  };
}

/**
 * Done rows are what was swum. An open row is never harder than what today makes of its numbers:
 * with nothing ticked the plan is asked with them, and else the part as it was ticked holds it.
 */
export function rowsFor(plan: SwimPlan, state: Swimmer, card: RowCard, index: number): ShownRow[] {
  const base = card.now;
  if (!base) return [];
  const stored = plan.sets?.[index]?.rows;
  const one = (part: PoolPart): PoolPart => ({ ...part, repeats: 1 });
  if (!stored) {
    // What is done stays as it was swum, also when the rest is lighter today
    const swum = plan.done[index]?.now ?? base;
    return Array.from({ length: Math.max(card.of, card.ticked) }, (_, at) => {
      const done = at < card.ticked;
      return { at, done, part: one(done ? swum : base), own: [] };
    });
  }
  const asked = (values: RowValues, repeats: number) =>
    askedOf(plan, state, base, index, values, repeats);
  const done = stored.filter((row) => row.done).length;
  const probes = !card.free && card.ticked === 0 && done === 0;
  const count = card.free
    ? stored.length
    : Math.max(done, probes ? (asked({}, stored.length)?.repeats ?? card.of) : card.of);
  let left = count - done;
  return stored.flatMap(({ done: isDone, own = [], most: _, ...values }, at): ShownRow[] => {
    if (isDone) return [{ at, done: true, part: one({ ...base, ...values }), own }];
    if (left-- <= 0) return [];
    // Another part can have come in its place, which is held for a time and not swum for meters
    const fitting = Object.fromEntries(
      Object.entries(values).filter(([key]) => key === "intensity" || base[key as RowKey]),
    ) as RowValues;
    let part = one({ ...base, ...fitting });
    if (!card.free) {
      const today = probes && asked(fitting, stored.length);
      // With fewer sets of it than there are, all of them would be more than today allows
      part = atMost(part, today && today.repeats >= count ? today : base);
    }
    return [{ at, done: false, part, own }];
  });
}

/** What today makes of the part with these numbers and this many repeats. */
function askedOf(
  plan: SwimPlan,
  state: Swimmer,
  base: PoolPart,
  index: number,
  values: RowValues,
  repeats: number,
): PoolPart | null {
  const parts = plan.parts.map((part, i) => (i === index ? { ...part, ...values, repeats } : part));
  const now = swimNow({ ...plan, parts }, state)[index]?.now;
  return now && now.part === base.part ? now : null;
}

/** More than was planned only where today gives it. */
export function canAddRow(
  plan: SwimPlan,
  state: Swimmer,
  card: RowCard,
  index: number,
  rows: ShownRow[],
): boolean {
  if (rows.length >= MOST_ROWS) return false;
  if (card.free) return true;
  if (card.ticked > 0 || !card.now) return false;
  const more = askedOf(plan, state, card.now, index, {}, rows.length + 1);
  return (more?.repeats ?? 0) > rows.length;
}

const sameValues = (a: PoolPart, b: PoolPart) =>
  a.meters === b.meters &&
  a.seconds === b.seconds &&
  a.reps === b.reps &&
  intensityOf(a) === intensityOf(b);

/** Rows that are alike and next to each other, as one part with that many repeats. */
export function groups(rows: ShownRow[]): DonePart[] {
  const all: DonePart[] = [];
  for (const { part, done } of rows) {
    const last = all.at(-1);
    const isDone = done ? 1 : 0;
    if (last && sameValues(last, part) && last.ok === done) {
      last.repeats++;
      last.done += isDone;
    } else all.push({ ...part, repeats: 1, done: isDone, ok: done });
  }
  return all;
}

export type RowChange =
  | { kind: "tick"; at: number }
  /** `also`: the rows after it that the value goes on to. */
  | { kind: "value"; at: number; key: RowKey; value: number; also: number[] }
  | { kind: "add" }
  | { kind: "remove"; at: number };

/**
 * The rows that a number typed into `at` goes on to, by the rule of the weights in lifting. In a
 * finished swim all rows are done, so there `isSaved` lets it go on to those too.
 */
export function following(rows: ShownRow[], at: number, key: RowKey, isSaved = false): number[] {
  const from = rows.findIndex((row) => row.at === at);
  const now = rows[from];
  if (!now) return [];
  const read = ({ part }: ShownRow) => (key === "intensity" ? intensityOf(part) : part[key]);
  const later = rows.slice(from + 1);
  const own = later.findIndex((row) => row.own.includes(key));
  return later
    .slice(0, own < 0 ? undefined : own)
    .filter((row) => (isSaved || !row.done) && read(row) === read(now))
    .map((row) => row.at);
}

const frozenAs = (row: PoolRow, seen: ShownRow | undefined): PoolRow =>
  seen ? { ...row, ...valuesOf(seen.part), intensity: intensityOf(seen.part) } : row;

/** All rows of a part as they are stored, or as the first change writes them down. */
export function storedRows(plan: SwimPlan, card: RowCard, index: number): PoolRow[] {
  // Their meters too, because a pool of another length has another number of rows
  const asShown = ({ done, part: { meters } }: ShownRow): PoolRow =>
    done ? { done } : card.free && meters ? { meters } : {};
  const rows = plan.sets?.[index]?.rows ?? card.rows.map(asShown);
  const seen = (at: number) => card.rows.find((each) => each.at === at);
  return rows.map((row, at) => (row.done ? frozenAs(row, seen(at)) : row));
}

/** All stored rows, those that today leaves out too, after one change. */
export function changedRows(
  plan: SwimPlan,
  card: RowCard,
  index: number,
  change: RowChange,
): PartRows | null {
  const before = plan.sets?.[index];
  const shown = card.rows;
  const all = storedRows(plan, card, index);
  const frozen = (row: PoolRow, at: number) =>
    frozenAs(
      row,
      shown.find((each) => each.at === at),
    );
  const hand = { byHand: true as const };
  if (change.kind === "tick") {
    const row = all[change.at];
    if (!row) return null;
    const { done, most: _, ...open } = row;
    const swum = frozen(open, change.at);
    all[change.at] = done ? open : { ...swum, done: true, most: valuesOf(swum) };
    return { ...before, rows: all };
  }
  if (change.kind === "add") {
    if (!card.canAddRow) return null;
    const last = all.at(-1);
    const { done: _, own: __, most: ___, ...values } = last ? frozen(last, all.length - 1) : {};
    return { ...hand, rows: [...all, values] };
  }
  if (change.kind === "remove") {
    if (all.length < 2) return null;
    return { ...hand, rows: all.filter((_, at) => at !== change.at) };
  }
  const { at, key, also } = change;
  const row = all[at];
  if (!row) return null;
  // A done row that something holds back gets less, and never more than it was ticked with
  const swum = row.most ?? card.atMost ?? shown.find((s) => s.at === at)?.part;
  const most = !card.free && row.done && swum && (swum[key] ?? (key === "intensity" ? 70 : 0));
  const value = most ? Math.min(change.value, most) : change.value;
  const ticked = row.done && card.free && swum && { most: { ...valuesOf(swum), [key]: value } };
  return {
    ...hand,
    rows: all.map((row, i) => {
      if (i === at) {
        const own = [...new Set([...(row.own ?? []), key])];
        return { ...row, [key]: value, own, ...ticked };
      }
      return also.includes(i) ? { ...row, [key]: value } : row;
    }),
  };
}

/** The rows after an Undo of a removal, with what was changed or ticked since. */
export function putBack(now: PartRows, removed: PoolRow, at: number): PartRows {
  return { ...now, rows: [...now.rows.slice(0, at), removed, ...now.rows.slice(at)] };
}

/** After a tick of the whole part: the first `count` rows are done, or all that were already. */
export function tickedRows(card: RowCard, before: PartRows, count: number): PartRows {
  let left = count - card.rows.filter((row) => row.done).length;
  if (count === 0) {
    return { ...before, rows: before.rows.map(({ done: _, most: __, ...row }) => row) };
  }
  return {
    ...before,
    rows: before.rows.map((row, at) => {
      const seen = card.rows.find((each) => each.at === at);
      if (row.done || !seen || left <= 0) return row;
      left--;
      const values = { ...valuesOf(seen.part), intensity: intensityOf(seen.part) };
      return { ...row, ...values, done: true, most: values };
    }),
  };
}

/** The done rows of each part, from the last workout that had it. */
export function lastRows(
  log: Pick<WorkoutRecord, "finishedAt" | "exercises">[],
): Partial<Record<PoolPartId, PoolPart[]>> {
  const found: Partial<Record<PoolPartId, PoolPart[]>> = {};
  const newest = [...log].sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
  for (const { exercises } of newest) {
    const own: typeof found = {};
    for (const { key, sets } of exercises) {
      const part = poolPartOf(key);
      if (!part || found[part] || !sets.length) continue;
      (own[part] ??= []).push(
        ...sets.map(({ meters, seconds, reps, rpe }) => ({
          ...{ part, repeats: 1, restSeconds: 0 },
          ...(meters && { meters }),
          ...(seconds && { seconds }),
          ...(reps && { reps }),
          ...(rpe && { intensity: (rpe * 10) as NonNullable<PoolPart["intensity"]> }),
        })),
      );
    }
    Object.assign(found, own);
  }
  return found;
}
