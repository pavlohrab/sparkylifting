/**
 * A finished workout: what was done, how it felt and what the app asked for. What follows from it,
 * such as the next weight, is worked out each time and is never in here.
 */
import type { InjuryArea } from "./body";
import type { BodyState } from "./bodyState";
import type { PoolPart, Sport } from "./poolTypes";
import type { LoggedSet, TargetSet } from "./targetTypes";

export type Feel = "easy" | "ok" | "hard";

/** `setType` is the `set_type` of SparkyFitness, unchanged. The times are ISO times. */
export type DoneSet = LoggedSet & {
  meters: number | null;
  setType: string | null;
  restSeconds: number | null;
  rir: number | null;
  rpe: number | null;
  startedAt: string | null;
  completedAt: string | null;
};

/**
 * `after` is how many working sets were done when it hurt. With 0, `bar` has the sets that hurt: those
 * that were open at that moment, or the ones that were done and are no longer in the workout.
 */
export type PainSaid = { after: number; bar: TargetSet[] };

export type PoolDose = Pick<PoolPart, "meters" | "seconds" | "reps" | "restSeconds" | "intensity">;

export type DoneExercise = {
  entryId: string;
  /** The id in the catalog, or the id of an own exercise. */
  key: string;
  name: string;
  supersetGroup: number | null;
  pain: PainSaid | null;
  /** The body at the start or at the finish, the stronger of the two. */
  state: BodyState;
  program: boolean;
  /** How many sets the routine has. */
  planned: number;
  /** How many sets the workout had, only when some were added. It is for what is said alone. */
  had?: number;
  /** How many of them the lighter workout of the week left out. Those weren't asked for. */
  left?: number;
  /** How many of them weren’t in the workout at the end: removed, or left out of a repeat. */
  removed?: number;
  /** The routine has this exercise twice, and one of the two has no set of this workout. */
  otherSkipped?: boolean;
  /** The sets that were shown at the start. `null` for a workout from outside the app. */
  asked: TargetSet[] | null;
  /** The sets before anything about that day changed them. `null` as for `asked`. */
  full: TargetSet[] | null;
  /**
   * For a throw in the pool, its throwing step, or null when it wasn't one of the five steps. A throw
   * without this field counts for nothing.
   */
  step?: 1 | 2 | 3 | 4 | 5 | null;
  /** A part in the pool without sets keeps its dose, so that it can be filled in later. */
  dose?: PoolDose;
  /** A part in the pool: the time of all its sets together, where the person said it. */
  seconds?: number;
  /** A speed part: the seconds of its last repeat, where the person said it. */
  last?: number;
  /** Only finished sets. It is empty when the exercise hurt, or a part in the pool was skipped. */
  sets: DoneSet[];
};

export type WorkoutRecord = {
  /** The calories of a swim. One from before we counted them has none. */
  kcal?: number;
  id: string;
  /** The local day it began, such as `2026-12-27`. */
  date: string;
  startedAt: string;
  finishedAt: string;
  /**
   * When it was saved, where the person said at Finish that it ended earlier. A pain that was said
   * between the two belongs to this workout.
   */
  savedAt?: string;
  name: string;
  sport: Sport;
  routineId: string | null;
  feel: Feel | null;
  /** Something hurt, and no exercise was named. */
  pain: boolean;
  /** A swim that was shorter than its routine, on the way back after a long break. */
  eased?: true;
  exercises: DoneExercise[];
  /** The pool of a swim, so that its lengths can be said. One from before we kept it has none. */
  poolMeters?: number;
  /** Brought in from a file of Hevy. */
  from?: "hevy";
};

/** What the person says at Finish. `null` is for a question without an answer. */
export type FinishAnswers = {
  feel: Feel | null;
  /** More than one exercise can hurt. Without a `key` it is about the whole workout. */
  hurt: "no" | { key: string | null; area: InjuryArea }[] | null;
  /** The keys of the exercises to do with the same sets next time. */
  repeat: string[];
  /** How long it took, when the person corrected the clock. Only a pool training has it. */
  minutes?: number;
};
