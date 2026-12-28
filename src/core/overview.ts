/**
 * One week of all sports on one body, ported from our prototype. Lifting counts by sets and the pool
 * by minutes. They are never added up.
 */
import { MUSCLES, type Muscle } from "../catalog/types";

/** Nothing, a little, some, a lot. */
export type Level = 0 | 1 | 2 | 3;
/** One level for each sport, so that a third one finds its place here. */
export type Levels = { lift: Level; pool: Level };
export type View = "all" | keyof Levels;

const ofSets = (sets: number): Level => (!sets ? 0 : sets < 5 ? 1 : sets < 10 ? 2 : 3);
const ofMinutes = (minutes: number): Level =>
  minutes < 0.3 ? 0 : minutes < 12 ? 1 : minutes < 30 ? 2 : 3;

export function overview(
  sets: Partial<Record<Muscle, number>>,
  minutes: Partial<Record<Muscle, number>>,
): Record<Muscle, Levels> {
  return Object.fromEntries(
    MUSCLES.map((muscle) => [
      muscle,
      { lift: ofSets(sets[muscle] ?? 0), pool: ofMinutes(minutes[muscle] ?? 0) },
    ]),
  ) as Record<Muscle, Levels>;
}

/** All sports show the highest one. */
export const levelIn = (view: View, levels: Levels): Level =>
  view === "all" ? (Math.max(...Object.values(levels)) as Level) : levels[view];
