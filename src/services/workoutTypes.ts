import type { Routine } from "../core/routineTypes";
import type { Change, DayItem, TargetView } from "../core/targetTypes";

/** A routine as it is today. */
export type DayView = {
  routine: Routine;
  /** One for each exercise, in the order of the routine. */
  items: DayItem[];
  /** What isn't as planned, with the reason. */
  changes: Change[];
  /** By the key of the exercise, also for one that is left out. */
  targets: Record<string, TargetView>;
};

export interface WorkoutServices {
  /**
   * The one way to a target. `asPlanned` has the keys that the person does as planned. For one
   * exercise it gets a routine with only that one. Writes nothing, and throws for a swim.
   */
  prepare(r: Routine, today: string, asPlanned: string[]): Promise<DayView>;
}
