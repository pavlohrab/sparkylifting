/**
 * The last step of every target. It takes the plan, a pain, an injury and a long break together and
 * gives one weight with one reason. All of it is worked out from the finished workouts each time,
 * so a deleted or corrected workout needs no repair.
 */
import { isHelp } from "./assisted";
import { daysBetween } from "./body";
import { lightWhy } from "./dayPlan";
import { easier, lighterKg, nearEmptyBar, samePart } from "./loads";
import { allDone, daysUntil, hardest, painCap, painsInRow } from "./painCap";
import type { Cap, Capped, LiftDay } from "./painCap";
import type { DayItem, TargetSet, TargetView } from "./targetTypes";

/**
 * `break`: the last time is long ago. `again`: the last lighter day wasn't good enough yet.
 * `afterBreak`: it began with a long break, and not with a lighter day that was too hard.
 */
export type LightAgain = { kind: "break"; weeks: number } | Again;
type Again = { kind: "again"; hard: boolean; afterBreak: boolean };

/** What today can make a set lighter: the cap after a pain, and one step under the full target. */
type Limits = { cap: Cap | null; oneLighter: boolean };

const LONG_BREAK_DAYS = 21;

/**
 * `asPlanned` is for an exercise that the person chose to do as planned. It sets aside a long break
 * and never the cap after a pain.
 */
export function capped(
  t: TargetView,
  e: Capped,
  history: LiftDay[],
  item: DayItem | null,
  today: string,
  asPlanned: boolean,
): TargetView {
  const pains = painsInRow(history, today);
  const cap = painCap(history, e, today);
  const hasWeight = e.stepKg > 0 && hardest(e, "kg", t.full) !== null;
  const light = asPlanned || !hasWeight ? null : lightAgain(history, today);

  const limits: Limits = { cap, oneLighter: light !== null };
  const before = setsToLower(t, e, item, limits);
  const lowered = lower(before, t.full, e, limits);
  const isLower = !lowered.every((set, index) => isSame(set, before[index]));

  // When the cap alone gives the same sets or the same heaviest weight, the pain is the reason
  const withCapOnly = lower(before, t.full, e, { cap, oneLighter: false });
  const isFromPain =
    lowered.every((set, index) => isSame(set, withCapOnly[index])) ||
    (hasOtherKg(before, withCapOnly) &&
      hardest(e, "kg", lowered) === hardest(e, "kg", withCapOnly));
  const from = !isLower ? t.from : isFromPain ? "pain" : "light";
  const sets = cap || light || pains > 0 ? lowered.map(closed) : lowered;

  function why(): string {
    if (pains > 3) return "It keeps hurting. See a physiotherapist.";
    if (pains === 3) return "It hurt three times. See a physiotherapist.";
    if (item?.kind === "light" && item.because !== null) return lightWhy(item.because, e, sets);
    if (isLower && !isFromPain && light) {
      const weeks = pains > 0 ? weeksSincePain(history, today) : 0;
      if (weeks > 0) return hurtLongAgoWhy(weeks, e);
      if (pains === 0) return lightAgainWhy(light, e);
    }
    if (isLower) return pains > 0 ? hurtWhy(before, sets, e) : stillWhy(before, sets, e);
    if (pains > 0) return sameWhy(sets, e);
    return t.why;
  }
  return { ...t, sets, from, why: why(), pains };
}

/**
 * If the lift is lighter today because of a long break, or because a lighter day was too hard.
 * `history` has the oldest day first.
 */
export function lightAgain(history: LiftDay[], today: string): LightAgain | null {
  let last: string | null = null;
  let again: Again | null = null;

  for (const workout of workoutsOf(daysUntil(history, today))) {
    const { date } = workout[0];
    const away = last === null ? 0 : daysBetween(last, date);
    last = date;

    // A workout from another app shows that the person trains again, and a pain has its own cap
    if (workout.some(({ asked, pain }) => asked === null || pain !== null)) again = null;
    else again = againAfter(workout, breakOf(away) ?? again);
  }

  const away = last === null ? 0 : daysBetween(last, today);
  return breakOf(away) ?? again;
}

