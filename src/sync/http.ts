/** The only way to the person's SparkyFitness server. */
import * as SecureStore from "expo-secure-store";
import { addLog } from "../log";

export type Server = {
  /** With https:// and without a slash at the end. */
  address: string;
  /** Empty when the server isn't known yet. It is then left out. */
  key: string;
};

/** The server refused. A server that didn't answer gives a `NoAnswerError`. */
export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly body: string,
  ) {
    super(`The server answered ${statusCode}`);
    this.name = "ApiError";
  }
}

export class NoAnswerError extends Error {
  override readonly name = "NoAnswerError";
  constructor(
    message?: string,
    /** The time limit is over. */
    readonly isLate = false,
  ) {
    super(message);
  }
}

type Options = {
  method?: "GET" | "POST" | "PUT" | "DELETE" | undefined;
  body?: unknown;
  timeoutMs?: number | undefined;
  /** The saved one when left out. */
  server?: Server | undefined;
};

/** One entry, so a key never stands without its address. */
const ENTRY = "sparkylifting.server";

/** Null when none is saved, or when it can't be read, as on a new phone with a copy of the files. */
export async function savedServer(): Promise<Server | null> {
  try {
    const text = await SecureStore.getItemAsync(ENTRY);
    if (!text) return null;
    const { address, key } = JSON.parse(text) as Partial<Server>;
    if (typeof address === "string" && typeof key === "string") return { address, key };
  } catch {
    // Its text could have the key.
  }
  addLog("[Lifting] Could not read the saved server", "ERROR");
  return null;
}

/** Null forgets it. */
export async function saveServer(server: Server | null): Promise<void> {
  if (!server) return SecureStore.deleteItemAsync(ENTRY);
  const { address, key } = server;
  await SecureStore.setItemAsync(ENTRY, JSON.stringify({ address, key }));
}

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/services/api/apiClient.ts
// Copyright and license: see LICENSE. Changes: one server, a form as the body, the time limit
// also for the body of the answer, and no address, key or body in the log or an error.
export async function request<T>(path: string, options: Options = {}): Promise<T> {
  const { method = "GET", body, timeoutMs = 30_000 } = options;
  const server = options.server ?? (await savedServer());
  if (!server) throw new Error("No server is saved");
  if (!server.address.startsWith("https://")) throw new Error("The address needs https://");

  const name = `${method} ${path}`;
  const isForm = body instanceof FormData;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${server.address}${path}`, {
      method,
      signal: stop.signal,
      credentials: "omit",
      // Another address could be of another host, and Android leaves out the key there.
      redirect: "manual",
      ...(method === "GET" ? { cache: "no-store" as const } : {}),
      headers: {
        ...(server.key ? { Authorization: `Bearer ${server.key}` } : {}),
        // The fetch of Expo doesn't read `cache`.
        ...(method === "GET" ? { "Cache-Control": "no-store" } : {}),
        ...(body === undefined || isForm ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
    });
    text = await response.text();
  } catch {
    addLog(`[Lifting] ${name}: no answer`, "WARNING");
    // Without the first error, which can name the address.
    throw new NoAnswerError(`No answer to ${name}`, stop.signal.aborted);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    addLog(`[Lifting] ${name}: ${response.status}`, "WARNING");
    throw new ApiError(response.status, text);
  }
  if (text === "") return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    addLog(`[Lifting] ${name}: ${response.status}, but not JSON`, "WARNING");
    throw new SyntaxError(`The answer to ${name} isn't JSON`);
  }
}
