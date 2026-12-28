import type { Metric, Muscle } from "../catalog/types";
import type { ExerciseMuscles, OwnExercise } from "../core/routineTypes";

export type NewExercise = { name: string; muscle: Muscle; equipment: string[]; metric: Metric };

const INVISIBLE = /[\s\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}]/gu;

/** True when a person would see nothing of the name. */
export const isEmptyName = (name: string) => !name.replace(INVISIBLE, "");

/** A key is the catalog id or the own id. */
export interface ExerciseServices {
  favorites(): Promise<string[]>;
  setFavorite(key: string, on: boolean): Promise<void>;
  /** Gives the new own id. Throws on an empty name. */
  createOwn(exercise: NewExercise): Promise<string>;
  /** Throws on an empty name. */
  updateOwn(id: string, exercise: NewExercise): Promise<void>;
  removeOwn(id: string): Promise<{ undo: () => Promise<void> }>;
  /** Also a deleted one, which old routines and workouts still name. */
  find(id: string): Promise<OwnExercise | null>;
  /** Also an Undo, which comes when the list is in front already. */
  onOwnChange(listener: () => void): () => void;
  /** By name, without the deleted ones. */
  own(): Promise<OwnExercise[]>;
  /** Null when we don't know them. */
  muscles(key: string): Promise<ExerciseMuscles | null>;
}
