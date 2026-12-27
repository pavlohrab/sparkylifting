// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/__tests__/helpers/offlineTestDb.ts
// Copyright and license: see LICENSE. Changes: the imports, Db, the path, no createTestDb,
// createFileTestDb.
import type { Db, SqlParam } from "../../src/services/store/db";

interface NodeStatement {
  run(...params: SqlParam[]): { changes: number | bigint };
  all(...params: SqlParam[]): unknown[];
  get(...params: SqlParam[]): unknown;
}

interface NodeDatabase {
  exec(sql: string): void;
  prepare(sql: string): NodeStatement;
  close(): void;
}

// Node's built-in SQLite runs the same SQL the app runs on expo-sqlite, so
// the tests exercise real statements instead of a hand-written fake.
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (path: string) => NodeDatabase;
};

/** A database behind the app's `Db` interface, empty and in memory without a `path`. */
export function createRawTestDb(path = ":memory:"): Db & { close(): void } {
  const database = new DatabaseSync(path);
  let depth = 0;
  const db: Db & { close(): void } = {
    exec: async (sql) => {
      database.exec(sql);
    },
    run: async (sql, params = []) => ({
      changes: Number(database.prepare(sql).run(...params).changes),
    }),
    all: async <T>(sql: string, params: SqlParam[] = []) =>
      database.prepare(sql).all(...params) as T[],
    first: async <T>(sql: string, params: SqlParam[] = []) =>
      (database.prepare(sql).get(...params) as T | undefined) ?? null,
    transaction: async (task) => {
      if (depth > 0) return task(db);
      depth += 1;
      database.exec("BEGIN");
      try {
        const result = await task(db);
        database.exec("COMMIT");
        return result;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      } finally {
        depth -= 1;
      }
    },
    close: () => database.close(),
  };
  return db;
}

/**
 * A real file in WAL mode. Each transaction opens and closes a connection of its
 * own, as `withExclusiveTransactionAsync` of expo-sqlite does.
 */
export async function createFileTestDb(path: string): Promise<Db & { close(): void }> {
  const db = createRawTestDb(path);
  await db.exec("PRAGMA journal_mode = WAL");
  return {
    ...db,
    transaction: async (task) => {
      const own = createRawTestDb(path);
      try {
        return await own.transaction(task);
      } finally {
        own.close();
      }
    },
  };
}
