import type { Running } from "../../cardio/services/types";
import { isArea, musclesOf, type Mark } from "../../core/body";
import type { Db, SqlParam } from "./db";
import { countWorkoutWrite, inTurn, newestShape, reshaped } from "./openStore";
import { STEPS } from "./steps";
import type { Steps } from "./steps";
import type { Kind, Link, LinkChange, LocalStore, Row, Unreadable } from "./storeTypes";

/** Everything a person has on the phone, as it is in the file of a copy. */
export type Backup = {
  app: "sparkylifting";
  /** The version of the store's file, so an older copy goes through the same steps. */
  version: number;
  rows: Row[];
  links: LinkChange[];
  /** Goes along as text, because a later version of the app may read it. */
  unreadable: Unreadable[];
};

/**
 * What belongs to this phone: the running workout, the account, the Health Connect switch and what
 * was written there, and any setting that looks like an address or a key. No copy has it, and no copy replaces it.
 */
function isOfPhone(kind: Kind, id: string, text: string): boolean {
  if (kind === "running" || kind === "cardio-running") return true;
  if (kind !== "setting") return false;
  if (id === "health" || id.startsWith("health:")) return true;
  return /\b(account|address|server|key|token)\b/i.test(id) || /https?:\/\//i.test(text);
}

/**
 * How far the history was read. It isn't brought back, so that the next sync reads all of it and
 * finds the workouts that the server got since the copy.
 */
const isReadSoFar = (kind: Kind, id: string) => kind === "setting" && id.startsWith("pull:");

