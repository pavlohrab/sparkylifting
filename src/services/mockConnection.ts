import type { ConnectionServices } from "./connectionTypes";
import { liveConnection, newTurns } from "./liveConnection";
import type { Answer, Phone } from "./liveConnection";

const SERVER = { address: "https://fitness.example", key: "made-up-key" };
const ACCOUNT = "account-1";

/** The live one with a made-up server, and without a file or a request. */
export function mockConnection(
  start: { connected?: boolean; readOnly?: boolean; offline?: boolean; version?: string } = {},
): ConnectionServices {
  const { connected = false, readOnly = false, offline = false, version = "1.14.1" } = start;
  let saved = connected ? SERVER : null;
  let account: unknown = connected ? ACCOUNT : null;

  function answer(key: string, path: string): Answer {
    if (path === "/api/version/current") return { status: 200, body: { version } };
    if (key !== SERVER.key) return { status: 401, body: { error: "Authentication required." } };
    if (path === "/api/identity/user")
      return { status: 200, body: { authenticatedUserId: ACCOUNT } };
    if (readOnly) return { status: 403, body: { error: "This API key is read-only." } };
    if (path === "/api/workout-presets") return { status: 400, body: {} };
    return { status: 200, body: {} };
  }

  const phone: Phone = {
    ask: async ({ address, key }, path) => {
      if (offline || !`${address}/`.startsWith(`${SERVER.address}/`)) return null;
      // Any other address there is a page of the web app.
      return address === SERVER.address ? answer(key, path) : { status: 200, body: undefined };
    },
    isOffline: async () => offline,
    savedServer: async () => saved,
    saveServer: async (server) => {
      saved = server;
    },
    turns: newTurns(),
  };

  return liveConnection(
    {
      get: async <T>() => account as T | null,
      write: async (changes) => {
        for (const { value } of changes) account = value;
        return true;
      },
    },
    phone,
  );
}
