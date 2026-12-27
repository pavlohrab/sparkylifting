// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/__tests__/helpers/offlineTestDb.ts
// Copyright and license: see LICENSE. Changes: the imports, Db, no createTestDb.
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
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (path: string) => NodeDatabase;
};

/** An empty in-memory database behind the app's `Db` interface. */
export function createRawTestDb(): Db & { close(): void } {
  const database = new DatabaseSync(":memory:");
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
