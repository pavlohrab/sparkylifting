/** Rounding and the ladder of minutes. */
import { at } from "../at";

export const LADDER: readonly number[] = [
  10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 33, 36, 39, 42, 46, 50, 55, 60,
];
/** The step of the ladder at or below `m` minutes. */
export const down = (m: number) => [...LADDER].reverse().find((x) => x <= m + 1e-9) || 10;
/** One digit after the point. */
export const r1 = (v: number) => Math.round(v * 10) / 10;
/** Half goes up, also when a float falls just short of it. */
export const up = (v: number) => Math.floor(v + 0.5 + 1e-9);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const last = <T>(list: readonly T[]) => at(list, list.length - 1);
