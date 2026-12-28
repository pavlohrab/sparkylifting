import { getNetworkStateAsync, NetworkStateType } from "expo-network";
import { addLog } from "../log";
import { ApiError, NoAnswerError, request, savedServer, saveServer } from "../sync/http";
import type { Server } from "../sync/http";
import { OLDEST_VERSION } from "./connectionTypes";
import type { ConnectionServices, ConnectResult } from "./connectionTypes";
import type { LocalStore } from "./store/storeTypes";

// The copy of the data leaves this server out
export { savedServer };

const OLDEST = OLDEST_VERSION.split(".").map(Number);

/** `body` is undefined when it isn't JSON. */
export type Answer = { status: number; body: unknown };

/** What a connection needs from the phone. */
export interface Phone {
  /** With a body it's a POST. Null when no answer came, `late` when the time limit is over. */
  ask(server: Server, path: string, body?: unknown): Promise<Answer | "late" | null>;
  isOffline(): Promise<boolean>;
  savedServer(): Promise<Server | null>;
  saveServer(server: Server | null): Promise<void>;
  /** Shared by all services on this phone. */
  turns: {
    /** The number of the newest connect or disconnect. */
    newest: number;
    /** Ends with the last read or write of the server and its account. */
    before: Promise<unknown>;
  };
}

export const newTurns = (): Phone["turns"] => ({
  newest: 0,
  before: Promise.resolve(),
});

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const phone: Phone = {
  ask: async (server, path, body) => {
    try {
      const method = body === undefined ? "GET" : "POST";
      return { status: 200, body: await request<unknown>(path, { method, body, server }) };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.statusCode, body: parsed(error.body) };
      if (error instanceof NoAnswerError && error.isLate) return "late";
      return error instanceof SyntaxError ? { status: 200, body: undefined } : null;
    }
  },
  isOffline: async () => {
    try {
      const { isConnected, type } = await getNetworkStateAsync();
      return isConnected === false && type !== NetworkStateType.UNKNOWN;
    } catch {
      return false;
    }
  },
  savedServer,
  saveServer,
  turns: newTurns(),
};

/**
 * With https://, and without spaces, a slash at the end, or what follows a ? or #. Null with a
 * user name, because the host is then not what it looks like.
 */
