import { getNetworkStateAsync, NetworkStateType } from "expo-network";
import { addLog } from "../log";
import { ApiError, request, savedServer, saveServer } from "../sync/http";
import type { Server } from "../sync/http";
import type { ConnectionServices, ConnectResult } from "./connectionTypes";
import type { LocalStore } from "./store/storeTypes";

/** The oldest SparkyFitness that we work with. */
const OLDEST = [1, 14, 1] as const;

/** `body` is undefined when it isn't JSON. */
export type Answer = { status: number; body: unknown };

/** What a connection needs from the phone. */
export interface Phone {
  /** With a body it's a POST. Null when no answer came. */
  ask(server: Server, path: string, body?: unknown): Promise<Answer | null>;
  isOffline(): Promise<boolean>;
  savedServer(): Promise<Server | null>;
  saveServer(server: Server | null): Promise<void>;
  /** Shared by all services on this phone. */
  turns: {
    /** The number of the newest connect or disconnect. */
    newest: number;
    /** The number of the one that was saved last. */
    saved: number;
    /** Ends with the last read or write of the server and its account. */
    before: Promise<unknown>;
  };
}

export const newTurns = (): Phone["turns"] => ({
  newest: 0,
  saved: 0,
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

/** With https://, and without spaces, a slash at the end, or what follows a ? or #. */
function cleanAddress(typed: string): string | null {
  const address = typed.trim().replace(/[?#].*$/s, "");
  const [, scheme = "https", rest = ""] = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(.*)$/is.exec(address)!;
  const clean = rest.replace(/\/+$/, "");
  return scheme.toLowerCase() === "https" && /^[^/]/.test(clean) ? `https://${clean}` : null;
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
  const noAnswer = async () => failed((await on.isOffline()) ? "offline" : "address");
  const refused = ({ status, body }: Answer) => {
    if (status === 401) return failed("key");
    const readOnly = status === 403 && field(body, "error") === "This API key is read-only.";
    return failed(readOnly ? "readOnly" : "address");
  };

  let address = cleanAddress(typed);
  if (!address) return failed("address");
  if (await on.isOffline()) return failed("offline");
  const key = apiKey.trim();

  // A pasted address can end in /api or in a page of the web app, and a server can be in a
  // folder. So we go up a folder until a server answers with its version.
  let version: string | null = null;
  let numbers: RegExpExecArray | null = null;
  while (!numbers) {
    const answer = await on.ask({ address, key }, "/api/version/current");
    if (!answer) return noAnswer();
    if (answer.status === 401) return failed("key");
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
  if (!write) return noAnswer();
  if (write.status !== 400) return refused(write);

  const user = await on.ask(server, "/api/identity/user");
  if (!user) return noAnswer();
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

  /** Saves in the order of the taps. False when a later one was saved already. */
  const save = (tap: number, work: () => Promise<void>) =>
    inTurn(async () => {
      if (tap < turns.saved) return false;
      turns.saved = tap;
      await work();
      return true;
    });

  const setAccount = (value: string | null) =>
    store.write([{ kind: "setting", id: "account", value }]);

  async function sendTimeZone(server: Server): Promise<void> {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // The log has it when this fails.
    await on.ask(server, "/api/user-preferences/bootstrap-timezone", { timezone });
  }

  return {
    connect: async (address, apiKey) => {
      const tap = ++turns.newest;
      const checked = await check(on, address, apiKey);
      if (!checked.ok) return checked;
      const { version, server, account } = checked;
      const isSaved = await save(tap, async () => {
        // First without a server, so it never stands next to the account of another one.
        await on.saveServer(null);
        await setAccount(account);
        await on.saveServer(server);
      });
      if (isSaved) await sendTimeZone(server);
      return { ok: true, version };
    },
    disconnect: async () => {
      await save(++turns.newest, async () => {
        await on.saveServer(null);
        await setAccount(null);
      });
    },
    account: () =>
      inTurn(async () =>
        (await on.savedServer()) ? await store.get<string>("setting", "account") : null,
      ),
    onStart: async () => {
      try {
        const server = await inTurn(on.savedServer);
        if (server) await sendTimeZone(server);
      } catch {
        addLog("[Lifting] Could not send the time zone", "WARNING");
      }
    },
  };
}
