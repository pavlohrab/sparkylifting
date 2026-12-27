import { addLog } from '../../log';
import type { Db } from './db';
import type {
  Change,
  Kind,
  Link,
  LinkChange,
  LocalStore,
  Row,
} from './storeTypes';

const SHAPE = 1;

// A null `value` is a tombstone. JSON's own `null` is never stored.
const TABLE = `CREATE TABLE IF NOT EXISTS store_rows (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  value TEXT,
  shape INTEGER NOT NULL,
  change INTEGER NOT NULL,
  PRIMARY KEY (kind, id)
)`;

// Made when the first link is read or written, so a phone that never connects
// doesn't have it.
const LINK_TABLE = `
CREATE TABLE IF NOT EXISTS store_links (
  account TEXT NOT NULL,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  server_id TEXT,
  state TEXT NOT NULL,
  sent_change INTEGER NOT NULL,
  revision INTEGER,
  original TEXT NOT NULL,
  PRIMARY KEY (account, kind, id)
);
CREATE INDEX IF NOT EXISTS store_links_server
  ON store_links (account, kind, server_id)`;

// Which rows still have to be sent. Without a link the account doesn't have the
// row. `sending` and `deleting` always wait, because we don't know what arrived.
const WAITING = `
SELECT r.change, r.value IS NULL AS deleted, r.id AS id, l.account, l.kind,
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
  state: Link['state'];
  sent_change: number;
  revision: number | null;
  original: string;
};

type StoredWaiting = { id: string; change: number; deleted: number } & (
  StoredLink | { state: null }
);

type TextLink = Omit<LinkChange, 'link'> & {
  link: (Omit<Link, 'original'> & { original: string }) | null;
};

type TextChange = Omit<Change, 'value'> & { value: string | null };

/** Takes the transaction back when an `ifChange` doesn't fit. */
class DoesNotFit extends Error {}

/** A Map or Set would become `{}` without a word, and its content would be lost. */
function refuseCollections(_key: string, value: unknown): unknown {
  if (value instanceof Map || value instanceof Set) {
    throw new TypeError('a Map or Set has no JSON');
  }
  return value;
}

const noJson = (name: string) =>
  new Error(`Could not write ${name}: the value has no JSON`);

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
  if (text === 'null') throw noJson(`${kind} ${id}`);
  return { kind, id, value: text, ifChange };
}

/** An `original` of null is kept, because only `link: null` clears a link. */
function toTextLink({ account, kind, id, link }: LinkChange): TextLink {
  if (!link) return { account, kind, id, link };
  const original = toJson(`link of ${kind} ${id}`, link.original);
  return { account, kind, id, link: { ...link, original } };
}

function toRow({ kind, id, value, shape, change }: StoredRow): Row {
  if (value === null) {
    return { kind, id, value, shape, change, deleted: true };
  }
  try {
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
      addLog(`[Lifting] ${error}`, 'ERROR');
      return [];
    }
  });
}

async function writeOne(
  tx: Db,
  { kind, id, value, ifChange }: TextChange
): Promise<void> {
  const old = await tx.first<{ change: number }>(
    'SELECT change FROM store_rows WHERE kind = ? AND id = ?',
    [kind, id]
  );
  const change = old?.change ?? 0;
  if (ifChange !== undefined && ifChange !== change) throw new DoesNotFit();
  if (value === null && !old) return;
  await tx.run(
    `INSERT INTO store_rows (kind, id, value, shape, change)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (kind, id) DO UPDATE SET
       value = excluded.value, shape = excluded.shape, change = excluded.change`,
    [kind, id, value, SHAPE, change + 1]
  );
}

async function writeLink(
  tx: Db,
  { account, kind, id, link }: TextLink
): Promise<void> {
  if (!link) {
    await tx.run(
      'DELETE FROM store_links WHERE account = ? AND kind = ? AND id = ?',
      [account, kind, id]
    );
    return;
  }
  const { serverId, state, sentChange, revision, original } = link;
  await tx.run(
    `INSERT OR REPLACE INTO store_links
       (account, kind, id, server_id, state, sent_change, revision, original)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [account, kind, id, serverId, state, sentChange, revision, original]
  );
}

