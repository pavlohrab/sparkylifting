import type { Routine } from "../core/routineTypes";

export interface RoutineServices {
  /** By name. */
  list(): Promise<Routine[]>;
  /** Creates or replaces the routine with this id, and forgets the draft of it. */
  save(routine: Routine): Promise<void>;
  /** Does nothing when it isn't there, and neither does its `undo`. */
  remove(id: string): Promise<{ undo(): Promise<void> }>;
  /** The one routine that is being edited. */
  draft(): Promise<Routine | null>;
  /** `null` forgets the draft. */
  keepDraft(routine: Routine | null): Promise<void>;
}
