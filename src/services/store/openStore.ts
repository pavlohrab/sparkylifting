import { addLog } from "../../log";
import type { Db } from "./db";
import { STEPS } from "./steps";
import type { Steps } from "./steps";
import type { Change, Kind, Link, LinkChange, LocalStore, Row, Unreadable } from "./storeTypes";

/** A newer version of the app wrote the file. */
export class StoreTooNewError extends Error {
  override readonly name = "StoreTooNewError";
  constructor(readonly found: number) {
    super(`The file has version ${found}, which is newer than this app`);
  }
}

// Which rows still have to be sent. Without a link the account doesn't have the
// row. `sending` and `deleting` always wait, because we don't know what arrived.
const WAITING = `
SELECT r.change, r.value, r.shape, r.id AS id, r.kind AS kind, l.account,
  l.server_id, l.state, l.sent_change, l.revision, l.original
FROM store_rows r
LEFT JOIN store_links l
  ON l.account = ? AND l.kind = r.kind AND l.id = r.id
WHERE r.kind = ? AND CASE
  WHEN l.state IS NULL THEN r.value IS NOT NULL
  WHEN l.state = 'linked' THEN r.value IS NULL OR r.change > l.sent_change
  WHEN l.state = 'kept' THEN r.value IS NULL AND l.server_id IS NOT NULL
  ELSE 1
END
ORDER BY r.id`;

// The day of a workout. One that has none counts as late, so it is found and
// logged. Text that isn't JSON would make json_type throw, and CASE stops before it.
const WORKOUT_DAY = `CASE
  WHEN NOT json_valid(value) THEN '9999'
  WHEN json_type(value, '$.date') IS NOT 'text' THEN '9999'
  ELSE json_extract(value, '$.date')
END`;

// Not a step of the version, because it changes no data and an older app can
// still open the file.
const WORKOUT_DAYS = `
CREATE INDEX IF NOT EXISTS store_workout_days
ON store_rows (kind, ${WORKOUT_DAY}) WHERE kind = 'workout' AND value IS NOT NULL`;

// SQLite uses the index only for the same expression.
const WORKOUTS_SINCE = `
SELECT * FROM store_rows
WHERE kind = 'workout' AND value IS NOT NULL AND ${WORKOUT_DAY} >= ?
ORDER BY id`;

type StoredRow = {
  kind: Kind;
  id: string;
  value: string | null;
  shape: number;
  change: number;
};

type StoredLink = {
  account: string;
  kind: Kind;
  id: string;
  server_id: string | null;
  state: Link["state"];
  sent_change: number;
  revision: number | null;
  original: string;
};

type StoredWaiting = StoredRow & (StoredLink | { state: null });

type TextLink = Omit<LinkChange, "link"> & {
  link: (Omit<Link, "original"> & { original: string }) | null;
};

type TextChange = Omit<Change, "value"> & { value: string | null };

/** Takes the transaction back when an `ifChange` doesn't fit. */
class DoesNotFit extends Error {}

/** A Map or Set would become `{}` without a word, and its content would be lost. */
function refuseCollections(_key: string, value: unknown): unknown {
  if (value instanceof Map || value instanceof Set) {
    throw new TypeError("a Map or Set has no JSON");
  }
  return value;
}

const noJson = (name: string) => new Error(`Could not write ${name}: the value has no JSON`);

function toJson(name: string, value: unknown): string {
  let text: string | undefined;
  try {
    text = JSON.stringify(value, refuseCollections);
  } catch (error) {
    throw new Error(`Could not write ${name}: ${error}`);
  }
  if (text === undefined) throw noJson(name);
  return text;
}

/**
 * A number such as NaN inside a value becomes null, so one bad number doesn't
 * cost the workout around it. A whole value without JSON is refused, because
 * it would look like a deleted row.
 */
function toText({ kind, id, value, ifChange }: Change): TextChange {
  if (value === null) return { kind, id, value, ifChange };
  const text = toJson(`${kind} ${id}`, value);
  if (text === "null") throw noJson(`${kind} ${id}`);
  return { kind, id, value: text, ifChange };
}

