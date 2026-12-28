export type Kind =
  | "setting"
  | "own-exercise"
  | "routine"
  | "draft"
  /** A `CardioRoutine` and its draft. They stay on the phone. */
  | "cardio-routine"
  | "cardio-draft"
  | "plan"
  | "workout"
  | "running"
  /** What hurt in a workout that was thrown away. A `WorkoutRecord`, only for the next weight. */
  | "lost-pain"
  | "mark"
  | "injury"
  | "hold"
  | "snapshot"
  | "program"
  | "comeback"
  /** A finished cardio workout, the running one, and what cardio keeps about the person. */
  | "cardio"
  | "cardio-running"
  | "cardio-you";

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

/**
 * A row or link that this version of the app can't read. It stays in the file,
 * and the next version tries again.
 */
export type Unreadable = {
  kind: Kind;
  id: string;
  /** 0 for a link, and so is `change`. */
  shape: number;
  change: number;
  /** As it is in the file. For a link its `original`. */
  text: string;
  /** Null for a row. */
  link: {
    account: string;
    serverId: string | null;
    state: Link["state"];
    sentChange: number;
    revision: number | null;
  } | null;
};

/** Everything a person trains, on this phone. */
export interface LocalStore {
  /** Null for a missing, deleted or unreadable row. */
  get<T>(kind: Kind, id: string): Promise<T | null>;
  /** Without deleted rows, in the order of the ids. Leaves out unreadable rows. */
  list<T>(kind: Kind): Promise<T[]>;
  /**
   * As `list`, but only the workouts with a `date` of this day or later. The others aren't loaded.
   * One without a date comes too, so that the caller can log it.
   */
  workoutsSince(day: string): Promise<unknown[]>;
  /**
   * How often workouts were written since the app started. What was calculated from the workouts
   * still fits while it is the same.
   */
  workoutWrites(): number;
  /** Also a tombstone. Null for a missing or unreadable row. */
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
  /**
   * Of all accounts, also without a row. Leaves out unreadable links, so a
   * missing entry doesn't mean that there is no link.
   */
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
   * ids. Leaves out an unreadable row, and a row whose link can't be read, because
   * without its link it would be created twice.
   */
  waiting(account: string, kind: Kind): Promise<Waiting[]>;
  /** The rows and links that the other methods leave out, of all kinds without `kinds`. */
  unreadable(kinds?: Kind[]): Promise<Unreadable[]>;
}
