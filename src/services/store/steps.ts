import type { Kind } from "./storeTypes";

/** Any value but a Promise, because the transaction doesn't wait for one. */
type Shaped = (object & { then?: never }) | string | number | boolean | null | undefined;

export type Steps = {
  /**
   * `sql[0]` makes version 1, `sql[1]` makes version 2 from it. A copy of an older version only goes
   * through `shapes`, so a step here never changes a value.
   */
  sql: string[][];
  /**
   * The first function of a kind makes shape 2 from shape 1. A new function
   * needs a new version in `sql`, which may be `[]`, or it never runs.
   */
  shapes: Partial<Record<Kind, ((old: unknown) => Shaped)[]>>;
};

/** Never edit a step that has been released. Add one. */
export const STEPS: Steps = {
  sql: [
    // IF NOT EXISTS, because a file from before the versions has version 0 and
    // one or both tables.
    [
      // A null `value` is a tombstone. JSON's own `null` is never stored.
      `CREATE TABLE IF NOT EXISTS store_rows (
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        value TEXT,
        shape INTEGER NOT NULL,
        change INTEGER NOT NULL,
        PRIMARY KEY (kind, id)
      )`,
      `CREATE TABLE IF NOT EXISTS store_links (
        account TEXT NOT NULL,
        kind TEXT NOT NULL,
        id TEXT NOT NULL,
        server_id TEXT,
        state TEXT NOT NULL,
        sent_change INTEGER NOT NULL,
        revision INTEGER,
        original TEXT NOT NULL,
        PRIMARY KEY (account, kind, id)
      )`,
      `CREATE INDEX IF NOT EXISTS store_links_server
        ON store_links (account, kind, server_id)`,
    ],
  ],
  shapes: {},
};
