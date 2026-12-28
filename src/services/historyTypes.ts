import type { Best, Numbers } from "../core/lookingBack";
import type { SetsChange, StrengthLine, WorkoutEntry } from "../core/pastWorkouts";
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

export interface HistoryServices {
  /** `null` when there is none, or when its row can't be read. */
  workout(id: string): Promise<WorkoutRecord | null>;
  /** Of the last `days` days, with `today` as the last one. */
  recentSets(days: number, today: string): Promise<RecentSets[]>;
  /** For each catalog exercise of the last 60 days with `today`. */
  lastSets(today: string): Promise<LastSet[]>;
  /** The workouts of every sport, newest first, 20 on a page. */
  past(pages: number, today: string): Promise<Past>;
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
