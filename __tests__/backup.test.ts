import v1 from "./fixtures/store-v1.json";
import { createRawTestDb } from "./helpers/testDb";
import { liveConnection, newTurns } from "../src/services/liveConnection";
import { readBackup, replaceAll, writeBackup } from "../src/services/store/backup";
import type { Backup } from "../src/services/store/backup";
import type { Db } from "../src/services/store/db";
import { openStore } from "../src/services/store/openStore";
import { STEPS } from "../src/services/store/steps";
import type { Steps } from "../src/services/store/steps";
import type { Kind, LinkChange, Row } from "../src/services/store/storeTypes";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const old = v1 as { rows: Row[]; links: LinkChange[] };
const addNote = (value: unknown) => ({ ...(value as object), note: "" });
const V2: Steps = { sql: [...STEPS.sql, []], shapes: { workout: [addNote] } };

let db: ReturnType<typeof createRawTestDb>;
let phone: ReturnType<typeof createRawTestDb>;
beforeEach(() => {
  db = createRawTestDb();
  phone = createRawTestDb();
});
afterEach(() => {
  db.close();
  phone.close();
});

/** Every value of the file, as it is there. */
const dump = async (from: Db) => ({
  rows: await from.all("SELECT * FROM store_rows ORDER BY kind, id"),
  links: await from.all("SELECT * FROM store_links ORDER BY account, kind, id"),
});

const KINDS: Kind[] = [
  "own-exercise",
  "draft",
  "plan",
  "mark",
  "injury",
  "hold",
  "snapshot",
  "program",
  "comeback",
];

const link = (serverId: string | null, original: unknown): LinkChange["link"] => ({
  serverId,
  state: serverId ? "linked" : "sending",
  sentChange: 1,
  revision: serverId ? 3 : null,
  original,
});

/** 2 routines, 3 workouts, a tombstone, two links and a row of every other kind. */
async function fill(on: Db = db) {
  const store = await openStore(on);
  const workout = (id: string, kg: number) => ({
    kind: "workout" as const,
    id,
    value: { id, date: "2026-01-05", sets: [{ kg, reps: 8 }] },
  });
  await store.write([
    { kind: "routine", id: "push", value: { name: "Push “A”\n💪 \u2028", 2: "b", 1: "a" } },
    { kind: "routine", id: "pull", value: { name: "Pull", gone: null, empty: {}, none: [] } },
    workout("w1", 42.5),
    workout("w2", 0.1 + 0.2),
    workout("w3", 1e-7),
    workout("w4", 60),
    { kind: "setting", id: "started", value: true },
    { kind: "setting", id: "swim-level", value: "100" },
    ...KINDS.map((kind) => ({ kind, id: `${kind}-1`, value: [kind, false, 0, "", null] })),
  ]);
  await store.write([workout("w1", 45)]);
  await store.write([{ kind: "workout", id: "w4", value: null }]);
  await store.write(
    [],
    [
      { account: "ann", kind: "routine", id: "push", link: link("17", { name: "Push" }) },
      { account: "ann", kind: "routine", id: "pull", link: link(null, null) },
    ],
  );
  return store;
}

function read(text: string, steps?: Steps): Backup {
  const backup = readBackup(text, steps);
  if ("problem" in backup) throw new Error(backup.problem);
  return backup;
}

