/**
 * Calories by 10-calories.md, section 2. Always net, without the energy at rest. Nothing is rounded
 * before `show`.
 */
import type { Entry, PlainEntry } from "./types";

/* net MET at effort 1 to 5. tread is treading water or eggbeater */
const col = (met: number[]) => Object.fromEntries(met.map((v, i) => [i + 1, v]));
export const NET: Record<string, Record<number, number>> = {
  ellip: col([2, 3, 4, 6, 8]),
  row: col([2, 3, 4, 6, 7]),
  bike: col([2, 3, 4, 5.5, 7]),
  climb: col([3, 4.5, 6, 7.5, 8.3]),
  ski: col([2.5, 3.5, 5, 6.5, 8]),
  polo: col([2.5, 4, 6, 7.5, 9]),
  tread: col([2, 2.5, 4, 6.5, 8.8]),
  walk: col([1.5, 2, 3, 4, 5]),
  run: col([5, 5.5, 6.5, 8, 9.5]),
};
const weight = (kg?: number) => (kg !== undefined && kg > 0 ? kg : 70);
const byMet = (met: number | undefined, kg: number | undefined, min: number) =>
  ((met || 0) * weight(kg) * min) / 60;
const byEffort = (machine: string, effort: number | undefined, min: number, kg?: number) =>
  byMet(NET[machine]?.[effort ?? NaN], kg, min);

const onFoot = (
  run: boolean | undefined,
  kmh: number,
  inc: number | undefined,
  min: number,
  kg?: number,
  gripping?: boolean,
) => {
  const v = (kmh * 1000) / 60;
  const g = Math.min(0.15, Math.max(0, (inc || 0) / 100));
  const ml = run ? 0.18 * v + 0.9 * v * g : (0.1 * v + 1.8 * v * g) * (gripping ? 0.75 : 1);
  return ml * weight(kg) * min * 0.005;
};
const rowSplit = (split: number, min: number) => {
  const watts = 2.8 / Math.pow(split / 500, 3);
  return watts >= 30 && watts <= 350 ? (4.3 * watts * min) / 60 : null;
};
/* exercises of the one timer. 10-calories has no value for most: the elliptical column is the low choice (ours) */
const timerColumn = (ex: string | undefined) =>
  ex === "ski-erg"
    ? "ski"
    : ex === "walking"
      ? "walk"
      : /^stair/.test(ex || "")
        ? "climb"
        : "ellip";

/**
 * A log entry (steps cut to what was done), a timer entry, or a routine part with only minutes. A
 * step's speed is km/h, its split seconds per 500 m. `km`: distance outdoors. `gripping`: held the
 * rail.
 */
export function cardio(e: Entry | PlainEntry, kg?: number): number {
  if (e.kind === "timer") return byEffort(timerColumn(e.ex), e.effort || 3, e.sec / 60, kg);
  if (e.kind) return byEffort(e.kind === "stairs" ? "climb" : e.kind, 3, e.done / 60, kg);
  const steps = e.steps || [];
  const known = steps.some((s) => typeof s.speed === "number");
  const average =
    !known && e.km !== undefined && e.km > 0 && e.done > 0 ? e.km / (e.done / 3600) : null;
  return steps.reduce((sum, s) => {
    const min = s.sec / 60;
    if (!s.effort) return sum;
    const machine = s.machine ?? e.machine;
    if (machine === "tread" || machine === "run") {
      const kmh = typeof s.speed === "number" ? s.speed : average;
      return (
        sum +
        (kmh
          ? onFoot(s.run, kmh, average ? 0 : s.inc, min, kg, e.gripping && !s.run)
          : byEffort(s.run ? "run" : "walk", s.effort, min, kg))
      );
    }
    if (machine === "row" && s.split !== undefined && s.split > 30) {
      const kcal = rowSplit(s.split, min);
      if (kcal !== null) return sum + kcal;
    }
    return sum + byEffort(machine, s.effort, min, kg);
  }, 0);
}

const STROKE: Record<string, number> = {
  crawl: 1,
  free: 1,
  back: 1.2,
  fly: 1.2,
  breast: 1.25,
  medley: 1.15,
  kick: 1,
  drill: 1,
  arms: 1,
};
/** `secPer100` is swimming time only. */
export type SwimPart = { meters: number; secPer100?: number; stroke?: string };

export function swim(parts: SwimPart | SwimPart[] | undefined, kg?: number, female?: boolean) {
  const list = ([] as SwimPart[]).concat(parts || []).filter((p) => p.meters > 0);
  const speed = (p: SwimPart) => 100 / (p.secPer100 ?? NaN);
  const fine = (v: number) => v >= 0.3 && v <= 1.7;
  const timed = list.filter((p) => (p.secPer100 ?? 0) > 0);
  const whole =
    timed.reduce((a, p) => a + p.meters, 0) / timed.reduce((a, p) => a + p.meters / speed(p), 0);
  return list.reduce((sum, p) => {
    const v = (p.secPer100 ?? 0) > 0 && fine(speed(p)) ? speed(p) : fine(whole) ? whole : 0.7;
    const kj = Math.max(0.75, 0.7 * Math.exp(1.127 * (v - 1)));
    return (
      sum +
      (p.meters *
        kj *
        (STROKE[p.stroke ?? ""] || 1) *
        (female ? 0.75 : 1) *
        Math.pow(weight(kg) / 75, 0.67)) /
        4.184
    );
  }, 0);
}

/** `min` is the time in the water. Swum meters count as swimming, the other minutes by effort. */
export type PoloGame = {
  min?: number;
  effort?: number;
  eggbeater?: boolean;
  swim?: SwimPart | SwimPart[];
};

export function polo(p: PoloGame, kg?: number, female?: boolean) {
  const parts = ([] as SwimPart[]).concat(p.swim || []);
  const swum = parts.reduce(
    (a, x) =>
      a + ((x.meters || 0) * ((x.secPer100 ?? 0) > 0 ? (x.secPer100 ?? 0) : 100 / 0.7)) / 100 / 60,
    0,
  );
  return (
    swim(parts, kg, female) +
    byEffort(p.eggbeater ? "tread" : "polo", p.effort, Math.max(0, (p.min || 0) - swum), kg)
  );
}

export const lift = (sets: number, min?: number, kg?: number) =>
  Math.min(byMet(2.5, kg, min || 0), (8 * (sets || 0) * weight(kg)) / 75);
/** The number on the screen: rounded down to 10. */
export const show = (kcal: number) => Math.floor(kcal / 10) * 10;
