/**
 * The sets of an exercise, as they were done and as they are planned.
 */

/** kg 0: no weight */
export type LoggedSet = {
  kg: number;
  reps: number | null;
  seconds: number | null;
  warmup: boolean;
};

export type TargetSet = Omit<LoggedSet, "warmup">;
