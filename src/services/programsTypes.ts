import type { ProgramStart } from "../core/programs";
import type { RoutineExercise } from "../core/routineTypes";
import type { BaseTarget } from "../core/targets";
import type { WorkoutRecord } from "../core/workoutTypes";

/** The row `program` with the id `<routineId>:<catalogId>` has this value. */
export type { ProgramStart };

export interface ProgramServices {
  /**
   * The lift begins its program from the most that the person can lift for five reps. The routine
   * has to be saved, and it is written too, so that the server gets the new start.
   */
  start(routineId: string, catalogId: string, bestFiveKg: number): Promise<void>;
  /** Whether the lift has a start. A copy of a routine and a routine from a file have none. */
  started(routineId: string, catalogId: string): Promise<boolean>;
  /**
   * The full sets of today by the program, before anything about the body. `workouts` are the
   * finished ones, so that a day with several program lifts reads them once.
   */
  target(routineId: string, e: RoutineExercise, workouts?: WorkoutRecord[]): Promise<BaseTarget>;
}
