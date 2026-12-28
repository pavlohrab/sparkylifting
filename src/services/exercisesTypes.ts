import type { Metric, Muscle } from "../catalog/types";
import type { ExerciseMuscles, OwnExercise } from "../core/routineTypes";

export type NewExercise = { name: string; muscle: Muscle; equipment: string[]; metric: Metric };

/** A key is the catalog id or the own id. */
export interface ExerciseServices {
  favorites(): Promise<string[]>;
  setFavorite(key: string, on: boolean): Promise<void>;
  /** Gives the new own id. Throws on an empty name. */
  createOwn(exercise: NewExercise): Promise<string>;
  /** By name. */
  own(): Promise<OwnExercise[]>;
  /** Null when we don't know them. */
  muscles(key: string): Promise<ExerciseMuscles | null>;
}
