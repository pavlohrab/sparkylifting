/**
 * The last step of every target. It takes the plan, a pain, an injury and a long break together and
 * gives one weight with one reason. All of it is worked out from the finished workouts each time,
 * so a deleted or corrected workout needs no repair.
 */
import { isHelp } from "./assisted";
import { daysBetween } from "./body";
import { lightWhy } from "./dayPlan";
import { easier, lighterKg, nearEmptyBar, partKg, samePart } from "./loads";
import {
  allDone,
  daysUntil,
  easedMost,
  hardest,
  isGoodDay,
  painCap,
  painsInRow,
  wasLess,
  workoutsOf,
} from "./painCap";
import type { Cap, Capped, LiftDay } from "./painCap";
import type { DayItem, TargetSet, TargetView } from "./targetTypes";
import { LONG_BREAK_DAYS, wayBack } from "./wayBack";
import type { WayBack } from "./wayBack";

// A program waits for these workouts, also when they were done as planned
export { daysOnWayBack, LONG_BREAK_DAYS } from "./wayBack";

/** `way`: on the way back after a long break. `again`: a lighter day was too hard. */
export type LightAgain = ({ kind: "way" } & WayBack) | Again;
type Again = { kind: "again"; hard: boolean };

/** The part that one step under the full target is, before it is rounded down. */
const ONE_STEP_PART = 0.9;

/**
 * What today can make a set lighter: the cap after a pain, a lighter day, and the most reps or
 * seconds for an exercise without a weight that loads what hurts.
 */
type Limits = { cap: Cap | null; light: LightAgain | null; most?: number | null };

/** From the third time in a row that an exercise hurt, or `null` before that. */
export function seeWhy(pains: number): string | null {
  if (pains < 3) return null;
  const often = pains > 3 ? "It keeps hurting." : "It hurt three times.";
  return `${often} See a physiotherapist.`;
}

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

  const since = !asPlanned && e.stepKg === 0 ? item?.hurtSince : undefined;
  const most = since ? easedMost(history, e, since, t.full) : null;
  const limits: Limits = { cap, light, most };
  const before = setsToLower(t, e, item, limits);
  const lowered = lower(before, t.full, e, limits);
  const isLower = !lowered.every((set, index) => isSame(set, before[index]));

  // When the cap alone gives the same sets or the same heaviest weight, the pain is the reason
  const withCapOnly = lower(before, t.full, e, { cap, light: null, most });
  const isFromPain =
    lowered.every((set, index) => isSame(set, withCapOnly[index])) ||
    (hasOtherKg(before, withCapOnly) &&
      hardest(e, "kg", lowered) === hardest(e, "kg", withCapOnly));
  const from = !isLower ? t.from : isFromPain ? "pain" : "light";
  const sets = cap || light || pains > 0 ? lowered.map(closed) : lowered;

  function why(): string {
    const see = seeWhy(pains);
    if (see) return see;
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
  const { stays: _, ...rest } = t;
  const text = why();
  const stays = text === sameWhy(sets, e);
  return { ...rest, sets, from, why: text, pains, ...(stays && { stays }) };
}

/**
 * If the workout that started at `at` kept the weight only because a muscle was in this state. A pain
 * or a long break can make such a day lighter too, and then its sets are those of `capped`.
 */
export function wasHeld(
  history: LiftDay[],
  e: Capped,
  at: string,
  state: "tired" | "sore" = "tired",
): boolean {
  const before = history.slice(
    0,
    history.findIndex((day) => day.at === at),
  );
  return history.some((day) => {
    if (day.at !== at || day.state !== state || day.pain !== null || !wasLess(day)) return false;
    const full = day.full ?? [];
    const target: TargetView = { sets: full, full, why: "", from: "rule", pains: 0 };
    const { sets } = capped(target, e, before, null, day.date, false);
    return !day.asked?.every((set, index) => isSame(set, sets[index]));
  });
}

