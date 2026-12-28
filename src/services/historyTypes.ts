import type { Best, Numbers } from "../core/lookingBack";
import type { SetsChange, StrengthLine, WorkoutEntry } from "../core/pastWorkouts";
import type { DonePart } from "../core/swim";
import type { LastSet } from "../core/planGuide";
import type { ExerciseMuscles } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";

export type { Best, Numbers, SetsChange, StrengthLine, WorkoutEntry };

/** What the list of workouts shows. */
export type Past = {
  entries: WorkoutEntry[];
  more: boolean;
  /** The days with a workout of this week and the seven before it. */
  days: string[];
  numbers: Numbers;
};

/** One exercise of a workout. `sets` leaves out the warm-ups. */
export type RecentSets = {
  key: string;
  muscles: ExerciseMuscles | null;
  date: string;
  sets: number;
};

/** What Progress draws of a week. */
export type Week = {
  sets: RecentSets[];
  /** The done parts of its swims. */
  swims: DonePart[];
  /** There is a swim, in this week or before it. */
  swam: boolean;
  /** There is no workout yet. */
  first: boolean;
};

/** `parts` are the done ones. `hard`: it was said to be too hard. */
export type PastSwim = { sessionId: string; date: string; parts: DonePart[]; hard: boolean };

export interface HistoryServices {
  /** `null` when there is none, or when its row can't be read. */
  workout(id: string): Promise<WorkoutRecord | null>;
  /** Of the last `days` days, with `today` as the last one. */
  recentSets(days: number, today: string): Promise<RecentSets[]>;
  /** Of the last `days` days with `today`, from one read of the log. */
  week(days: number, today: string): Promise<Week>;
  /** For each catalog exercise of the last 60 days with `today`. */
  lastSets(today: string): Promise<LastSet[]>;
  /** The workouts of every sport, newest first, 20 on a page. */
  /** With `swims`, only those of swimming and water polo. */
  past(pages: number, today: string, swims?: boolean): Promise<Past>;
  /** The swims from the day `from` on. */
  pool(from: string): Promise<PastSwim[]>;
  /** As `change`, with the parts of `pool` in the same order and other `done` and `meters`. */
  changeSwim(sessionId: string, parts: DonePart[]): Promise<{ undo(): Promise<void> }>;
  onDay(date: string): Promise<WorkoutEntry[]>;
  strength(today: string): Promise<{ lines: StrengthLine[]; bests: Best[] }>;
  /**
   * Replaces the sets of the named exercises and leaves the others. Throws when no set would be
   * left, with a message for the person.
   */
  change(sessionId: string, exercises: SetsChange[]): Promise<{ undo(): Promise<void> }>;
  /** By the key of the exercise, the most kg done for five reps or more in the last 6 weeks. */
  bestOfFive(today: string): Promise<Record<string, number>>;
}