describe("a copy and back", () => {
  it("gives the same file, with every change, tombstone and link", async () => {
    const store = await fill();
    const before = await dump(db);
    expect(before.rows).toHaveLength(8 + KINDS.length);
    expect(before.links).toHaveLength(2);
    const text = await writeBackup(store, null);

    const other = await openStore(phone);
    await other.write(
      [{ kind: "workout", id: "other", value: { date: "2026-02-01" } }],
      [{ account: "bob", kind: "workout", id: "other", link: link("4", 1) }],
    );
    await replaceAll(phone, read(text));

    expect(await dump(phone)).toEqual(before);
    expect(await other.rows()).toEqual(await store.rows());
    expect(await other.links()).toEqual(await store.links());
    expect(await writeBackup(other, null)).toBe(text);
  });

  it("keeps rows and links that can't be read, as they were", async () => {
    const store = await fill();
    await db.run("UPDATE store_links SET original = '{\"name\":' WHERE id = 'push'");
    await db.run("UPDATE store_rows SET value = '{\"date\":' WHERE id = 'w2'");
    await db.run("UPDATE store_rows SET shape = 9 WHERE id = 'w3'");
    const before = await dump(db);
    const lost = await store.unreadable();
    expect(lost).toHaveLength(3);

    const other = await openStore(phone);
    await replaceAll(phone, read(await writeBackup(store, null)));
    expect(await dump(phone)).toEqual(before);
    expect(await other.unreadable()).toEqual(lost);
    expect((await other.waiting("ann", "routine")).map(({ id }) => id)).toEqual(["pull"]);
  });

  it("counts as a write of workouts, so nothing old is calculated from", async () => {
    const text = await writeBackup(await fill(), null);
    const other = await openStore(phone);
    const before = other.workoutWrites();
    await replaceAll(phone, read(text));
    expect(other.workoutWrites()).toBeGreaterThan(before);
  });
});

describe("what stays on the phone", () => {
  const ADDRESS = "https://fitness.example";
  const KEY = "made-up-key-123";

  it("is the running workout, the account, and every address and key", async () => {
    const store = await fill();
    let saved: unknown = null;
    const connection = liveConnection(store, {
      ask: async (_server, path) => {
        if (path.endsWith("current")) return { status: 200, body: { version: "1.14.1" } };
        if (path.endsWith("presets")) return { status: 400, body: {} };
        return { status: 200, body: { authenticatedUserId: "account-77" } };
      },
      isOffline: async () => false,
      savedServer: async () => null,
      saveServer: async (server) => void (saved = server),
      turns: newTurns(),
    });
    expect(await connection.connect(ADDRESS, KEY)).toMatchObject({ ok: true });
    expect(saved).toEqual({ address: ADDRESS, key: KEY });
    await store.write([
      { kind: "running", id: "current", value: { session: { name: "Going on" } } },
      { kind: "setting", id: "server", value: ADDRESS },
      { kind: "setting", id: "api-key", value: KEY },
      { kind: "setting", id: "last", value: { at: ADDRESS } },
    ]);
    await db.run("INSERT INTO store_rows VALUES ('running', 'lost', '{\"Going on', 1, 1)");
    await db.run("UPDATE store_rows SET value = '\"account-77' WHERE id = 'account'");

    const text = await writeBackup(store, null);
    for (const word of ["Going on", '"running"', "account-77", "https://", "fitness.example", KEY])
      expect(text).not.toContain(word);
    expect(read(text).rows).toHaveLength(8 + KINDS.length);
  });

  it("is also the server's address and key in a link, a note and what can't be read", async () => {
    const store = await fill();
    const server = { address: `${ADDRESS}:8443/fit`, key: KEY };
    const picture = "/uploads/exercises/7/a.jpg";
    const original = {
      description: `Coach plan\nfitness.example:8443/fit, ${KEY}`,
      exercises: [
        { image_url: `${ADDRESS}:8443/fit${picture}` },
        { image_url: `https://old.example/api${picture}` },
        { image_url: "https://pictures.example/a.jpg" },
      ],
    };
    const note = { note: `Plan: HTTPS://Fitness.example:8443/fit/plan and myfitness.example` };
    await store.write(
      [{ kind: "routine", id: "noted", value: note }],
      [{ account: "ann", kind: "routine", id: "noted", link: link("9", original) }],
    );
    const lost = `{"at":"${ADDRESS}:8443","key":"${KEY}`;
    await db.run("INSERT INTO store_rows VALUES ('routine', 'lost', ?, 1, 1)", [lost]);

    const text = await writeBackup(store, server);
    for (const word of ["old.example", "8443", KEY]) expect(text).not.toContain(word);
    expect(text).not.toMatch(/\bfitness\.example/i);
    const backup = read(text);
    expect(backup.rows).toHaveLength(9 + KINDS.length);
    expect(backup.unreadable).toMatchObject([{ id: "lost", text: '{"at":"","key":"' }]);
    expect(backup.links.find(({ id }) => id === "noted")?.link?.original).toEqual({
      description: "Coach plan\n, ",
      exercises: [
        { image_url: picture },
        { image_url: `/api${picture}` },
        { image_url: "https://pictures.example/a.jpg" },
      ],
    });
    expect(backup.rows.find(({ id }) => id === "noted")?.value).toEqual({
      note: "Plan: /plan and myfitness.example",
    });
  });

  it("is not replaced by a copy, also when somebody wrote one into it", async () => {
    const backup = read(await writeBackup(await fill(), null));
    const add = (kind: Kind, id: string, value: unknown): Row => {
      return { kind, id, value, shape: 1, change: 1, deleted: false };
    };
    backup.rows.push(add("running", "current", 1), add("setting", "account", "eve"));
    const other = await openStore(phone);
    await other.write([
      { kind: "running", id: "current", value: { name: "Going on" } },
      { kind: "setting", id: "account", value: "ann" },
      { kind: "setting", id: "swim-level", value: "25" },
    ]);
    await replaceAll(phone, read(JSON.stringify(backup)));
    expect(await other.get("running", "current")).toEqual({ name: "Going on" });
    expect(await other.get("setting", "account")).toBe("ann");
    expect(await other.get("setting", "swim-level")).toBe("100");
  });
});

