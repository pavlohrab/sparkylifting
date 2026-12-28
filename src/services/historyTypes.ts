import type { LastSet } from "../core/planGuide";
import type { ExerciseMuscles } from "../core/routineTypes";

/** One exercise of a workout. `sets` leaves out the warm-ups. */
export type RecentSets = {
  key: string;
  muscles: ExerciseMuscles | null;
  date: string;
  sets: number;
};

export interface HistoryServices {
  /** Of the last `days` days, with `today` as the last one. */
  recentSets(days: number, today: string): Promise<RecentSets[]>;
  /** For each catalog exercise of the last 60 days with `today`. */
  lastSets(today: string): Promise<LastSet[]>;
}
