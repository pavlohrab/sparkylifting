import type { AnyRoutine, Routine } from "../core/routineTypes";

export interface RoutineServices<R extends AnyRoutine = Routine> {
  /** By name. */
  list(): Promise<R[]>;
  /** Creates or replaces the routine with this id, and forgets the draft of it. */
  save(routine: R): Promise<void>;
  /**
   * Its draft goes too, and `undo` brings both back. Does nothing when the routine isn't there, and
   * neither does its `undo`.
   */
  remove(id: string): Promise<{ undo(): Promise<void> }>;
  /** The routines with unsaved changes, one of each id. The one that changed last comes first. */
  drafts(): Promise<R[]>;
  /** Creates or replaces the draft with this id. */
  keepDraft(routine: R): Promise<void>;
  /** Does nothing when there is none. */
  dropDraft(id: string): Promise<void>;
  /** Calls it after every change here, an Undo too, until the function that it returns is called. */
  onChange(listener: () => void): () => void;
}