/** `null` when it wasn't a long break. */
const breakOf = (away: number): LightAgain | null =>
  away >= LONG_BREAK_DAYS ? { kind: "break", weeks: Math.floor(away / 7) } : null;

/** If the next one is lighter after this workout. `light` is why this one was. */
function againAfter(workout: [LiftDay, ...LiftDay[]], light: LightAgain | null): Again | null {
  const { hard } = workout[0];
  const afterBreak = light?.kind === "break" || !!light?.afterBreak;
  const again: Again = { kind: "again", hard, afterBreak };
  if (!light) return hard && workout.some(wasLighterForBody) ? again : null;
  if (hard) return again;
  // After a break it was done as planned, so the next one wouldn't be "still" lighter
  if (afterBreak && !workout.some(wasLighter)) return null;
  return workout.every(allDone) ? null : again;
}

/** The days that have a set. An exercise can come twice in one workout, and that is one time. */
function workoutsOf(history: LiftDay[]): [LiftDay, ...LiftDay[]][] {
  const workouts: [LiftDay, ...LiftDay[]][] = [];
  for (const day of history) {
    if (day.sets.length === 0) continue;
    const last = workouts.at(-1);
    if (last?.[0].at === day.at) last.push(day);
    else workouts.push([day]);
  }
  return workouts;
}

/** The body made the weight of this day lighter. */
const wasLighterForBody = (day: LiftDay): boolean =>
  (day.state === "injury" || day.state === "hurt" || day.state === "back") && wasLighter(day);

/** A weight that was asked for was lighter than the full one. */
function wasLighter({ key, asked, full }: LiftDay): boolean {
  const e = { catalogId: key, stepKg: 0 };
  return !!asked?.some(({ kg }, index) => {
    const fullKg = full?.[index]?.kg ?? kg;
    return kg !== fullKg && easier(e, kg, fullKg) === kg;
  });
}

// ---- The sets

/**
 * A `hold` day repeats the last sets. When it gets lighter it takes the reps of the full target,
 * unless that would be harder than the last sets.
 */
function setsToLower(
  { sets, full }: TargetView,
  e: Capped,
  item: DayItem | null,
  limits: Limits,
): TargetSet[] {
  if (item?.kind !== "hold" || (!limits.cap && !limits.oneLighter)) return sets;
  const isHarder = lower(full, full, e, limits).some((set, index) => {
    const last = sets[index] ?? sets.at(-1);
    if (!last) return false;
    if (set.kg !== last.kg) return easier(e, set.kg, last.kg) === last.kg;
    return (set.reps ?? 0) > (last.reps ?? 0) || (set.seconds ?? 0) > (last.seconds ?? 0);
  });
  return isHarder ? sets : full;
}

function lower(sets: TargetSet[], full: TargetSet[], e: Capped, limits: Limits): TargetSet[] {
  const { cap } = limits;
  const kgs = e.program ? programKgs(sets, full, e, limits) : eachKg(sets, full, e, limits);
  const mostReps = cap?.unit === "kg" ? cap.reps : (cap?.most ?? null);
  return sets.map((set, index) => ({
    ...set,
    kg: kgs[index] ?? set.kg,
    reps: atMost(set.reps, mostReps),
    seconds: atMost(set.seconds, mostReps),
  }));
}

/** Without a program each set has its own limit. */
const eachKg = (sets: TargetSet[], full: TargetSet[], e: Capped, limits: Limits): number[] =>
  sets.map(({ kg }, index) => {
    const mostKg = mostKgOf((full[index] ?? full.at(-1))?.kg ?? 0, e, limits);
    return mostKg === null ? kg : easier(e, kg, mostKg);
  });

