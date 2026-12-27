import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addLog } from "../src/log";
import type { Db } from "../src/services/store/db";
import { openStore, StoreTooNewError } from "../src/services/store/openStore";
import { STEPS } from "../src/services/store/steps";
import type { Steps } from "../src/services/store/steps";
import type { LinkChange, Row } from "../src/services/store/storeTypes";
import shapeCounts from "./fixtures/shape-counts.json";
import v1 from "./fixtures/store-v1.json";
import { createFileTestDb, createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const old = v1 as { rows: Row[]; links: LinkChange[] };

const addNote = (value: unknown) => ({ ...(value as object), note: "" });
const V2: Steps = { sql: [...STEPS.sql, []], shapes: { workout: [addNote] } };

/** Cannot read the workout of January 7. */
const PICKY: Steps = {
  ...V2,
  shapes: {
    workout: [
      (value) => {
        const { day } = value as { day: string };
        if (day === "2026-01-07") throw new Error(`secret ${day}`);
        return addNote(value);
      },
    ],
  },
};

let db: ReturnType<typeof createRawTestDb>;

beforeEach(() => {
  jest.mocked(addLog).mockClear();
  db = createRawTestDb();
});
afterEach(() => db.close());

const setVersion = (version: number) => db.exec(`PRAGMA user_version = ${version}`);

async function insertRow({ kind, id, value, shape, change }: Row) {
  await db.run("INSERT INTO store_rows (kind, id, value, shape, change) VALUES (?, ?, ?, ?, ?)", [
    kind,
    id,
    value === null ? null : JSON.stringify(value),
    shape,
    change,
  ]);
}

async function fillV1() {
  for (const sql of STEPS.sql[0]!) await db.exec(sql);
  for (const row of old.rows) await insertRow(row);
  for (const { account, kind, id, link } of old.links) {
    await db.run(
      `INSERT INTO store_links
         (account, kind, id, server_id, state, sent_change, revision, original)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        account,
        kind,
        id,
        link!.serverId,
        link!.state,
        link!.sentChange,
        link!.revision,
        JSON.stringify(link!.original),
      ],
    );
  }
  await setVersion(1);
}

/** All that is in the file. */
async function dump(from: Db = db) {
  const tables = await from.all<{ name: string; sql: string }>(
    "SELECT name, sql FROM sqlite_master ORDER BY name",
  );
  const has = (name: string) => tables.some((table) => table.name === name);
  return {
    version: (await from.first<{ user_version: number }>("PRAGMA user_version"))?.user_version,
    tables,
    rows: has("store_rows") ? await from.all("SELECT * FROM store_rows ORDER BY kind, id") : [],
    links: has("store_links") ? await from.all("SELECT * FROM store_links ORDER BY id") : [],
  };
}

const textOf = async (id: string) =>
  (await db.first<{ value: string }>("SELECT value FROM store_rows WHERE id = ?", [id]))?.value;

describe("the version of the file", () => {
  it("of a new file is 1, with both tables", async () => {
    await openStore(db);
    const { version, tables } = await dump();
    expect(version).toBe(1);
    expect(tables.map(({ name }) => name)).toEqual(
      expect.arrayContaining(["store_links", "store_links_server", "store_rows"]),
    );
  });

  it("goes from 1 to 2, and a new shape leaves every change as it is", async () => {
    await fillV1();
    const { links } = await dump();
    const store = await openStore(db, V2);

    expect(await store.rows()).toEqual(
      old.rows.map((row) => {
        if (row.kind !== "workout") return row;
        return { ...row, shape: 2, value: row.deleted ? null : addNote(row.value) };
      }),
    );
    expect(await store.links()).toEqual(old.links);
    expect(await store.unreadable()).toEqual([]);
    expect(await dump()).toMatchObject({ version: 2, links });
    expect(await store.waiting("ann", "routine")).toMatchObject([{ id: "routine-b" }]);
  });

  it("changes nothing at a second open", async () => {
    await fillV1();
    await openStore(db, V2);
    const before = await dump();
    await openStore(db, V2);
    expect(await dump()).toEqual(before);
  });

  it("runs every function that a new or an old row still needs", async () => {
    await fillV1();
    const second = await openStore(db, V2);
    const value = { day: "2026-01-09", sets: [], note: "Easy" };
    await second.write([{ kind: "workout", id: "workout-c", value }]);
    const add = (key: string) => (value: unknown) => ({ ...(value as object), [key]: true });
    const store = await openStore(db, {
      sql: [...V2.sql, [], []],
      shapes: { workout: [addNote, add("three"), add("four")], routine: [add("two")] },
    });
    expect(await store.row("workout", "workout-c")).toMatchObject({
      value: { ...value, three: true, four: true },
      shape: 4,
    });
    expect(await store.row("routine", "routine-b")).toMatchObject({
      value: { name: "Pull", two: true },
      shape: 2,
    });
    expect(await dump()).toMatchObject({ version: 4 });
  });

  it("stays when a step fails, with all rows", async () => {
    await fillV1();
    const before = await dump();
    await expect(
      openStore(db, { ...V2, sql: [...STEPS.sql, ["ALTER TABLE nothing ADD x"]] }),
    ).rejects.toThrow("nothing");
    expect(await dump()).toEqual(before);

    const store = await openStore(db, V2);
    expect(await store.list("workout")).toHaveLength(3);
  });

  it.each([
    ["an empty file", false],
    ["a file of version 1", true],
  ])("%s that is cut off at any statement stays as it was", async (_name, filled) => {
    if (filled) await fillV1();
    const before = await dump();
    const steps = { ...V2, sql: [...STEPS.sql, ["ALTER TABLE store_rows ADD extra TEXT"]] };

    /** Stops after `left` statements of the transaction, the last time before its COMMIT. */
    const cutAfter = (left: number): Db => {
      const step = async <T>(work: () => Promise<T>) => {
        if (left === 0) throw new Error("cut off");
        left -= 1;
        return work();
      };
      return {
        ...db,
        transaction: (task) =>
          db.transaction(async (tx) => {
            const result = await task({
              ...tx,
              exec: (sql) => step(() => tx.exec(sql)),
              run: (sql, params) => step(() => tx.run(sql, params)),
            });
            await step(async () => {});
            return result;
          }),
      };
    };

    let cuts = 0;
    const opens = () =>
      openStore(cutAfter(cuts), steps).then(
        () => true,
        (error: Error) => {
          expect(error.message).toBe("cut off");
          return false;
        },
      );
    while (!(await opens())) {
      expect(await dump()).toEqual(before);
      cuts += 1;
    }
    expect(cuts).toBeGreaterThan(3);
    expect(await dump()).toMatchObject({ version: 2 });
  });

  it("newer than the app is refused, and nothing changes", async () => {
    await fillV1();
    await setVersion(3);
    const before = await dump();
    const error = await openStore(db, V2).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(StoreTooNewError);
    expect(error).toMatchObject({ found: 3 });
    expect(await dump()).toEqual(before);
  });

  it.each([
    ["both tables", 3],
    ["only the rows", 1],
  ])("of a file from before versions is 0, with %s", async (_name, statements) => {
    for (const sql of STEPS.sql[0]!.slice(0, statements)) await db.exec(sql);
    await insertRow(old.rows[0]!);
    const store = await openStore(db);
    expect(await store.rows()).toEqual([old.rows[0]]);
    expect(await store.links()).toEqual([]);
    expect(await dump()).toMatchObject({ version: 1 });
  });
});

describe("a real file, with a connection for each transaction", () => {
  const EXTRA: Steps = { ...V2, sql: [...STEPS.sql, ["ALTER TABLE store_rows ADD extra TEXT"]] };
  let folder: string;
  let other: typeof db;

  beforeEach(async () => {
    db.close();
    folder = mkdtempSync(join(tmpdir(), "store-"));
    db = await createFileTestDb(join(folder, "store.db"));
    other = await createFileTestDb(join(folder, "store.db"));
    await fillV1();
  });
  afterEach(() => {
    other.close();
    rmSync(folder, { recursive: true });
  });

  /** `db`, on which another opening with `steps` finishes just before the transaction. */
  const overtakenBy = (steps: Steps): Db => ({
    ...db,
    transaction: async (task) => {
      await openStore(other, steps);
      return db.transaction(task);
    },
  });

  it("gets its version in the transaction of the steps", async () => {
    const outside = jest.spyOn(db, "exec");
    const store = await openStore(db, EXTRA);
    expect(outside).not.toHaveBeenCalled();
    expect(await store.list("workout")).toHaveLength(3);
    expect(await dump(other)).toMatchObject({ version: 2 });
  });

  it("runs a step once for two openings", async () => {
    const store = await openStore(overtakenBy(EXTRA), EXTRA);
    expect(await store.list("workout")).toHaveLength(3);
    expect(await dump()).toMatchObject({ version: 2 });
  });

  it("is refused when a newer app updates it just before", async () => {
    const newer = { ...EXTRA, sql: [...EXTRA.sql, []] };
    await expect(openStore(overtakenBy(newer), V2)).rejects.toMatchObject({ found: 3 });
    expect(await dump()).toMatchObject({ version: 3 });
  });
});

describe("the shape of a written row", () => {
  it("is the newest of its kind", async () => {
    const store = await openStore(db, V2);
    await store.write([
      { kind: "workout", id: "a", value: { note: "x" } },
      { kind: "routine", id: "a", value: {} },
    ]);
    expect(await store.row("workout", "a")).toMatchObject({ shape: 2, value: { note: "x" } });
    expect(await store.row("routine", "a")).toMatchObject({ shape: 1 });

    await store.write([{ kind: "workout", id: "a", value: null }]);
    expect(await store.row("workout", "a")).toMatchObject({ shape: 2, deleted: true });
  });

  it("replaces shape 1", async () => {
    await fillV1();
    const store = await openStore(db, PICKY);
    const change = { kind: "workout" as const, id: "workout-b", value: { note: "new" } };
    expect(await store.write([{ ...change, ifChange: 0 }])).toBe(false);
    expect(await store.write([change])).toBe(true);
    expect(await store.row("workout", "workout-b")).toMatchObject({
      value: { note: "new" },
      shape: 2,
      change: 5,
    });
    expect(await store.unreadable()).toEqual([]);
  });
});

describe("a row that can not get its new shape", () => {
  it("keeps its text and is left out, while the others open", async () => {
    await fillV1();
    const text = await textOf("workout-b");
    const store = await openStore(db, PICKY);

    expect(await store.unreadable()).toEqual([
      { kind: "workout", id: "workout-b", shape: 1, change: 4, text, link: null },
    ]);
    expect(await store.get("workout", "workout-b")).toBeNull();
    expect(await store.row("workout", "workout-b")).toBeNull();
    expect(await store.list("workout")).toHaveLength(2);
    expect((await store.waiting("ann", "workout")).map(({ id }) => id)).toEqual([
      "workout-a",
      "workout-c",
    ]);
    expect(await dump()).toMatchObject({ version: 2 });
  });

  it("is named in the log at the opening, without its text", async () => {
    await fillV1();
    await openStore(db, PICKY);
    expect(jest.mocked(addLog).mock.calls).toEqual([
      [expect.stringContaining("workout workout-b"), "ERROR"],
    ]);
    expect(jest.mocked(addLog).mock.calls[0]![0]).not.toContain("secret");
  });

  it("gets it from the next version of the app", async () => {
    await fillV1();
    await openStore(db, PICKY);
    const store = await openStore(db, { ...V2, sql: [...V2.sql, []] });
    expect(await store.unreadable()).toEqual([]);
    expect(await store.row("workout", "workout-b")).toMatchObject({
      value: addNote(old.rows[3]!.value),
      shape: 2,
      change: 4,
    });
  });

  it.each([
    ["nothing", undefined],
    ["null, which would delete it", null],
    ["a Map", new Map()],
  ])("also when a function gives %s", async (_name, value) => {
    await fillV1();
    const text = await textOf("workout-a");
    const store = await openStore(db, { ...V2, shapes: { workout: [() => value] } });
    expect(await store.unreadable()).toHaveLength(3);
    expect(await textOf("workout-a")).toBe(text);
  });

  it.each([
    ["a Promise", Promise.resolve({ day: "2026-01-05" })],
    ["a RegExp", /a/],
    ["a WeakMap", new WeakMap()],
    ["a Date", new Date(0)],
    ["a class", new (class Workout {})()],
    ["a function", () => 1],
    ["NaN", NaN],
    ["a hole", Array(1)],
    ["a symbol as a key", { [Symbol("day")]: 1 }],
  ])("also when a function gives %s, alone or deep inside", async (_name, value) => {
    await fillV1();
    const { rows } = await dump();
    const inside = { sets: [{ kg: 40, extra: value }] };
    // In the first function too, because the second may copy it into a plain object.
    for (const functions of [[() => value], [() => inside], [() => value, addNote]]) {
      const workout = functions as NonNullable<Steps["shapes"]["workout"]>;
      await setVersion(1);
      const store = await openStore(db, { ...V2, shapes: { workout } });
      expect(await store.unreadable()).toHaveLength(3);
      expect((await dump()).rows.filter((row) => (row as Row).value)).toEqual(
        rows.filter((row) => (row as Row).value),
      );
    }
  });

  it("keeps every plain value that a function gives", async () => {
    await fillV1();
    const value = { a: null, b: [1, "x", false, [], {}], c: { d: -0.5 } };
    const store = await openStore(db, { ...V2, shapes: { workout: [() => value] } });
    expect(await store.list("workout")).toEqual([value, value, value]);
  });

  it("loses a key that a function sets to undefined, as in JSON", async () => {
    await fillV1();
    const drop = (value: unknown) => ({
      ...(value as object),
      sets: undefined,
      in: [{ a: undefined }],
    });
    const one = await openStore(db, { ...V2, shapes: { workout: [drop] } });
    expect(await one.unreadable()).toEqual([]);
    const text = JSON.parse((await textOf("workout-a"))!) as object;
    expect(text).not.toHaveProperty("sets");
    expect(text).toHaveProperty("in", [{}]);
  });

  it("gives the next function what would come out of the file", async () => {
    await fillV1();
    const drop = (value: unknown) => ({ ...(value as object), sets: undefined });
    const fill = (value: unknown) => ({ sets: "none", ...(value as object) });
    const store = await openStore(db, { ...V2, shapes: { workout: [drop, fill] } });
    expect(await store.unreadable()).toEqual([]);
    expect(await store.row("workout", "workout-a")).toMatchObject({ value: { sets: "none" } });
  });

  it.each([
    ["undefined in an array", { a: [undefined] }],
    ["undefined", undefined],
    ["Infinity", { a: Infinity }],
  ])("keeps its old text when a function gives %s", async (_name, value) => {
    await fillV1();
    const texts = (await dump()).rows.map((row) => (row as Row).value);
    const store = await openStore(db, { ...V2, shapes: { workout: [() => value] } });
    expect(await store.unreadable()).toHaveLength(3);
    expect((await dump()).rows.map((row) => (row as Row).value)).toEqual(texts);
  });

  const groups = Object.groupBy([1, 2, 3], (one) => (one % 2 ? "odd" : "even"));
  it.each([
    ["alone", groups],
    ["deep inside", { sets: [groups] }],
  ])("can be an object without a prototype, %s", async (_name, value) => {
    await fillV1();
    const store = await openStore(db, { ...V2, shapes: { workout: [() => value] } });
    expect(await store.unreadable()).toEqual([]);
    expect(await textOf("workout-a")).toBe(JSON.stringify(value));
  });

  it("can not come from an async function, by its type", () => {
    // @ts-expect-error A Promise isn't a value of a row.
    const shapes: Steps["shapes"] = { workout: [async (value) => addNote(value)] };
    expect(shapes.workout).toHaveLength(1);
  });

  it("also when its text is not JSON", async () => {
    await fillV1();
    await db.run("UPDATE store_rows SET value = '{\"day\":' WHERE id = 'workout-a'");
    const store = await openStore(db, V2);
    expect(await store.unreadable()).toEqual([
      { kind: "workout", id: "workout-a", shape: 1, change: 1, text: '{"day":', link: null },
    ]);
    expect(await store.list("workout")).toHaveLength(2);
  });
});

it("lists a damaged link with its account and text, and keeps its row back", async () => {
  await fillV1();
  await db.run("UPDATE store_links SET original = '{\"name\":'");
  const store = await openStore(db);
  await store.write([{ kind: "routine", id: "routine-a", value: { name: "Push 2" } }]);

  expect(await store.unreadable()).toEqual([
    {
      kind: "routine",
      id: "routine-a",
      shape: 0,
      change: 0,
      text: '{"name":',
      link: { account: "ann", serverId: "17", state: "linked", sentChange: 2, revision: null },
    },
  ]);
  expect((await store.waiting("ann", "routine")).map(({ id }) => id)).toEqual(["routine-b"]);
});

it("opens a second store while a write of the first is refused", async () => {
  await fillV1();
  const first = await openStore(db);
  const refused = first.write([
    { kind: "workout", id: "new", value: 1 },
    { kind: "workout", id: "workout-b", value: 2, ifChange: 7 },
  ]);
  const second = await openStore(db, V2);
  expect(await refused).toBe(false);

  const third = await openStore(db, V2);
  const rows = await second.rows();
  expect(rows).toHaveLength(old.rows.length);
  expect(rows.some(({ id }) => id === "new")).toBe(false);
  expect(await third.rows()).toEqual(rows);
});

describe("shape-counts.json", () => {
  /** What is wrong, or null. The file has the number of functions of each kind, by version. */
  const problemOf = ({ sql, shapes }: Steps): string | null => {
    const known: Record<string, object> = shapeCounts;
    const now = Object.fromEntries(
      Object.entries(shapes).map(([kind, functions]) => [kind, functions.length]),
    );
    const version = sql.length;
    if (!known[version]) {
      return `Add version ${version} to shape-counts.json: ${JSON.stringify(now)}`;
    }
    try {
      expect(now).toEqual(known[version]);
      return null;
    } catch {
      return `The shapes of version ${version} changed. Add a version to sql in steps.ts, which may be [], and leave the old line of shape-counts.json as it is.`;
    }
  };

  it("has the shapes of STEPS", () => {
    expect(problemOf(STEPS)).toBeNull();
  });

  it("finds a new function without a new version", () => {
    expect(problemOf({ ...STEPS, shapes: V2.shapes })).toContain("Add a version to sql");
    expect(problemOf(V2)).toContain('Add version 2 to shape-counts.json: {"workout":1}');
  });
});
