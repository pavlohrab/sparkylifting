/**
 * One week of all sports on one body, ported from our prototype. Lifting counts by sets and the pool
 * by minutes, as cardio. Lifting is never added to the minutes.
 */
import { MUSCLES, type Muscle } from "../catalog/types";

/** Nothing, a little, some, a lot. */
export type Level = 0 | 1 | 2 | 3;
/** One level for each sport, so that a third one finds its place here. */
/** `cardio` and `both`, pool and cardio minutes together, are there with cardio. */
export type Levels = { lift: Level; pool: Level; cardio?: Level; both?: Level };
export type View = "all" | "lift" | "pool" | "cardio";

const ofSets = (sets: number): Level => (!sets ? 0 : sets < 5 ? 1 : sets < 10 ? 2 : 3);
export const ofMinutes = (minutes: number): Level =>
  minutes < 0.3 ? 0 : minutes < 12 ? 1 : minutes < 30 ? 2 : 3;

export function overview(
  sets: Partial<Record<Muscle, number>>,
  minutes: Partial<Record<Muscle, number>>,
  cardio?: Partial<Record<Muscle, number>>,
): Record<Muscle, Levels> {
  return Object.fromEntries(
    MUSCLES.map((muscle) => [
      muscle,
      {
        lift: ofSets(sets[muscle] ?? 0),
        pool: ofMinutes(minutes[muscle] ?? 0),
        ...(cardio && {
          cardio: ofMinutes(cardio[muscle] ?? 0),
          both: ofMinutes((minutes[muscle] ?? 0) + (cardio[muscle] ?? 0)),
        }),
      },
    ]),
  ) as Record<Muscle, Levels>;
}

/** Everything shows the higher one of lifting and of the minutes. */
export const levelIn = (view: View, levels: Levels): Level =>
  view === "all"
    ? (Math.max(levels.lift, levels.both ?? levels.pool) as Level)
    : (levels[view] ?? 0);