describe("a copy of an older version", () => {
  const text = JSON.stringify({ app: "sparkylifting", version: 1, ...old, unreadable: [] });

  it("goes through the same steps as the file", async () => {
    await openStore(db);
    await replaceAll(db, read(text));
    const fromFile = await openStore(db, V2);

    const fromCopy = await openStore(phone, V2);
    await replaceAll(phone, read(text, V2));
    expect(await dump(phone)).toEqual(await dump(db));
    expect(await fromCopy.rows()).toEqual(await fromFile.rows());
    expect(await fromCopy.row("workout", "workout-b")).toMatchObject({
      value: { day: "2026-01-07", sets: [{ kg: 42.5, reps: 6 }], note: "" },
      shape: 2,
      change: 4,
    });
  });

  it("keeps the text of a row that can't get its new shape", async () => {
    const picky: Steps = {
      ...V2,
      shapes: {
        workout: [
          (value) => {
            if ((value as { day: string }).day === "2026-01-07") throw new Error("no");
            return addNote(value);
          },
        ],
      },
    };
    const other = await openStore(phone, picky);
    await replaceAll(phone, read(text, picky));
    expect(await other.unreadable()).toEqual([
      {
        kind: "workout",
        id: "workout-b",
        shape: 1,
        change: 4,
        text: JSON.stringify(old.rows[3]!.value),
        link: null,
      },
    ]);
    // And the next version of the app tries it again.
    const next: Steps = { ...V2, sql: [...V2.sql, []] };
    const again = read(await writeBackup(other, null, picky), next);
    expect(again.unreadable).toEqual([]);
    expect(again.rows.find(({ id }) => id === "workout-b")).toMatchObject({
      value: addNote(old.rows[3]!.value),
      shape: 2,
    });
  });

  it("loses nothing, because no step in SQL changes a value", () => {
    const later = STEPS.sql.slice(1).flat().join("\n");
    expect(later).not.toMatch(/\b(UPDATE|DELETE|INSERT|REPLACE)\b/i);
  });

  it("isn't written into a file of another version", async () => {
    await openStore(phone, V2);
    await expect(replaceAll(phone, read(text))).rejects.toThrow("version");
  });
});

