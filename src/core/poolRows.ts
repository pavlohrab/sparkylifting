/**
 * The rows of a part of the running swim, as in lifting: each repeat has its own numbers and tick.
 * A part has none stored until one row is changed, so old running swims open unchanged.
 */
import { intensityOf } from "./poolParts";
import { poolPartOf } from "./poolSession";
import type { PoolPart, PoolPartId } from "./poolTypes";
import type { DonePart } from "./swim";
import type { SwimCard } from "./swimCards";
import { type SwimPlan, type Swimmer, swimNow } from "./swimNow";
import type { WorkoutRecord } from "./workoutTypes";

export const ROW_KEYS = ["meters", "seconds", "reps", "intensity"] as const;
export type RowKey = (typeof ROW_KEYS)[number];
export type RowValues = Pick<PoolPart, RowKey>;
/** A value that isn't there is that of the part today. A done row has all of its own. */
export type PoolRow = RowValues & { done?: true; own?: RowKey[] };
/** `byHand`: rows were changed, added or removed, so the routine stays as it was. */
export type PartRows = { rows: PoolRow[]; byHand?: true };

/** A row as it is shown. `at` is its place among the stored rows. */
export type ShownRow = { at: number; done: boolean; part: PoolPart; own: RowKey[] };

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
export function rowsFor(plan: SwimPlan, state: Swimmer, card: SwimCard, index: number): ShownRow[] {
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
  return stored.flatMap(({ done: isDone, own = [], ...values }, at) => {
    if (!isDone && left-- <= 0) return [];
    let part = one({ ...base, ...values });
    if (!isDone && !card.free) {
      part = atMost(part, (probes && asked(values, stored.length)) || base);
    }
    return [{ at, done: !!isDone, part, own }];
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
  card: SwimCard,
  index: number,
  rows: ShownRow[],
): boolean {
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

/** The rows that a number typed into `at` goes on to, by the rule of the weights in lifting. */
export function following(rows: ShownRow[], at: number, key: RowKey): number[] {
  const from = rows.findIndex((row) => row.at === at);
  const now = rows[from];
  if (!now) return [];
  const read = ({ part }: ShownRow) => (key === "intensity" ? intensityOf(part) : part[key]);
  const later = rows.slice(from + 1);
  const own = later.findIndex((row) => row.own.includes(key));
  return later
    .slice(0, own < 0 ? undefined : own)
    .filter((row) => !row.done && read(row) === read(now))
    .map((row) => row.at);
}

/** All stored rows, those that today leaves out too, after one change. */
export function changedRows(
  plan: SwimPlan,
  card: SwimCard,
  index: number,
  change: RowChange,
): PartRows | null {
  const before = plan.sets?.[index];
  // The first change writes the rows down as they are shown
  const rows: PoolRow[] =
    before?.rows ?? card.rows.map(({ done }): PoolRow => (done ? { done } : {}));
  const shown = card.rows;
  const frozen = (row: PoolRow, at: number): PoolRow => {
    const seen = shown.find((each) => each.at === at);
    return seen ? { ...row, ...valuesOf(seen.part), intensity: intensityOf(seen.part) } : row;
  };
  const all = rows.map((row, at) => (row.done ? frozen(row, at) : row));
  const hand = { byHand: true as const };
  if (change.kind === "tick") {
    const row = all[change.at];
    if (!row) return null;
    const { done, ...open } = row;
    all[change.at] = done ? open : { ...frozen(open, change.at), done: true };
    return { ...before, rows: all };
  }
  if (change.kind === "add") {
    const last = all.at(-1);
    const { done: _, own: __, ...values } = last ? frozen(last, all.length - 1) : {};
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
  const held =
    !card.free && row.done ? (card.atMost ?? shown.find((s) => s.at === at)?.part) : null;
  const most = held && (key === "intensity" ? intensityOf(held) : held[key]);
  const value = most ? Math.min(change.value, most) : change.value;
  return {
    ...hand,
    rows: all.map((row, i) => {
      if (i === at) return { ...row, [key]: value, own: [...new Set([...(row.own ?? []), key])] };
      return also.includes(i) ? { ...row, [key]: value } : row;
    }),
  };
}

/** After a tick of the whole part: the first `count` rows are done, or all that were already. */
export function tickedRows(card: SwimCard, before: PartRows, count: number): PartRows {
  let left = count - card.rows.filter((row) => row.done).length;
  if (count === 0) {
    return { ...before, rows: before.rows.map(({ done: _, ...row }) => row) };
  }
  return {
    ...before,
    rows: before.rows.map((row, at) => {
      const seen = card.rows.find((each) => each.at === at);
      if (row.done || !seen || left <= 0) return row;
      left--;
      return { ...row, ...valuesOf(seen.part), intensity: intensityOf(seen.part), done: true };
    }),
  };
}

/** The done rows of each part, from the last workout that had it. */
export function lastRows(log: WorkoutRecord[]): Partial<Record<PoolPartId, PoolPart[]>> {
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