/** An `original` of null is kept, because only `link: null` clears a link. */
function toTextLink({ account, kind, id, link }: LinkChange): TextLink {
  if (!link) return { account, kind, id, link };
  const original = toJson(`link of ${kind} ${id}`, link.original);
  return { account, kind, id, link: { ...link, original } };
}

export const newestShape = ({ shapes }: Steps, kind: Kind) => 1 + (shapes[kind]?.length ?? 0);

function toRow({ kind, id, value, shape, change }: StoredRow, steps: Steps): Row {
  if (value === null) {
    return { kind, id, value, shape, change, deleted: true };
  }
  try {
    // An old shape is still here because its function threw.
    if (shape !== newestShape(steps, kind)) throw new Error("old shape");
    const parsed: unknown = JSON.parse(value);
    return { kind, id, value: parsed, shape, change, deleted: false };
  } catch {
    // Without the parser's message, which quotes the value.
    throw new Error(`Could not read ${kind} ${id}`);
  }
}

function toLink(stored: StoredLink): Link {
  try {
    return {
      serverId: stored.server_id,
      state: stored.state,
      sentChange: stored.sent_change,
      revision: stored.revision,
      original: JSON.parse(stored.original) as unknown,
    };
  } catch {
    throw new Error(`Could not read link of ${stored.kind} ${stored.id}`);
  }
}

/** One damaged row or link must not hide the others. It stays in the file. */
function readable<S, T>(stored: S[], read: (one: S) => T): T[] {
  return stored.flatMap((one) => {
    try {
      return [read(one)];
    } catch (error) {
      addLog(`[Lifting] ${error}`, "ERROR");
      return [];
    }
  });
}

/** Null when `read` throws. */
function tryRead<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

/**
 * Refuses what JSON would drop or change, but a key set to undefined is a
 * removed field. A loop throws too, as a RangeError. Plain `for`, because
 * `every` and `ownKeys` are slow for a whole history.
 */
