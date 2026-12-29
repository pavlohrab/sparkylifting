/**
 * The sets of an exercise, as they were done and as they are planned.
 */
import type { Muscle } from "../catalog/types";
import type { RoutineExercise } from "./routineTypes";

/** kg 0: no weight */
export type LoggedSet = {
  kg: number;
  reps: number | null;
  seconds: number | null;
  warmup: boolean;
};

/** `orMore`: the last set of a program, where you do as many reps as you can. */
export type TargetSet = Omit<LoggedSet, "warmup"> & { orMore?: true };

/** What an exercise needs to have to be checked against the body. */
export type Lift = Pick<RoutineExercise, "catalogId" | "muscles"> & { ownId?: string | null };

/** What today does with one exercise of a routine. */
export type DayItem = {
  /** The catalog id or the own id. */
  key: string;
  kind: "planned" | "out" | "light" | "hold";
  /** The muscle that decided. */
  muscle: Muscle | null;
  why: string;
  /** The start of `why` for a lighter day, such as "This also works your left shoulder". */
  because: string | null;
  /** Without a weight: when what it loads began to hurt. Its reps or seconds go down from then. */
  hurtSince?: string;
  /** What to do today, only for a lighter weight. */
  sets: TargetSet[] | null;
  /** The question before Do as planned, only for something left out because of an injury. */
  ask: string | null;
};

/** An exercise that isn't as planned today. */
export type Change = { key: string; name: string; kind: "out" | "light" | "hold"; why: string };

/** What a person sees for one exercise today, and why. */
export type TargetView = {
  sets: TargetSet[];
  /** The target before anything about today. */
  full: TargetSet[];
  why: string;
  /** `light`: after a long break, or after a lighter day that was too hard. */
  from: "rule" | "hold" | "day" | "program" | "timed" | "pain" | "light";
  /** How many times in a row this exercise hurt. */
  pains: number;
  /** It hurt last time and nothing could get lighter, so its `why` says what to do. */
  stays?: true;
  /** A guess for a first time: the name of the exercise it comes from. */
  first?: string;
  /** How many sets a workout with fewer sets left out. */
  left?: number;
};
