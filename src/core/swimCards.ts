import { limitsOf } from "./allowed";
import { canAddRow, rowsFor, tickedRows } from "./poolRows";
import type { ShownRow } from "./rowTypes";
import { affected, loadedBy } from "./poolSubstitute";
import { intensityOf } from "./poolParts";
import type { Intensity, PoolPart } from "./poolTypes";
import { type SwimPlan, type Swimmer, type SwimRow, swimNow } from "./swimNow";

/** A row of the running swim. */
export type SwimCard = SwimRow & {
  /** The repeats that are done. 0 while it is open. */
  ticked: number;
  /** As far as it can be ticked today. `now.repeats` of a ticked card are only the done ones. */
  of: number;
  /** More can be ticked than today allows, as a record of what was swum. */
  closed?: boolean;
  /** Its repeats are all done and one more can be added, because nothing holds it back today. */
  more?: true;
  /**
   * Only of a ticked card: something holds it back today, so what was swum is corrected to no more
   * than this.
   */
  atMost?: PoolPart;
  /** Nothing holds it back today, so its rows can be made longer or harder. */
  free: boolean;
  rows: ShownRow[];
  /** A set can be added to them. */
  canAddRow?: boolean;
  /** For all its sets together, in seconds. */
  time?: number;
};

type Done = SwimPlan["done"];

const isSameForm = (a: PoolPart, b: PoolPart) =>
  a.part === b.part &&
  a.step === b.step &&
  a.reps === b.reps &&
  a.meters === b.meters &&
  a.seconds === b.seconds;

/** Without the card and the parts that went into it. */
const without = (done: Done, index: number): Done =>
  Object.fromEntries(
    Object.entries(done).filter(([i, row]) => Number(i) !== index && row.joined !== index),
  );

/** Whether the stage, an injury or a pain is against this part today. */
const isClosed = (part: PoolPart, { rows, body, comeback }: Swimmer): boolean =>
  limitsOf(rows).late(part) !== "" || loadedBy(part.part, affected(body, comeback)).length > 0;

/**
 * The rows of a running swim. A card with some of its repeats done still counts with all that can be
 * done of it, so that no other part gets longer and the swim stays in its limit when the rest is
 * ticked. That is all of them while the part is the same today, and else the most that were ticked.
 * An unticked card that today's body closes stays as it was swum, so it can be ticked again.
 */
export function cardsOf(plan: SwimPlan, state: Swimmer): SwimCard[] {
  return countsOf(plan, state).map((card, i) => {
    const time = plan.times?.[i];
    const rows = rowsFor(plan, state, card, i);
    const all = { ...card, rows, canAddRow: canAddRow(plan, state, card, i, rows) };
    if (!plan.sets?.[i] || !rows.length) return { ...all, ...(time && { time }) };
    // Once its rows were changed, they say how many there are
    const { more: _, ...own } = all;
    return { ...own, of: rows.length, ...(time && { time }) };
  });
}

function countsOf(plan: SwimPlan, state: Swimmer): SwimCard[] {
  const done: Done = { ...plan.done };
  /** How far a card that isn't finished can be ticked. */
  const of = new Map<number, number>();
  /** Today's row of a card with repeats that can still be done today. */
  const open = new Map<number, SwimRow>();
  /** Unticked, and shown as it was swum. */
  const swum = new Set<number>();
  const closed = new Set<number>();
  // A part that was ticked, unticked and then removed is gone
  const keys = Object.keys({ ...plan.done, ...plan.most })
    .map(Number)
    .filter((i) => plan.done[i] || !plan.removed?.includes(i));
  for (const i of keys) {
    const best = plan.most?.[i]?.[i];
    const card = plan.done[i] ?? (best && { ...best, repeats: 0 });
    if (!card?.now) continue;
    const full = card.now.repeats;
    if (card.repeats >= full) continue;
    // Repeats that were added on top don't count against today
    const before = best?.now && isSameForm(best.now, card.now) ? Math.min(full, best.repeats) : 0;
    const rest = { ...plan, done: without(done, i) };
    const inPool = (poolMeters: number) => swimNow(rest, { ...state, poolMeters })[i]!;
    let today = inPool(state.poolMeters);
    // The pool length was changed after the first repeat, so the part goes on as it began
    if (card.repeats > 0 && today.now?.part === card.now.part && !isSameForm(today.now, card.now)) {
      const other = [25, 50].filter((meters) => meters !== state.poolMeters).map(inPool);
      today = other.find(({ now }) => now && isSameForm(now, card.now!)) ?? today;
    }
    const now =
      today.now && isSameForm(today.now, card.now) ? Math.min(full, today.now.repeats) : 0;
    if (!plan.done[i]) {
      // Only the body keeps it as it was. Anything else opens it as it is today.
      const leftOut = !today.now && today.joined === null && today.lacks.length === 0;
      const closed = now ? now < before : leftOut || isClosed(card.now, state);
      if (!closed) continue;
      for (const [j, row] of Object.entries(plan.most![i]!)) done[Number(j)] ??= row;
      swum.add(i);
    }
    const most = Math.max(now, before);
    if (most <= card.repeats) continue;
    if (most > now) closed.add(i);
    done[i] = { ...card, repeats: most };
    of.set(i, most);
    if (now > card.repeats) open.set(i, { ...today, now: { ...today.now!, repeats: now } });
  }
  return swimNow({ ...plan, done }, state).map((row, i) => {
    const card = plan.done[i] ?? (swum.has(i) ? { ...done[i]!, repeats: 0 } : undefined);
    const rows: ShownRow[] = [];
    if (!card) {
      return { ...row, ticked: 0, of: row.now?.repeats ?? 0, free: canAdd(row, state), rows };
    }
    const ticked = card.repeats;
    // While some are open, the text is the one of today, because the body can have changed
    const shown = open.get(i) ?? row;
    const asDone = shown.now && card.now ? { ...shown.now, repeats: ticked } : null;
    const isFree = canAdd(shown, state);
    const first = ticked > 0 ? plan.corrected?.[i] : undefined;
    const now = asDone && first ? asCorrected(asDone, card.now!, isFree) : asDone;
    const held = ticked > 0 && !isFree && card.now && { atMost: first ?? card.now };
    // What is shown only to be ticked again takes no choice
    const none = swum.has(i) ? { lacks: [], ask: null } : {};
    const past = closed.has(i) && { closed: true };
    const more = !past && ticked > 0 && !of.has(i) && isFree && { more: true as const };
    const all = { ...shown, ...none, ...past, ...more, ...held };
    return { ...all, now, ticked, of: of.get(i) ?? ticked, free: isFree, rows };
  });
}

