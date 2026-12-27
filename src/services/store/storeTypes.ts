export type Kind =
  | "setting"
  | "own-exercise"
  | "routine"
  | "plan"
  | "workout"
  | "running"
  | "mark"
  | "injury"
  | "hold"
  | "snapshot"
  | "program"
  | "comeback";

export type Row = {
  kind: Kind;
  id: string;
  /** Null in a tombstone, and only there. */
  value: unknown | null;
  shape: number;
  /** 1 for the first write, one more for every later one. */
  change: number;
  /** A tombstone: the row was deleted and stays, so its `change` goes on. */
  deleted: boolean;
};

export type Change = {
  kind: Kind;
  id: string;
  /** Null deletes. */
  value: unknown | null;
  /** Write only when the row still has this `change`. 0 means no row. */
  ifChange?: number | undefined;
};

/** What one account of SparkyFitness has of a row. */
export type Link = {
  /** Null while we don't know it. */
  serverId: string | null;
  /**
   * `sending`: saved before each create, so we don't know if it arrived.
   * `linked`: the server has it.
   * `deleting`: saved before each delete, so we don't know if it arrived.
   * `kept`: the server refuses it or no longer has it. Edits stay on the phone.
   */
  state: "sending" | "linked" | "deleting" | "kept";
  /**
   * The `change` of the row that the sync read before its request, so an edit
   * during the request waits for the next run.
   */
  sentChange: number;
  /** The server's number for a version of a workout. */
  revision: number | null;
  /**
   * JSON that the store doesn't look into: the body we send while `sending`,
   * and the server's last answer once `linked`.
   */
  original: unknown;
};

export type LinkChange = {
  /** The id of the user on the server. */
  account: string;
  kind: Kind;
  /** The id of the row. The row may be missing, as for a catalog exercise. */
  id: string;
  /** Null clears the link. */
  link: Link | null;
};

/** A row that still has to be sent to an account. */
export type Waiting = {
  id: string;
  change: number;
  deleted: boolean;
  link: Link | null;
};

/** Everything a person trains, on this phone. */
export interface LocalStore {
  /** Null for a missing or deleted row. Throws when the row can't be read. */
  get<T>(kind: Kind, id: string): Promise<T | null>;
  /** Without deleted rows, in the order of the ids. Leaves out unreadable rows. */
  list<T>(kind: Kind): Promise<T[]>;
  /** Also a tombstone. Throws when the row can't be read. */
  row(kind: Kind, id: string): Promise<Row | null>;
  /** All kinds, with tombstones. Leaves out unreadable rows. */
  rows(): Promise<Row[]>;
  /**
   * Rows and links together, all or nothing. False: an `ifChange` didn't fit
   * and nothing was written. Values are taken as they are at the call.
   *
   * A write that throws may still be saved, because expo-sqlite can fail after
   * the COMMIT. Read the row before you try again.
   */
  write(changes: Change[], links?: LinkChange[]): Promise<boolean>;
  /** Null when there is none. Throws when the link can't be read. */
  link(account: string, kind: Kind, id: string): Promise<Link | null>;
  /** Of all accounts, also without a row. Leaves out unreadable links. */
  links(): Promise<LinkChange[]>;
  /**
   * The row that the server knows as `serverId`, or the first by id when there
   * are more. Throws when the link can't be read.
   */
  findLink(
    account: string,
    kind: Kind,
    serverId: string,
  ): Promise<{ id: string; link: Link } | null>;
  /**
   * The rows that still have to be sent to this account, in the order of the
   * ids. Leaves out a row whose link can't be read, because without its link it
   * would be created twice.
   */
  waiting(account: string, kind: Kind): Promise<Waiting[]>;
}