/**
 * If a muscle that isn't rested keeps the weight no longer: the last time was held for that, every
 * set was done, it wasn't too hard and nothing hurt. It was before today, so that the weight never
 * goes up twice in one day.
 */
export function mayGoUpTired(history: LiftDay[], e: Capped, today: string): boolean {
  const last = history.findLast(({ sets, pain }) => sets.length > 0 || pain !== null);
  if (!last || last.date >= today || !wasHeld(history, e, last.at)) return false;
  return history.filter(({ at }) => at === last.at).every((day) => day.good && allDone(day));
}

/**
 * If the lift is lighter today because of a long break, or because a lighter day was too hard.
 * `history` has the oldest day first.
 */
export function lightAgain(history: LiftDay[], today: string): LightAgain | null {
  let again: Again | null = null;
  const done = daysUntil(history, today).filter(({ sets }) => sets.length > 0);
  for (const workout of workoutsOf(done)) {
    // A workout from another app shows that the person trains again, and a pain has its own cap
    if (workout.some(({ asked, pain }) => asked === null || pain !== null)) again = null;
    else again = againAfter(workout, again !== null);
  }

  const way = wayBack(history, today);
  // Near the end of the way back, one step under the full target is the lighter one
  if (!way || (again && way.part > ONE_STEP_PART)) return again;
  return { kind: "way", ...way };
}

/** If the exercise was done as planned without pain on `date`, and no limit from a pain was left then. */
export const wasGoodAgain = (history: LiftDay[], e: Capped, date: string, today: string): boolean =>
  isGoodDay(history, date) &&
  painCap(
    history.filter((day) => day.date <= date),
    e,
    today,
  ) === null;

/** If a limit from a pain still stands, or it is lighter after a break or a too hard day. */
export const isHeldBack = (history: LiftDay[], e: Capped, today: string): boolean =>
  painCap(history, e, today) !== null || lightAgain(history, today) !== null;

/** Whether it is light on `day` because the lighter weight of the time before felt too hard. */
export function isAgainTooHard(history: LiftDay[], day: string): boolean {
  const light = lightAgain(history, day);
  return light?.kind === "again" && light.hard;
}

/** If the next one is lighter after this workout. `wasAgain`: this one was, for the same reason. */
function againAfter(workout: [LiftDay, ...LiftDay[]], wasAgain: boolean): Again | null {
  const { hard } = workout[0];
  if (hard) return wasAgain || workout.some(wasLighterForBody) ? { kind: "again", hard } : null;
  // After a day at the full weight the next one wouldn't be "still" lighter
  const isStill = wasAgain && workout.some(wasLighter) && !workout.every(allDone);
  return isStill ? { kind: "again", hard } : null;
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
  if (item?.kind !== "hold" || (!limits.cap && !limits.light)) return sets;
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
  const capReps = cap?.unit === "kg" ? cap.reps : (cap?.most ?? null);
  const mostReps = atMost(limits.most ?? null, capReps) ?? limits.most ?? capReps;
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
function mostKgOf(fullKg: number, e: Capped, { cap, light }: Limits): number | null {
  const capKg = cap?.unit === "kg" ? cap.most : null;
  const lightKg = light && fullKg > 0 ? lightKgOf(e, fullKg, light) : null;
  if (capKg === null || lightKg === null) return capKg ?? lightKg;
  return easier(e, capKg, lightKg);
}

function lightKgOf(e: Capped, fullKg: number, light: LightAgain): number {
  switch (light.kind) {
    case "way":
      return partKg(e, fullKg, light.part);
    case "again":
      return lighterKg(e, fullKg);
  }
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
    case "way":
      if (light.weeksAway !== null)
        return `${help ? "More help" : "Lighter"}, because your last time was ${light.weeksAway} weeks ago.`;
      return light.tooHard
        ? "It was too hard last time, so the weight stays the same today."
        : "On the way back after your break.";
    case "again":
      if (light.hard) return `It was too hard last time, ${todayLighter(e)}`;
      return `Still ${help ? "more help" : "lighter"}, until you finish all sets.`;
  }
}
