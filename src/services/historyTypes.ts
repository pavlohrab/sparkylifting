import type { Best, Numbers } from "../core/lookingBack";
import type { Lifted, MuscleRow } from "../core/muscleStrength";
import type { SetsChange, WorkoutEntry } from "../core/pastWorkouts";
import type { Muscle } from "../catalog/types";
import type { SavedPart } from "../core/pastSwims";
import type { DonePart } from "../core/swim";
import type { LastSet } from "../core/planGuide";
import type { ExerciseMuscles } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";

export type { Best, Numbers, SetsChange, WorkoutEntry };

/** What Strength shows. `lifted`: a set was ever done. `bests` are those of this month. */
export type Strength = { rows: MuscleRow[]; others: Lifted[]; lifted: boolean; bests: Best[] };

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
  swims: (DonePart & { hard?: boolean })[];
  /** The weighted minutes of its cardio for each muscle. There with any cardio, also before. */
  cardio?: Partial<Record<Muscle, number>>;
  /** There is a swim, in this week or before it. */
  swam: boolean;
  /** There is a lift with a done exercise, in this week or before it. */
  lifted: boolean;
  /** There is no workout yet. */
  first: boolean;
};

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
  past(pages: number, today: string): Promise<Past>;
  /** As `change`, with parts of `savedParts` that have other rows or another time. */
  changeSwim(sessionId: string, parts: SavedPart[]): Promise<{ undo(): Promise<void> }>;
  onDay(date: string): Promise<WorkoutEntry[]>;
  strength(today: string): Promise<Strength>;
  /**
   * Replaces the sets of the named exercises and leaves the others. Throws when no set would be
   * left, with a message for the person.
   */
  change(sessionId: string, exercises: SetsChange[]): Promise<{ undo(): Promise<void> }>;
  /** By the key of the exercise, the most kg done for five reps or more in the last 6 weeks. */
  bestOfFive(today: string): Promise<Record<string, number>>;
}
