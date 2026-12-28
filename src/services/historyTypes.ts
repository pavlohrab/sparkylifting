import type { LastSet } from "../core/planGuide";
import type { ExerciseMuscles } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";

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
  /** By the key of the exercise, the most kg done for five reps or more in the last 6 weeks. */
  bestOfFive(today: string): Promise<Record<string, number>>;
}