/** The amounts that the person gave, and never harder than today where something holds it back. */
function asCorrected(today: PoolPart, given: PoolPart, isFree: boolean): PoolPart {
  const intensity = isFree
    ? intensityOf(given)
    : (Math.min(intensityOf(today), intensityOf(given)) as Intensity);
  return { ...today, restSeconds: given.restSeconds, intensity };
}

/** Only a part that nothing holds back today gets more than it was planned with. */
function canAdd(row: SwimRow, state: Swimmer): boolean {
  const { meters, holds } = limitsOf(state.rows);
  const isHeld = !!row.why || !!row.eased || row.loads.length > 0 || !!state.back;
  return !isHeld && meters === null && !holds && !!row.now && !isClosed(row.now, state);
}

/** Nothing was added, or all of it was removed. A part that the body closes today was added too. */
export const hasNoParts = ({ parts, removed }: SwimPlan): boolean =>
  parts.every((_, i) => removed?.includes(i));

/** The row without what only the screen needs. */
const rowOf = (card: SwimCard): SwimRow => {
  const { ticked: _, of: __, closed: ___, more: ____, atMost: _____, ...rest } = card;
  const { free: ______, rows: _______, time: ________, canAddRow: _________, ...row } = rest;
  return row;
};

/** The amounts that can be corrected. The repeats of a ticked card are its tick. */
const AMOUNTS = ["meters", "seconds", "reps", "restSeconds", "intensity"] as const;

/**
 * The plan with other amounts of a ticked card, as a record of what was swum. A part that something
 * holds back today gets less, and never more than it was ticked with. `form`: as this pool has it.
 */
export function corrected(
  plan: SwimPlan,
  cards: SwimCard[],
  index: number,
  next: (part: PoolPart) => PoolPart,
  form: (part: PoolPart) => PoolPart,
): SwimPlan {
  const row = plan.done[index];
  const card = cards[index];
  if (!row?.now || !card?.now) return plan;
  const old = row.now;
  const [before, after] = [form(old), form(next(old))];
  const now = { ...old };
  for (const key of AMOUNTS) {
    const value = after[key];
    if (value === undefined || value === before[key]) continue;
    const { atMost } = card;
    const most = {
      ...{ ...atMost, restSeconds: undefined },
      intensity: atMost && intensityOf(atMost),
    }[key];
    Object.assign(now, { [key]: most === undefined ? value : Math.min(value, most) });
  }
  if (AMOUNTS.every((key) => now[key] === old[key])) return plan;
  return {
    ...plan,
    done: { ...plan.done, [index]: { ...row, now } },
    corrected: { ...plan.corrected, [index]: plan.corrected?.[index] ?? old },
  };
}

/** The plan with this many repeats of the card done, which is 0 for an untick. */
export function ticked(
  plan: SwimPlan,
  cards: SwimCard[],
  index: number,
  repeats: number,
): SwimPlan {
  const card = cards[index];
  if (!card) return plan;
  const { done } = plan;
  // Rows that were added count, where nothing holds the part back
  const all = card.free ? Math.max(card.of, plan.sets?.[index]?.rows.length ?? 0) : card.of;
  const count = Math.max(0, Math.min(Math.floor(repeats), all + (card.more ? 1 : 0)));
  const stored = plan.sets?.[index];
  if (stored) {
    const sets = { ...plan.sets, [index]: tickedRows(card, stored, count) };
    plan = { ...plan, sets };
  }
  // Without the tick it is the planned part again
  const { [index]: first, ...others } = plan.corrected ?? {};
  if (count === 0) {
    return { ...plan, done: without(done, index), ...(first && { corrected: others }) };
  }
  const best = plan.most?.[index]?.[index];
  // A ticked card keeps its full row, so that the rest of it can be ticked later
  const isSwumAgain = card.ticked === 0 && card.now?.repeats === 0;
  const full = done[index] ?? (isSwumAgain ? best! : rowOf(card));
  // What today made lighter in the middle is saved lighter once more of it is swum
  const isLighter =
    count > card.ticked &&
    !!card.now &&
    !!full.now &&
    intensityOf(card.now) < intensityOf(full.now);
  const now = isLighter ? { ...full.now!, intensity: intensityOf(card.now!) } : full.now;
  const next: Done = { ...done, [index]: { ...full, now, repeats: count } };
  cards.forEach((other, i) => {
    if (other.joined === index && !next[i]) next[i] = { ...rowOf(other), repeats: 0 };
  });
  if (best?.now && full.now && isSameForm(best.now, full.now) && best.repeats >= count) {
    return { ...plan, done: next };
  }
  const own = Object.entries(next).filter(
    ([i, row]) => Number(i) === index || row.joined === index,
  );
  return { ...plan, done: next, most: { ...plan.most, [index]: Object.fromEntries(own) } };
}
