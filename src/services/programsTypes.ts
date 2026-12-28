import type { ProgramStart } from "../core/programs";
import type { RoutineExercise } from "../core/routineTypes";
import type { BaseTarget } from "../core/targets";

/** The row `program` with the id `<routineId>:<catalogId>` has this value. */
export type { ProgramStart };

export interface ProgramServices {
  /**
   * The lift begins its program from the most that the person can lift for five reps. The routine
   * has to be saved, and it is written too, so that the server gets the new start.
   */
  start(routineId: string, catalogId: string, bestFiveKg: number): Promise<void>;
  /** The full sets of today by the program, before anything about the body. */
  target(routineId: string, e: RoutineExercise): Promise<BaseTarget>;
}
