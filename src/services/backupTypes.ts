import type { Backup } from "./store/backup";

export type { Backup };

export interface BackupServices {
  /** Opens the share sheet with one file. */
  save(): Promise<void>;
  /** `null` when nothing was chosen. Changes nothing on the phone. */
  pick(): Promise<Backup | { problem: "broken" | "newer" } | null>;
  /** Replaces everything, and then the app opens the store again, also after an error. */
  bringBack(backup: Backup): Promise<void>;
}
