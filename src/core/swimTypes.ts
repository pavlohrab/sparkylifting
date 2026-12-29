/** What a swim is judged by, and what comes of it. */
import type { SwimLevel } from "./poolParts";
import type { Goal, PoolPart } from "./poolTypes";
import type { Feel } from "./workoutTypes";

/** `last`: the seconds of the last repeat of a speed part. */
export type DonePart = PoolPart & { done: number; ok: boolean; last?: number };
export type SwimResult = {
  feel: Feel | null;
  hurt: string | null;
  metersDone: number;
  longestIn30Days: number;
  level: SwimLevel;
  goal?: Goal;
  poolMeters?: number;
  /** The speed swims in the 7 days before this one. */
  speedSwims?: number;
  /** An earlier swim was as long as speed gets, so what comes after that was said then. */
  wasFull?: boolean;
};
export type NextPool = { parts: PoolPart[]; kind: "up" | "same" | "less"; why: string };
