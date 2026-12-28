import * as SQLite from "expo-sqlite";
import { addLog } from "../../log";
import type { Db, SqlParam } from "./db";
import { openStore } from "./openStore";
import type { LocalStore } from "./storeTypes";

// The database file on the phone.
const FILE_NAME = "sparkylifting.db";

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/offline/db.ts
// Copyright and license: see LICENSE. Changes: Db, names and comments,
// the turns of the writes moved to openStore. Up to the end of wrapDatabase.
type Runner = Pick<
  SQLite.SQLiteDatabase,
  "execAsync" | "runAsync" | "getAllAsync" | "getFirstAsync"
>;

function wrapRunner(runner: Runner, transaction: Db["transaction"]): Db {
  return {
    exec: (sql) => runner.execAsync(sql),
    run: async (sql, params: SqlParam[] = []) => {
      const { changes } = await runner.runAsync(sql, params);
      return { changes };
    },
    all: <T>(sql: string, params: SqlParam[] = []) => runner.getAllAsync<T>(sql, params),
    first: <T>(sql: string, params: SqlParam[] = []) => runner.getFirstAsync<T>(sql, params),
    transaction,
  };
}

/** The turns of the writes are in `openStore`. */
function wrapDatabase(database: SQLite.SQLiteDatabase): Db {
  return wrapRunner(database, async <T>(task: (tx: Db) => Promise<T>) => {
    let result: T | undefined;
    // Exclusive, so a statement from outside can't slip into the transaction.
    await database.withExclusiveTransactionAsync(async (txn) => {
      const tx: Db = wrapRunner(txn, (inner) => inner(tx));
      result = await task(tx);
    });
    return result as T;
  });
}

let database: Promise<Db> | null = null;
let opening: Promise<LocalStore> | null = null;

/** What the store writes on. Its writes and those of the store take turns. */
export function openDb(): Promise<Db> {
  database ??= (async () => {
    const opened = await SQLite.openDatabaseAsync(FILE_NAME);
    await opened.execAsync("PRAGMA journal_mode = WAL");
    return wrapDatabase(opened);
  })();
  return database;
}

/**
 * Our file, opened once for each start of the app. `again` gives a new store on the same file, for
 * when a copy has replaced everything in it.
 */
export function openFile(again = false): Promise<LocalStore> {
  if (again) opening = null;
  opening ??= openDb()
    .then((db) => openStore(db))
    .catch((error: unknown) => {
      // The next call tries again.
      opening = null;
      database = null;
      addLog(`[Lifting] Could not open ${FILE_NAME}: ${error}`, "ERROR");
      throw error;
    });
  return opening;
}
