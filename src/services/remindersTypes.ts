import { MUSCLE_NAME } from "../catalog/labels";
import type { Muscle } from "../catalog/types";

/** The muscles that always have a tile and that we remind of. */
export const TRACKED: readonly Muscle[] = [
  "chest",
  "lats",
  "upper-back",
  "front-delts",
  "side-delts",
  "rear-delts",
  "biceps",
  "triceps",
  "abs",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
];

/** "Side delts, calves and abs need more sets", on the card and in the notification. */
export function dueTitle(muscles: Muscle[]): string {
  const names = muscles.map((muscle) => MUSCLE_NAME[muscle].toLowerCase());
  const last = names.pop()!;
  const all = names.length ? `${names.join(", ")} and ${last}` : last;
  return `${all.charAt(0).toUpperCase()}${all.slice(1)} ${names.length || last.endsWith("s") ? "need" : "needs"} more sets`;
}

export const MIN_GOAL = 4;
export const MAX_GOAL = 20;

/** `watched`: the muscles that we remind of. `goal`: sets a week for each muscle. `notification`: whether the phone tells you. */
export type ReminderSettings = { goal: number; notification: boolean; watched: Muscle[] };

export interface ReminderServices {
  /** The three muscles with the fewest sets. Also brings the notification up to date. */
  due(today: string): Promise<{ muscle: Muscle; sets: number }[]>;
  /** Nothing is due before the day `until`. */
  snooze(until: string): Promise<void>;
  /** Asks Android for the permission. Resolves to whether the notification is on now. */
  setNotification(on: boolean): Promise<boolean>;
  read(): Promise<ReminderSettings>;
  setGoal(goal: number): Promise<void>;
  setWatched(watched: Muscle[]): Promise<void>;
}
