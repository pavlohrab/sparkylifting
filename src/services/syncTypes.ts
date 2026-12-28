export type SyncStatus = {
  /**
   * Of the workouts. off: not connected. paused: it is tried again later. key: the server refuses
   * the key. readonly: the key can read and not save.
   */
  state: "off" | "done" | "running" | "paused" | "key" | "readonly";
  /** The workouts that don't wait to be sent. 0 when off. */
  sent: number;
  /** All workouts on the phone, also when off. */
  total: number;
};

export interface SyncServices {
  /** The person asks for a run, which also starts during a workout. Never fails. */
  now(): Promise<void>;
  /** The same object until something changes. */
  status(): SyncStatus;
  /** Returns how to stop listening. */
  onChange(f: () => void): () => void;
}
