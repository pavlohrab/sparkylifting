import type { SqlParam } from "../src/services/store/db";
import { createRawTestDb } from "./helpers/testDb";

const mockOpen = jest.fn();
jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: (...args: unknown[]) => mockOpen(...args),
}));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));

/** What expo-sqlite gives, on Node's SQLite. A second writer is refused. */
function expoDatabase() {
  const db = createRawTestDb();
  let writing = false;
  const alone = async <T>(work: () => Promise<T>): Promise<T> => {
    if (writing) throw new Error("database is locked");
    writing = true;
    try {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return await work();
    } finally {
      writing = false;
    }
  };
  const calls = {
    execAsync: jest.fn((sql: string) => db.exec(sql)),
    runAsync: (sql: string, params: SqlParam[]) => db.run(sql, params),
    getAllAsync: (sql: string, params: SqlParam[]) => db.all(sql, params),
    getFirstAsync: (sql: string, params: SqlParam[]) => db.first(sql, params),
  };
  return {
    ...calls,
    runAsync: (sql: string, params: SqlParam[]) => alone(() => db.run(sql, params)),
    withExclusiveTransactionAsync: jest.fn((task: (txn: typeof calls) => Promise<void>) =>
      alone(() => db.transaction(() => task(calls))),
    ),
  };
}

/** The module as a new start of the app loads it. */
function startApp() {
  jest.resetModules();
  return require("../src/services/store/openFile") as typeof import("../src/services/store/openFile");
}

beforeEach(() => mockOpen.mockReset());

it("opens our own file in WAL mode", async () => {
  const database = expoDatabase();
  mockOpen.mockResolvedValue(database);
  await startApp().openFile();
  expect(mockOpen.mock.calls).toEqual([["sparkylifting.db"]]);
  expect(database.execAsync.mock.calls[0]).toEqual(["PRAGMA journal_mode = WAL"]);
});

it("opens it once for two calls", async () => {
  mockOpen.mockResolvedValue(expoDatabase());
  const { openFile } = startApp();
  const [first, second] = await Promise.all([openFile(), openFile()]);
  expect(second).toBe(first);
  expect(await openFile()).toBe(first);
  expect(mockOpen).toHaveBeenCalledTimes(1);
});

it("opens it again after an opening that failed", async () => {
  mockOpen.mockRejectedValueOnce(new Error("unable to open"));
  mockOpen.mockResolvedValue(expoDatabase());
  const { openFile } = startApp();
  await expect(openFile()).rejects.toThrow("unable to open");
  const store = await openFile();
  expect(await store.rows()).toEqual([]);
  expect(mockOpen).toHaveBeenCalledTimes(2);
});

it("opens it again when the table could not be made", async () => {
  const broken = expoDatabase();
  broken.execAsync.mockRejectedValue(new Error("disk is full"));
  mockOpen.mockResolvedValueOnce(broken);
  mockOpen.mockResolvedValue(expoDatabase());
  const { openFile } = startApp();
  await expect(openFile()).rejects.toThrow("disk is full");
  expect(await (await openFile()).rows()).toEqual([]);
});

it("keeps all writes made at the same moment, each in an exclusive transaction", async () => {
  const database = expoDatabase();
  mockOpen.mockResolvedValue(database);
  const store = await startApp().openFile();
  database.withExclusiveTransactionAsync.mockClear();
  const wrote = await Promise.all(
    [1, 2, 3].map((value) => store.write([{ kind: "workout", id: String(value), value }])),
  );
  expect(wrote).toEqual([true, true, true]);
  expect(await store.list("workout")).toEqual([1, 2, 3]);
  expect(await store.get("workout", "2")).toBe(2);
  expect(database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(3);
});

it("takes a write back that does not fit", async () => {
  mockOpen.mockResolvedValue(expoDatabase());
  const store = await startApp().openFile();
  expect(
    await store.write([
      { kind: "workout", id: "a", value: 1 },
      { kind: "workout", id: "b", value: 2, ifChange: 3 },
    ]),
  ).toBe(false);
  expect(await store.rows()).toEqual([]);
});

it("gives a new store on the same file when it is opened again", async () => {
  mockOpen.mockResolvedValue(expoDatabase());
  const { openDb, openFile } = startApp();
  const first = await openFile();
  await first.write([{ kind: "routine", id: "a", value: 1 }]);
  const db = await openDb();
  const again = await openFile(true);
  expect(again).not.toBe(first);
  expect(await again.list("routine")).toEqual([1]);
  expect(await openFile()).toBe(again);
  expect(await openDb()).toBe(db);
  expect(mockOpen).toHaveBeenCalledTimes(1);
});
