// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/offline/types.ts
// Copyright and license: see LICENSE. Changes: only this part, OfflineDb is now Db.
/** A value SQLite can bind. */
export type SqlParam = string | number | null;

/**
 * The small part of a SQLite connection the store uses. The app runs
 * it on expo-sqlite; tests run the same SQL on an in-memory database.
 */
export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  first<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
  /** Runs `task` in one transaction; a throw rolls everything back. */
  transaction<T>(task: (tx: Db) => Promise<T>): Promise<T>;
}
