import * as SQLite from 'expo-sqlite';
import { addLog } from '../../log';
import type { Db, SqlParam } from './db';
import { openStore } from './openStore';
import type { LocalStore } from './storeTypes';

// The database file on the phone.
const FILE_NAME = 'sparkylifting.db';

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/offline/db.ts
// Copyright and license: see LICENSE. Changes: Db, names and comments,
// the turns of the writes moved to openStore. Up to the end of wrapDatabase.
type Runner = Pick<
  SQLite.SQLiteDatabase,
  'execAsync' | 'runAsync' | 'getAllAsync' | 'getFirstAsync'
>;

function wrapRunner(
  runner: Runner,
  transaction: Db['transaction']
): Db {
  return {
    exec: (sql) => runner.execAsync(sql),
    run: async (sql, params: SqlParam[] = []) => {
      const { changes } = await runner.runAsync(sql, params);
      return { changes };
    },
    all: <T>(sql: string, params: SqlParam[] = []) =>
      runner.getAllAsync<T>(sql, params),
    first: <T>(sql: string, params: SqlParam[] = []) =>
      runner.getFirstAsync<T>(sql, params),
    transaction,
  };
}

/** The turns of the writes are in `openStore`. */
function wrapDatabase(database: SQLite.SQLiteDatabase): Db {
  return wrapRunner(
    database,
    async <T>(task: (tx: Db) => Promise<T>) => {
      let result: T | undefined;
      // Exclusive, so a statement from outside can't slip into the transaction.
      await database.withExclusiveTransactionAsync(async (txn) => {
        const tx: Db = wrapRunner(txn, (inner) => inner(tx));
        result = await task(tx);
      });
      return result as T;
    }
  );
}

let opening: Promise<LocalStore> | null = null;

/** Our file, opened once for each start of the app. */
export function openFile(): Promise<LocalStore> {
  opening ??= (async () => {
    const database = await SQLite.openDatabaseAsync(FILE_NAME);
    await database.execAsync('PRAGMA journal_mode = WAL');
    return openStore(wrapDatabase(database));
  })().catch((error: unknown) => {
    // The next call tries again.
    opening = null;
    addLog(`[Lifting] Could not open ${FILE_NAME}: ${error}`, 'ERROR');
    throw error;
  });
  return opening;
}