function isPlain(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object") return typeof value === "string" || typeof value === "boolean";
  if (value === null) return true;
  if (Array.isArray(value)) {
    // By index, so a hole is undefined.
    for (let i = 0; i < value.length; i++) if (!isPlain(value[i])) return false;
    return true;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  if (Object.getOwnPropertySymbols(value).length > 0) return false;
  for (const key in value) {
    const one = (value as Record<string, unknown>)[key];
    if (one !== undefined && !isPlain(one)) return false;
  }
  return true;
}

/** The text in the newest shape. Null, with a line in the log, when a function can't make it. */
export function reshaped(steps: Steps, row: Omit<Unreadable, "change" | "link">): string | null {
  const { kind, id, shape } = row;
  let { text } = row;
  try {
    for (const change of steps.shapes[kind]?.slice(shape - 1) ?? []) {
      // From the text, so a removed key is gone for the next function.
      const value: unknown = change(JSON.parse(text));
      // Null would look like a delete.
      if (value === null || !isPlain(value)) throw noJson(id);
      text = JSON.stringify(value);
    }
    return text;
  } catch {
    // Without the message, which can quote the value.
    addLog(`[Lifting] Could not bring ${kind} ${id} to shape ${newestShape(steps, kind)}`, "ERROR");
    return null;
  }
}

/** One row that can't get its new shape keeps its text, and the others go on. */
async function reshape(tx: Db, kind: Kind, steps: Steps) {
  const shape = newestShape(steps, kind);
  await tx.run("UPDATE store_rows SET shape = ? WHERE kind = ? AND value IS NULL", [shape, kind]);
  const old = await tx.all<{ id: string; value: string; shape: number }>(
    "SELECT id, value, shape FROM store_rows WHERE kind = ? AND shape < ? ORDER BY id",
    [kind, shape],
  );
  for (const row of old) {
    const text = reshaped(steps, { kind, id: row.id, shape: row.shape, text: row.value });
    if (text === null) continue;
    await tx.run("UPDATE store_rows SET value = ?, shape = ? WHERE kind = ? AND id = ?", [
      text,
      shape,
      kind,
      row.id,
    ]);
  }
}

async function versionOf(db: Db, newest: number): Promise<number> {
  const stored = await db.first<{ user_version: number }>("PRAGMA user_version");
  const found = stored?.user_version ?? 0;
  if (found > newest) throw new StoreTooNewError(found);
  return found;
}

/** In one transaction, so a phone that stops halfway still has the old file. */
async function update(db: Db, steps: Steps): Promise<void> {
  const newest = steps.sql.length;
  if ((await versionOf(db, newest)) === newest) return;
  await db.transaction(async (tx) => {
    // Again, because another opening may have been faster.
    const found = await versionOf(tx, newest);
    if (found === newest) return;
    for (const sql of steps.sql.slice(found).flat()) await tx.exec(sql);
    for (const kind of Object.keys(steps.shapes)) await reshape(tx, kind as Kind, steps);
    await tx.exec(`PRAGMA user_version = ${newest}`);
  });
}

async function writeOne(
  tx: Db,
  { kind, id, value, ifChange }: TextChange,
  shape: number,
): Promise<void> {
  const old = await tx.first<{ change: number }>(
    "SELECT change FROM store_rows WHERE kind = ? AND id = ?",
    [kind, id],
  );
  const change = old?.change ?? 0;
  if (ifChange !== undefined && ifChange !== change) throw new DoesNotFit();
  if (value === null && !old) return;
  await tx.run(
    `INSERT INTO store_rows (kind, id, value, shape, change)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (kind, id) DO UPDATE SET
       value = excluded.value, shape = excluded.shape, change = excluded.change`,
    [kind, id, value, shape, change + 1],
  );
}

async function writeLink(tx: Db, { account, kind, id, link }: TextLink): Promise<void> {
  if (!link) {
    await tx.run("DELETE FROM store_links WHERE account = ? AND kind = ? AND id = ?", [
      account,
      kind,
      id,
    ]);
    return;
  }
  const { serverId, state, sentChange, revision, original } = link;
  await tx.run(
    `INSERT OR REPLACE INTO store_links
       (account, kind, id, server_id, state, sent_change, revision, original)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [account, kind, id, serverId, state, sentChange, revision, original],
  );
}

/** The last write of each database. Two stores on one share their turns. */
const lastWrites = new WeakMap<Db, Promise<unknown>>();

/**
 * SQLite takes one writer at a time and refuses a second with "database is
 * locked", so writes take turns. One that fails doesn't stop the next.
 */
export function inTurn<T>(db: Db, write: () => Promise<T>): Promise<T> {
  const run = (lastWrites.get(db) ?? Promise.resolve()).then(write);
  lastWrites.set(
    db,
    run.catch(() => {}),
  );
  return run;
}

/** How often workouts were written to each database. Two stores on one share it. */
const workoutWrites = new WeakMap<Db, number>();

export function countWorkoutWrite(db: Db): void {
  workoutWrites.set(db, (workoutWrites.get(db) ?? 0) + 1);
}

/** Without the index everything works, only slower. */
async function indexDays(db: Db): Promise<void> {
  try {
    const there = await db.first(
      "SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'store_workout_days'",
    );
    if (!there) await db.transaction((tx) => tx.exec(WORKOUT_DAYS));
  } catch (error) {
    addLog(`[Lifting] Could not make the index of the days: ${error}`, "ERROR");
  }
}

/** Brings an older file to the newest version of `steps` first. */
export async function openStore(db: Db, steps: Steps = STEPS): Promise<LocalStore> {
  await inTurn(db, async () => {
    await update(db, steps);
    await indexDays(db);
  });

  const read = (stored: StoredRow) => toRow(stored, steps);

  const row = async (kind: Kind, id: string): Promise<Row | null> => {
    const stored = await db.first<StoredRow>("SELECT * FROM store_rows WHERE kind = ? AND id = ?", [
      kind,
      id,
    ]);
    return stored && tryRead(() => read(stored));
  };

  return {
    row,
    get: async <T>(kind: Kind, id: string) => ((await row(kind, id))?.value ?? null) as T | null,
    list: async <T>(kind: Kind) => {
      const stored = await db.all<StoredRow>(
        `SELECT * FROM store_rows
         WHERE kind = ? AND value IS NOT NULL ORDER BY id`,
        [kind],
      );
      return readable(stored, read).map(({ value }) => value as T);
    },
    workoutsSince: async (day) =>
      readable(await db.all<StoredRow>(WORKOUTS_SINCE, [day]), read).map(({ value }) => value),
    workoutWrites: () => workoutWrites.get(db) ?? 0,
    rows: async () =>
      readable(await db.all<StoredRow>("SELECT * FROM store_rows ORDER BY kind, id"), read),
    write: async (changes, links = []) => {
      // Before the turn comes, because the caller may go on changing a value.
      const texts = changes.map(toText);
      const textLinks = links.map(toTextLink);
      try {
        await inTurn(db, () =>
          db.transaction(async (tx) => {
            for (const change of texts) {
              await writeOne(tx, change, newestShape(steps, change.kind));
            }
            for (const link of textLinks) await writeLink(tx, link);
          }),
        );
        return true;
      } catch (error) {
        if (error instanceof DoesNotFit) return false;
        throw error;
      } finally {
        // Also after an error, because the write may still be saved.
        if (texts.some(({ kind }) => kind === "workout")) countWorkoutWrite(db);
      }
    },
    link: async (account, kind, id) => {
      const stored = await db.first<StoredLink>(
        `SELECT * FROM store_links
         WHERE account = ? AND kind = ? AND id = ?`,
        [account, kind, id],
      );
      return stored && toLink(stored);
    },
    links: async () => {
      const stored = await db.all<StoredLink>(
        "SELECT * FROM store_links ORDER BY account, kind, id",
      );
      return readable(stored, (one) => ({
        account: one.account,
        kind: one.kind,
        id: one.id,
        link: toLink(one),
      }));
    },
    findLink: async (account, kind, serverId) => {
      const stored = await db.first<StoredLink>(
        `SELECT * FROM store_links
         WHERE account = ? AND kind = ? AND server_id = ? ORDER BY id LIMIT 1`,
        [account, kind, serverId],
      );
      return stored && { id: stored.id, link: toLink(stored) };
    },
    waiting: async (account, kind) => {
      const stored = await db.all<StoredWaiting>(WAITING, [account, kind]);
      return readable(stored, (one) => {
        const { id, change, deleted } = read(one);
        return { id, change, deleted, link: one.state === null ? null : toLink(one) };
      });
    },
    unreadable: async (kinds) => {
      const of = kinds ? `kind IN (${kinds.map(() => "?").join(", ")})` : "1";
      const rows = await db.all<StoredRow>(
        `SELECT * FROM store_rows WHERE value IS NOT NULL AND ${of} ORDER BY kind, id`,
        kinds,
      );
      const links = await db.all<StoredLink>(
        `SELECT * FROM store_links WHERE ${of} ORDER BY account, kind, id`,
        kinds,
      );
      return [
        ...rows
          .filter((one) => tryRead(() => read(one)) === null)
          .map(({ kind, id, shape, change, value }): Unreadable => {
            return { kind, id, shape, change, text: value ?? "", link: null };
          }),
        ...links
          .filter((one) => tryRead(() => toLink(one)) === null)
          .map((one): Unreadable => ({
            kind: one.kind,
            id: one.id,
            shape: 0,
            change: 0,
            text: one.original,
            link: {
              account: one.account,
              serverId: one.server_id,
              state: one.state,
              sentChange: one.sent_change,
              revision: one.revision,
            },
          })),
      ];
    },
  };
}