function cleanAddress(typed: string): string | null {
  const address = typed.trim().replace(/[?#].*$/s, "");
  const [, scheme = "https", rest = ""] = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(.*)$/is.exec(address)!;
  const [, host = "", folder = ""] = /^([^/@\\\s]+?)\.?((?::\d+)?(?:\/[^\\]*)?)$/.exec(rest) ?? [];
  if (scheme.toLowerCase() !== "https" || !host) return null;
  return `https://${host}${folder}`.replace(/\/+$/, "");
}

/** The address without its last folder, or null when it has none. */
const parentOf = (address: string) => /^(https:\/\/.+?)\/+[^/]*$/.exec(address)?.[1] ?? null;

const field = (body: unknown, name: string): string | null => {
  const value = (body as Record<string, unknown> | null | undefined)?.[name];
  return typeof value === "string" && value !== "" ? value : null;
};

function isTooOld(version: number[]): boolean {
  const i = OLDEST.findIndex((part, at) => version[at] !== part);
  return i >= 0 && version[i]! < OLDEST[i]!;
}

type Failure = Extract<ConnectResult, { ok: false }>;
type Checked = { ok: true; version: string; server: Server; account: string };

/** Asks the server and saves nothing. */
async function check(on: Phone, typed: string, apiKey: string): Promise<Checked | Failure> {
  const failed = (reason: Failure["reason"]): Failure => ({ ok: false, reason });
  // Too late, and we can't know if the server is slow or the address is wrong.
  const noAnswer = async (late: "late" | null) =>
    failed((await on.isOffline()) ? "offline" : late ? "silent" : "address");
  const refused = ({ status, body }: Answer) => {
    if (status === 429 || status >= 500) return failed("busy");
    if (status === 401) return failed("key");
    if (status !== 403) return failed("address");
    // Any other 403 is a key that is switched off.
    return failed(field(body, "error") === "This API key is read-only." ? "readOnly" : "key");
  };

  if (/^\s*http:\/\//i.test(typed)) return failed("https");
  let address = cleanAddress(typed);
  if (!address) return failed("address");
  if (await on.isOffline()) return failed("offline");
  const key = apiKey.trim();
  // No key has a space or a character outside ASCII, and a header can't carry one.
  if (!/^[!-~]+$/.test(key)) return failed("key");

  // A pasted address can end in /api or in a page of the web app, and a server can be in a
  // folder. So we go up a folder until a server answers with its version. Only that one gets
  // the key, because another app can be in the folder above.
  let version: string | null = null;
  let numbers: RegExpExecArray | null = null;
  while (!numbers) {
    const answer = await on.ask({ address, key: "" }, "/api/version/current");
    if (!answer || answer === "late") return noAnswer(answer);
    if (answer.status === 429 || answer.status >= 500) return refused(answer);
    version = answer.status === 200 ? field(answer.body, "version") : null;
    numbers = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version ?? "");
    if (numbers) break;
    address = parentOf(address);
    if (!address) return failed("address");
  }
  if (isTooOld(numbers.slice(1).map(Number))) return failed("version");

  const server = { address, key };
  // Creates nothing: a key that can write gets a 400 for the empty preset.
  const write = await on.ask(server, "/api/workout-presets", {});
  if (!write || write === "late") return noAnswer(write);
  if (write.status !== 400) return refused(write);

  const user = await on.ask(server, "/api/identity/user");
  if (!user || user === "late") return noAnswer(user);
  const account = user.status === 200 ? field(user.body, "authenticatedUserId") : null;
  return account ? { ok: true, version: version!, server, account } : refused(user);
}

export function liveConnection(
  store: Pick<LocalStore, "get" | "write">,
  on: Phone = phone,
): ConnectionServices {
  const { turns } = on;

  /** Reads and writes of the server and its account run one after another. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const run = turns.before.then(work);
    turns.before = run.catch(() => {});
    return run;
  }

  async function save(server: Server | null, account: string | null): Promise<void> {
    // First without a server, so it never stands next to the account of another one.
    await on.saveServer(null);
    await store.write([{ kind: "setting", id: "account", value: account }]);
    if (server) await on.saveServer(server);
  }

  /** Not connected when that fails too. Never throws. */
  async function putBack(server: Server | null, account: string | null): Promise<void> {
    try {
      const now = await on.savedServer();
      const isThere = now?.address === server?.address && now?.key === server?.key;
      // A write that failed can still have saved the new server.
      if (now && !isThere) await on.saveServer(null);
      await store.write([{ kind: "setting", id: "account", value: account }]);
      if (server && !isThere) await on.saveServer(server);
    } catch {
      addLog("[Lifting] Could not put back the connection", "ERROR");
      // Each by itself, because without one of them the person isn't connected.
      await on.saveServer(null).catch(() => {});
      await store.write([{ kind: "setting", id: "account", value: null }]).catch(() => {});
    }
  }

  async function sendTimeZone(server: Server): Promise<void> {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // The log has it when this fails.
    await on.ask(server, "/api/user-preferences/bootstrap-timezone", { timezone });
  }

  return {
    connect: async (address, apiKey) => {
      const tap = ++turns.newest;
      const isStopped = () => tap !== turns.newest;
      const checked = await check(on, address, apiKey);
      if (isStopped()) return { ok: false, reason: "stopped" };
      if (!checked.ok) return checked;
      const { version, server, account } = checked;
      const failure = await inTurn(async (): Promise<Failure["reason"] | null> => {
        if (isStopped()) return "stopped";
        const before = await on.savedServer();
        let accountBefore: string | null;
        try {
          accountBefore = await store.get<string>("setting", "account");
        } catch {
          return "phone";
        }
        let isSaved = true;
        try {
          await save(server, account);
        } catch {
          // The error isn't in the log, because its text could have the key.
          addLog("[Lifting] Could not save the connection", "ERROR");
          isSaved = false;
        }
        if (isSaved && !isStopped()) return null;
        await putBack(before, accountBefore);
        return isStopped() ? "stopped" : "phone";
      });
      if (failure) return { ok: false, reason: failure };
      // Nobody waits for it, because the connection is there without it.
      void sendTimeZone(server);
      return { ok: true, version };
    },
    disconnect: async () => {
      turns.newest += 1;
      await inTurn(() => save(null, null));
    },
    address: () => inTurn(async () => (await on.savedServer())?.address ?? null),
    account: () =>
      inTurn(async () =>
        (await on.savedServer()) ? await store.get<string>("setting", "account") : null,
      ),
    onStart: async () => {
      try {
        const server = await inTurn(async () => {
          const saved = await on.savedServer();
          // Without an account the person looks disconnected, so the key stays on the phone.
          return saved && (await store.get<string>("setting", "account")) ? saved : null;
        });
        if (server) await sendTimeZone(server);
      } catch {
        addLog("[Lifting] Could not send the time zone", "WARNING");
      }
    },
  };
}