/** The start of an address, up to a picture that SparkyFitness keeps itself. */
const OWN_PICTURE =
  /https?:\/\/(?:(?!https?:)[^\s"\\])+?(?=(?:\/api)?\/uploads\/(?:exercise|gym_machine))/gi;

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Server = { address: string; key: string };

/**
 * JSON without the address and the key of the person's server. Its answers can have the address, as
 * in the picture of an exercise. The path stays, because the server knows it without the address.
 */
function withoutServer(json: string, server: Server | null): string {
  // Also of a server that the person has disconnected.
  const text = json.replace(OWN_PICTURE, "");
  if (!server) return text;
  const [, host = "", folder = ""] = /^https:\/\/([^/]+)(.*)$/.exec(server.address) ?? [];
  // Without https:// only a name with a dot, because `fit` is also a word. In JSON a new line is \n.
  const start = host.includes(".") ? "(?:https?://|(?<![\\w-])|(?<=\\\\[nrt]))" : "https?://";
  const end = "(?![\\w-])";
  const address = new RegExp(`${start}${literal(host)}${end}(?:${literal(folder)}${end})?`, "gi");
  return text.replace(address, "").replaceAll(JSON.stringify(server.key).slice(1, -1), "");
}

/** The JSON of a copy. `server`: the saved one, which stays out of every text. */
export async function writeBackup(
  store: LocalStore,
  server: Server | null,
  steps: Steps = STEPS,
): Promise<string> {
  const [rows, links, unreadable] = await Promise.all([
    store.rows(),
    store.links(),
    store.unreadable(),
  ]);
  const backup: Backup = {
    app: "sparkylifting",
    version: steps.sql.length,
    rows: rows.filter(({ kind, id, value }) => !isOfPhone(kind, id, JSON.stringify(value))),
    links,
    unreadable: unreadable.filter(({ kind, id, text, link }) => link || !isOfPhone(kind, id, text)),
  };
  return withoutServer(JSON.stringify(backup), server);
}

type Fields = Record<string, unknown>;

/** Something in the file isn't as we write it. */
class Broken extends Error {}

function check(isGood: boolean): asserts isGood {
  if (!isGood) throw new Broken();
}

function fieldsOf(value: unknown): Fields {
  check(typeof value === "object" && value !== null);
  return value as Fields;
}

function listOf(value: unknown): Fields[] {
  check(Array.isArray(value));
  return value.map(fieldsOf);
}

const isCount = (value: unknown, least: number): value is number =>
  Number.isSafeInteger(value) && (value as number) >= least;

const STATES: Record<Link["state"], true> = {
  sending: true,
  linked: true,
  deleting: true,
  kept: true,
};

/** What a row and a link have in common. */
function nameOf({ kind, id }: Fields): { kind: Kind; id: string } {
  check(typeof kind === "string" && typeof id === "string");
  return { kind: kind as Kind, id };
}

function countsOf({ shape, change }: Fields): { shape: number; change: number } {
  check(isCount(shape, 1) && isCount(change, 1));
  return { shape, change };
}

function linkOf({ serverId, state, sentChange, revision }: Fields): Omit<Link, "original"> {
  check(serverId === null || typeof serverId === "string");
  check(typeof state === "string" && Object.hasOwn(STATES, state));
  check(isCount(sentChange, 0));
  check(revision === null || Number.isSafeInteger(revision));
  return {
    serverId,
    state: state as Link["state"],
    sentChange,
    revision: revision as number | null,
  };
}

function accountOf({ account }: Fields): string {
  check(typeof account === "string");
  return account;
}

function toBackup(file: Fields, steps: Steps): Backup {
  const version = steps.sql.length;
  const backup: Backup = { app: "sparkylifting", version, rows: [], links: [], unreadable: [] };
  const isOld = file.version !== version;

  /** As opening an older file does it. What doesn't get the newest shape keeps its text. */
  const addText = (row: Omit<Unreadable, "link">) => {
    const newest = newestShape(steps, row.kind);
    const text = isOld && row.shape < newest ? reshaped(steps, row) : null;
    if (text === null) backup.unreadable.push({ ...row, link: null });
    else backup.rows.push({ ...row, value: JSON.parse(text), shape: newest, deleted: false });
  };

  for (const row of listOf(file.rows)) {
    const { kind, id } = nameOf(row);
    const { shape, change } = countsOf(row);
    const { value } = row;
    check(value !== undefined);
    const newest = newestShape(steps, kind);
    if (value === null) {
      backup.rows.push({ kind, id, value, shape: isOld ? newest : shape, change, deleted: true });
    } else if (shape === newest) {
      backup.rows.push({ kind, id, value, shape, change, deleted: false });
    } else addText({ kind, id, shape, change, text: JSON.stringify(value) });
  }
  for (const one of listOf(file.links)) {
    const link = fieldsOf(one.link);
    check(link.original !== undefined);
    backup.links.push({
      account: accountOf(one),
      ...nameOf(one),
      link: { ...linkOf(link), original: link.original },
    });
  }
  for (const one of listOf(file.unreadable)) {
    const { text } = one;
    check(typeof text === "string");
    if (one.link === null) addText({ ...nameOf(one), ...countsOf(one), text });
    else {
      const link = fieldsOf(one.link);
      backup.unreadable.push({
        ...nameOf(one),
        shape: 0,
        change: 0,
        text,
        link: { account: accountOf(link), ...linkOf(link) },
      });
    }
  }
  return backup;
}

/** The table has each row and each link once, so a second one would stop `replaceAll`. */
function hasNoTwins({ rows, links, unreadable }: Backup): boolean {
  const names = [
    ...rows.map(({ kind, id }) => [kind, id]),
    ...links.map(({ account, kind, id }) => [kind, id, account]),
    ...unreadable.map(({ kind, id, link }) => (link ? [kind, id, link.account] : [kind, id])),
  ].map((name) => JSON.stringify(name));
  return new Set(names).size === names.length;
}

/** `newer`: a newer version of the app wrote it. `broken`: it isn't a whole copy of ours. */
export function readBackup(
  text: string,
  steps: Steps = STEPS,
): Backup | { problem: "broken" | "newer" } {
  try {
    const file = fieldsOf(JSON.parse(text));
    check(file.app === "sparkylifting" && isCount(file.version, 1));
    // Before the rest, which can look different in a newer version.
    if (file.version > steps.sql.length) return { problem: "newer" };
    const backup = toBackup(file, steps);
    check(hasNoTwins(backup));
    return backup;
  } catch {
    // Without the message, which can quote the file.
    return { problem: "broken" };
  }
}

/** The rows of the table, with the readable ones as text again. */
const textRows = ({ rows, unreadable }: Backup) => [
  ...rows.map(({ kind, id, value, shape, change, deleted }) => {
    return { kind, id, text: deleted ? null : JSON.stringify(value), shape, change };
  }),
  ...unreadable.filter(({ link }) => !link),
];

const textLinks = ({ links, unreadable }: Backup) => [
  ...links.flatMap(({ link, ...one }) =>
    link ? [{ ...one, ...link, original: JSON.stringify(link.original) }] : [],
  ),
  ...unreadable.flatMap(({ kind, id, text, link }) =>
    link ? [{ kind, id, ...link, original: text }] : [],
  ),
];

type MarkRow = { id: string; value: string; shape: number; change: number };

/**
 * The open pains of the cardio workouts that stay on the phone: the marks that they opened, and
 * those of the muscle that they say hurt, which an earlier mark can have held.
 */
async function cardioPains(tx: Db): Promise<{ mark: Mark; row: MarkRow }[]> {
  const workouts = await tx.all<{ value: string }>(
    "SELECT value FROM store_rows WHERE kind IN ('cardio', 'cardio-running') AND value IS NOT NULL",
  );
  const opened = new Set<string>();
  const muscles = new Set<string>();
  for (const { value } of workouts) {
    const { marked, hurt } = JSON.parse(value) as Pick<Running, "marked" | "hurt">;
    marked?.opened.forEach((id) => opened.add(id));
    if (hurt && isArea(hurt)) musclesOf(hurt).forEach((muscle) => muscles.add(muscle));
  }
  const rows = await tx.all<MarkRow>(
    "SELECT id, value, shape, change FROM store_rows WHERE kind = 'mark' AND value IS NOT NULL",
  );
  return rows
    .map((row) => ({ mark: JSON.parse(row.value) as Mark, row }))
    .filter(({ mark }) => mark.kind === "hurt" && mark.to === null)
    .filter(({ mark }) => opened.has(mark.id) || muscles.has(mark.muscle));
}

let replacing = 0;

/**
 * One more as a copy begins to replace the file and one more as it ends, so odd in between. Who
 * read the file at another number, or at an odd one, must not write what it knows.
 */
export const replacements = () => replacing;

/**
 * All or nothing, with every `change` as it is in the copy. `db` is the one of the open store, so
 * its writes wait. One that throws may still be saved, as in `LocalStore.write`.
 */
export async function replaceAll(db: Db, backup: Backup): Promise<void> {
  // Before the turn comes, so that a write that is asked for from now on is refused
  replacing += 1;
  try {
    await inTurn(db, () =>
      db.transaction(async (tx) => {
        const file = await tx.first<{ user_version: number }>("PRAGMA user_version");
        if (file?.user_version !== backup.version) {
          throw new Error(`The copy has version ${backup.version}, and the file another one`);
        }
        const remove = (where: string, params?: SqlParam[]) =>
          tx.run(`DELETE FROM store_rows WHERE ${where}`, params);
        // A copy without cardio is from before it, or has none: the workouts on the phone stay
        const hasCardio = backup.rows.some(
          ({ kind }) => kind === "cardio" || kind === "cardio-you",
        );
        // Its routines stay only when the copy has nothing of cardio, because it brings its own
        const hasAny = backup.rows.some(({ kind }) => kind.startsWith("cardio"));
        const kept =
          (hasCardio ? "" : ", 'cardio', 'cardio-you'") +
          (hasAny ? "" : ", 'cardio-routine', 'cardio-draft'");
        const pains = hasCardio ? [] : await cardioPains(tx);
        await remove(`kind NOT IN ('running', 'cardio-running', 'setting'${kept})`);
        const settings = await tx.all<{ id: string; value: string | null }>(
          "SELECT id, value FROM store_rows WHERE kind = 'setting'",
        );
        for (const { id, value } of settings) {
          if (!isOfPhone("setting", id, value ?? "")) {
            await remove("kind = 'setting' AND id = ?", [id]);
          }
        }
        // With the links of the workouts that stay, or a delete of one would never be sent
        const gone = hasCardio ? "" : " WHERE kind NOT IN ('cardio', 'cardio-you')";
        await tx.run(`DELETE FROM store_links${gone}`);
        for (const { kind, id, text, shape, change } of textRows(backup)) {
          if (isOfPhone(kind, id, text ?? "") || isReadSoFar(kind, id)) continue;
          await tx.run(
            "INSERT INTO store_rows (kind, id, value, shape, change) VALUES (?, ?, ?, ?, ?)",
            [kind, id, text, shape, change],
          );
        }
        // Once: not where the copy has a pain for the muscle
        for (const { mark, row } of pains) {
          const there = await tx.first<{ id: string }>(
            `SELECT id FROM store_rows WHERE kind = 'mark' AND json_extract(value, '$.muscle') = ?
               AND json_extract(value, '$.kind') = 'hurt' AND json_extract(value, '$.to') IS NULL`,
            [mark.muscle],
          );
          if (there) continue;
          await tx.run(
            "INSERT OR REPLACE INTO store_rows (kind, id, value, shape, change) VALUES ('mark', ?, ?, ?, ?)",
            [row.id, row.value, row.shape, row.change],
          );
        }
        for (const one of textLinks(backup)) {
          await tx.run(
            `INSERT OR IGNORE INTO store_links
               (account, kind, id, server_id, state, sent_change, revision, original)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              one.account,
              one.kind,
              one.id,
              one.serverId,
              one.state,
              one.sentChange,
              one.revision,
              one.original,
            ],
          );
        }
      }),
    );
  } finally {
    replacing += 1;
    // Also after an error, because the write may still be saved.
    countWorkoutWrite(db);
  }
}