describe("a file that we can't take", () => {
  it("is newer than the app", () => {
    const newer = { app: "sparkylifting", version: 3, somethingNew: true };
    expect(readBackup(JSON.stringify(newer), V2)).toEqual({ problem: "newer" });
  });

  it("is half a copy, at any length", async () => {
    const text = await writeBackup(await fill(), null);
    for (let end = 0; end < text.length; end += 7)
      expect(readBackup(text.slice(0, end))).toEqual({ problem: "broken" });
  });

  const row = { kind: "routine", id: "a", value: {}, shape: 1, change: 1, deleted: false };
  const good = { account: "ann", kind: "routine", id: "a", link: link("1", null) };
  it.each<[string, unknown]>([
    ["null", null],
    ["a list", []],
    ["another app", { app: "other", version: 1, rows: [], links: [], unreadable: [] }],
    ["no version", { version: undefined }],
    ["version 0", { version: 0 }],
    ["a version that is text", { version: "1" }],
    ["no rows", { rows: undefined }],
    ["no unreadable", { unreadable: undefined }],
    ["a row that is null", { rows: [null] }],
    ["a row without an id", { rows: [{ ...row, id: 4 }] }],
    ["a row without a value", { rows: [{ ...row, value: undefined }] }],
    ["a row with change 1.5", { rows: [{ ...row, change: 1.5 }] }],
    ["the same row twice", { rows: [row, row] }],
    [
      "a row that is also unreadable",
      { rows: [row], unreadable: [{ ...row, text: "", link: null }] },
    ],
    ["a link without its link", { links: [{ ...good, link: null }] }],
    [
      "a link in a state that we don't know",
      { links: [{ ...good, link: { ...good.link, state: "x" } }] },
    ],
    ["the same link twice", { links: [good, good] }],
  ])("is broken: %s", (_name, change) => {
    const whole = { app: "sparkylifting", version: 1, rows: [], links: [], unreadable: [] };
    const isPart = change !== null && !Array.isArray(change);
    const text = JSON.stringify(isPart ? { ...whole, ...change } : change);
    expect(readBackup(text)).toEqual({ problem: "broken" });
  });

  it("can have a row of a shape that we don't know, which stays unreadable", async () => {
    const rows = [
      { ...row, shape: 5, value: { new: 1 } },
      { ...row, id: "b" },
    ];
    const text = JSON.stringify({
      app: "sparkylifting",
      version: 1,
      rows,
      links: [],
      unreadable: [],
    });
    const other = await openStore(phone);
    await replaceAll(phone, read(text));
    expect(await other.unreadable()).toMatchObject([{ id: "a", shape: 5, text: '{"new":1}' }]);
    expect(await other.list("routine")).toEqual([{}]);
  });
});

describe("while everything is replaced", () => {
  it("a write of the store waits", async () => {
    const backup = read(await writeBackup(await fill(), null));
    const other = await openStore(phone);
    const order: string[] = [];
    await Promise.all([
      replaceAll(phone, backup).then(() => order.push("replaced")),
      other
        .write([{ kind: "workout", id: "new", value: { date: "2026-03-01" } }])
        .then(() => order.push("written")),
    ]);
    expect(order).toEqual(["replaced", "written"]);
    expect(await other.rows()).toHaveLength(backup.rows.length + 1);
  });

  it("a failure at any statement keeps the old file", async () => {
    const backup = read(await writeBackup(await fill(), null));
    const other = await openStore(phone);
    await other.write(
      [{ kind: "workout", id: "mine", value: { date: "2026-02-01" } }],
      [{ account: "bob", kind: "workout", id: "mine", link: link("4", 1) }],
    );
    const before = await dump(phone);
    const cutAfter = (left: number): Db => ({
      ...phone,
      transaction: (task) =>
        phone.transaction(async (tx) => {
          const step = () => {
            if (left-- === 0) throw new Error("cut off");
          };
          const result = await task({ ...tx, run: async (...all) => (step(), tx.run(...all)) });
          step();
          return result;
        }),
    });
    let cuts = 0;
    while (true) {
      const error = await replaceAll(cutAfter(cuts), backup).then(
        () => null,
        (thrown: Error) => thrown,
      );
      if (!error) break;
      expect(error.message).toBe("cut off");
      expect(await dump(phone)).toEqual(before);
      cuts += 1;
    }
    expect(cuts).toBeGreaterThan(backup.rows.length + backup.links.length);
    expect(await dump(phone)).toEqual(await dump(db));
  });
});