/** In a program the limit is for the heaviest set, and the others get lighter by the same part. */
function programKgs(sets: TargetSet[], full: TargetSet[], e: Capped, limits: Limits): number[] {
  const kgs = sets.map(({ kg }) => kg);
  const mostKg = mostKgOf(hardest(e, "kg", full) ?? 0, e, limits);
  if (mostKg === null) return kgs;
  if (isHelp(e.catalogId)) return kgs.map((kg) => easier(e, kg, mostKg));
  const topKg = Math.max(...kgs);
  return topKg <= mostKg ? kgs : kgs.map((kg) => samePart(e, kg, topKg, mostKg));
}

/** The easier one of the two limits, so the weight goes down once. `null` without a limit. */
function mostKgOf(fullKg: number, e: Capped, { cap, oneLighter }: Limits): number | null {
  const capKg = cap?.unit === "kg" ? cap.most : null;
  const lightKg = oneLighter && fullKg > 0 ? lighterKg(e, fullKg) : null;
  if (capKg === null || lightKg === null) return capKg ?? lightKg;
  return easier(e, capKg, lightKg);
}

const atMost = (value: number | null, most: number | null): number | null =>
  value === null || most === null ? value : Math.min(value, most);

/** The last set isn't open at the top. */
const closed = ({ orMore: _, ...set }: TargetSet): TargetSet => set;

const isSame = (a: TargetSet, b: TargetSet | undefined): boolean =>
  a.kg === b?.kg && a.reps === b.reps && a.seconds === b.seconds;

// ---- The reason

const hasOtherKg = (before: TargetSet[], sets: TargetSet[]): boolean =>
  sets.some(({ kg }, index) => kg !== before[index]?.kg);

/** It hurt last time, and it is lighter now. */
function hurtWhy(before: TargetSet[], sets: TargetSet[], e: Capped): string {
  if (!hasOtherKg(before, sets))
    return `${e.timed ? "Shorter" : "Fewer reps"} today, because it hurt last time.`;
  if (isHelp(e.catalogId)) return "More help today, because it hurt last time.";
  if (sets.every(({ kg }) => kg === 0))
    return "Without extra weight today, because it hurt last time.";
  return "It hurt last time, so it is lighter today.";
}

/** It didn't hurt last time, and it is still on the way back. */
function stillWhy(before: TargetSet[], sets: TargetSet[], e: Capped): string {
  let less = e.timed ? "shorter" : "fewer";
  if (hasOtherKg(before, sets)) less = isHelp(e.catalogId) ? "more help" : "lighter";
  return `Still ${less} than before it hurt.`;
}

/** It hurt last time, and it can't get lighter. */
function sameWhy(sets: TargetSet[], e: Capped): string {
  const heaviestKg = hardest(e, "kg", sets);
  if (heaviestKg !== null && nearEmptyBar(e, heaviestKg))
    return "It hurt last time. Use an empty bar, or a lighter one.";
  return "It hurt last time. If it hurts again, swap it.";
}

/** The full weeks since it hurt last, and 0 when that was no long break. */
function weeksSincePain(history: LiftDay[], today: string): number {
  const hurt = history.findLast(({ pain }) => pain !== null);
  const away = hurt ? daysBetween(hurt.date, today) : 0;
  return away >= LONG_BREAK_DAYS ? Math.floor(away / 7) : 0;
}

const todayLighter = (e: Capped): string =>
  isHelp(e.catalogId) ? "so you get more help today." : "so it is lighter today.";

/** It hurt last time, and the long break since then makes it lighter than the cap does. */
const hurtLongAgoWhy = (weeks: number, e: Capped): string =>
  `It hurt last time, and that was ${weeks} weeks ago, ${todayLighter(e)}`;

function lightAgainWhy(light: LightAgain, e: Capped): string {
  const help = isHelp(e.catalogId);
  switch (light.kind) {
    case "break":
      return `${help ? "More help" : "Lighter"}, because your last time was ${light.weeks} weeks ago.`;
    case "again":
      if (light.hard) return `It was too hard last time, ${todayLighter(e)}`;
      return `Still ${help ? "more help" : "lighter"}${
        light.afterBreak ? " after your break" : ", until you finish all sets"
      }.`;
  }
}
