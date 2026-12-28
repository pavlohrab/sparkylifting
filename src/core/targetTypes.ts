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

/** `orMore`: the last set of a program, where you do as many reps as you can. */
export type TargetSet = Omit<LoggedSet, "warmup"> & { orMore?: true };
