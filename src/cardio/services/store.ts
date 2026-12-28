/** What cardio needs of the store, so that the closed list of kinds stays as it is. */
import { inBodyTurn } from "../../services/liveBody";
import type { Kind, LocalStore } from "../../services/store/storeTypes";

/** "mark" and "setting" are the app's own: a pain goes on the body as after a lift. */
export type CardioKind = "cardio" | "cardio-running" | "cardio-you" | "mark" | "setting";

export type CardioChange = {
  kind: CardioKind;
  id: string;
  /** Null deletes. */
  value: unknown | null;
  /** 0 means no row. Left out when a mark is closed, which doesn't know its row. */
  ifChange?: number;
};

export interface CardioStore {
  /** Also of a deleted row, whose value is null. No row has change 0. */
  read<T>(kind: CardioKind, id: string): Promise<{ value: T | null; change: number }>;
  list<T>(kind: CardioKind): Promise<T[]>;
  /** One after another with every other write of the body. */
  inBody<T>(work: () => Promise<T>): Promise<T>;
  /** All or nothing. False: an `ifChange` didn't fit. */
  write(changes: CardioChange[]): Promise<boolean>;
}

/**
 * The connection adds "cardio", "cardio-running" and "cardio-you" to `Kind` in storeTypes.ts, and
 * "cardio-running" to `isOfPhone` in backup.ts, so that no copy carries or replaces a running one.
 */
export function cardioStore(store: LocalStore): CardioStore {
  const kind = (k: CardioKind) => k as string as Kind;
  return {
    read: async <T>(k: CardioKind, id: string) => {
      const row = await store.row(kind(k), id);
      return { value: (row?.value ?? null) as T | null, change: row?.change ?? 0 };
    },
    list: <T>(k: CardioKind) => store.list<T>(kind(k)),
    inBody: (work) => inBodyTurn(store, work),
    write: (changes) => store.write(changes.map((c) => ({ ...c, kind: kind(c.kind) }))),
  };
}
