import type { HevyWorkout } from "../core/hevyCsv";
import type { HevyPlan } from "../core/hevyImport";

export type HevyPreview = HevyPlan & { file: HevyWorkout[] };

export type HevyServices = {
  /** Opens the list of files. Null when none was chosen. */
  pick(): Promise<{ workouts: HevyWorkout[] } | { problem: string } | null>;
  /** What the file would bring in. Saves nothing. */
  look(file: HevyWorkout[]): Promise<HevyPreview>;
  /** `routines` are the names of those to make. */
  bring(preview: HevyPreview, routines: string[]): Promise<{ undo(): Promise<void> }>;
};