/** The last write of each database. Two stores on one share their turns. */
const lastWrites = new WeakMap<Db, Promise<unknown>>();

/**
 * SQLite takes one writer at a time and refuses a second with "database is
 * locked", so writes take turns. One that fails doesn't stop the next.
 */
function inTurn<T>(db: Db, write: () => Promise<T>): Promise<T> {
  const run = (lastWrites.get(db) ?? Promise.resolve()).then(write);
  lastWrites.set(
    db,
    run.catch(() => {})
  );
  return run;
}

export async function openStore(db: Db): Promise<LocalStore> {
  await inTurn(db, () => db.exec(TABLE));

  let linkTable: Promise<void> | null = null;
  const withLinkTable = (): Promise<void> => {
    linkTable ??= inTurn(db, () => db.exec(LINK_TABLE)).catch(
      (error: unknown) => {
        // The next call tries again.
        linkTable = null;
        throw error;
      }
    );
    return linkTable;
  };

  const row = async (kind: Kind, id: string): Promise<Row | null> => {
    const stored = await db.first<StoredRow>(
      'SELECT * FROM store_rows WHERE kind = ? AND id = ?',
      [kind, id]
    );
    return stored && toRow(stored);
  };

  return {
    row,
    get: async <T>(kind: Kind, id: string) =>
      ((await row(kind, id))?.value ?? null) as T | null,
    list: async <T>(kind: Kind) => {
      const stored = await db.all<StoredRow>(
        `SELECT * FROM store_rows
         WHERE kind = ? AND value IS NOT NULL ORDER BY id`,
        [kind]
      );
      return readable(stored, toRow).map(({ value }) => value as T);
    },
    rows: async () =>
      readable(
        await db.all<StoredRow>('SELECT * FROM store_rows ORDER BY kind, id'),
        toRow
      ),
    write: async (changes, links = []) => {
      // Before the turn comes, because the caller may go on changing a value.
      const texts = changes.map(toText);
      const textLinks = links.map(toTextLink);
      try {
        await inTurn(db, () =>
          db.transaction(async (tx) => {
            for (const change of texts) await writeOne(tx, change);
            if (textLinks.length === 0) return;
            await tx.exec(LINK_TABLE);
            for (const link of textLinks) await writeLink(tx, link);
          })
        );
        return true;
      } catch (error) {
        if (error instanceof DoesNotFit) return false;
        throw error;
      }
    },
    link: async (account, kind, id) => {
      await withLinkTable();
      const stored = await db.first<StoredLink>(
        `SELECT * FROM store_links
         WHERE account = ? AND kind = ? AND id = ?`,
        [account, kind, id]
      );
      return stored && toLink(stored);
    },
    links: async () => {
      await withLinkTable();
      const stored = await db.all<StoredLink>(
        'SELECT * FROM store_links ORDER BY account, kind, id'
      );
      return readable(stored, (one) => ({
        account: one.account,
        kind: one.kind,
        id: one.id,
        link: toLink(one),
      }));
    },
    findLink: async (account, kind, serverId) => {
      await withLinkTable();
      const stored = await db.first<StoredLink>(
        `SELECT * FROM store_links
         WHERE account = ? AND kind = ? AND server_id = ? ORDER BY id LIMIT 1`,
        [account, kind, serverId]
      );
      return stored && { id: stored.id, link: toLink(stored) };
    },
    waiting: async (account, kind) => {
      await withLinkTable();
      const stored = await db.all<StoredWaiting>(WAITING, [account, kind]);
      return readable(stored, (one) => ({
        id: one.id,
        change: one.change,
        deleted: one.deleted === 1,
        link: one.state === null ? null : toLink(one),
      }));
    },
  };
}
