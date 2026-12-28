import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getNetworkStateAsync } from "expo-network";
import { addLog } from "../src/log";
import type { ConnectionServices, ConnectResult } from "../src/services/connectionTypes";
import { liveConnection } from "../src/services/liveConnection";
import { mockConnection } from "../src/services/mockConnection";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { savedServer, saveServer } from "../src/sync/http";
import { secrets, secureStore } from "./helpers/secureStore";
import { createFileTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-secure-store", () => require("./helpers/secureStore").secureStore);
jest.mock("expo-network", () => ({
  NetworkStateType: { NONE: "NONE", UNKNOWN: "UNKNOWN" },
  getNetworkStateAsync: jest.fn(),
}));

const ADDRESS = "https://fitness.example";
const KEY = "made-up-key";
const ACCOUNT = "account-1";
const VERSION = "/api/version/current";
const PRESETS = "/api/workout-presets";
const USER = "/api/identity/user";
const ZONE = "/api/user-preferences/bootstrap-timezone";

type Answer = { status: number; body?: unknown };
const json = ({ status, body }: Answer) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body ?? {}), { status });

/** The answers of the server at ADDRESS. A test changes one. */
let answers: Record<string, () => Answer | Promise<Answer>>;
/** The folder of the server. */
let folder: string;
const PAGE = { status: 200, body: "<!doctype html><html></html>" };

const send = jest.fn(async (url: string, { headers }: RequestInit) => {
  if (!url.startsWith(ADDRESS)) throw new TypeError(`Unable to resolve host ${url}`);
  const path = url.slice(ADDRESS.length);
  const known = path.startsWith(folder) ? answers[path.slice(folder.length)] : undefined;
  // As the real one: an unknown path under /api asks for a key first, and any other is the web app.
  if (known) return json(await known());
  const status = new Headers(headers).has("Authorization") ? 404 : 401;
  return json(path.startsWith(`${folder}/api/`) ? { status } : PAGE);
});
const calls = (path?: string) =>
  send.mock.calls
    .map(([url, { method, body }]) => ({ url, method, body }))
    .filter(({ url }) => !path || url.endsWith(path));

let files: string;
let db: Awaited<ReturnType<typeof createFileTestDb>>;
let store: LocalStore;
let connection: ConnectionServices;

const realFetch = global.fetch;
beforeEach(async () => {
  jest.clearAllMocks();
  secrets.clear();
  global.fetch = send as unknown as typeof fetch;
  jest.mocked(getNetworkStateAsync).mockResolvedValue({ isConnected: true } as never);
  folder = "";
  answers = {
    [VERSION]: () => ({ status: 200, body: { version: "1.14.1" } }),
    [PRESETS]: () => ({ status: 400, body: { error: "Invalid workout preset payload." } }),
    [USER]: () => ({ status: 200, body: { authenticatedUserId: ACCOUNT, activeUserId: "other" } }),
    [ZONE]: () => ({ status: 200, body: {} }),
  };
  files = mkdtempSync(join(tmpdir(), "connection-"));
  db = await createFileTestDb(join(files, "store.db"));
  store = await openStore(db);
  connection = liveConnection(store);
});
afterEach(() => {
  global.fetch = realFetch;
  db.close();
  rmSync(files, { recursive: true });
});

async function expectNothingSaved() {
  expect(secrets.size).toBe(0);
  expect(await store.rows()).toEqual([]);
  expect(calls(ZONE)).toEqual([]);
}

test("the three questions in order, then the time zone", async () => {
  expect(await connection.connect(ADDRESS, KEY)).toEqual({ ok: true, version: "1.14.1" });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  expect(zone).toBeTruthy();
  expect(calls()).toEqual([
    { url: ADDRESS + VERSION, method: "GET", body: undefined },
    { url: ADDRESS + PRESETS, method: "POST", body: "{}" },
    { url: ADDRESS + USER, method: "GET", body: undefined },
    { url: ADDRESS + ZONE, method: "POST", body: JSON.stringify({ timezone: zone }) },
  ]);
  expect(await savedServer()).toEqual({ address: ADDRESS, key: KEY });
  expect((await store.row("setting", "account"))?.value).toBe(ACCOUNT);
});

test.each([
  "fitness.example",
  "  https://fitness.example// ",
  "HTTPS://fitness.example",
  "https://fitness.example/api",
  "https://fitness.example/api/",
  "https://fitness.example/settings",
  "https://fitness.example/reports/week?day=1#top",
  "https://fitness.example/?tab=1",
  "https://fitness.example.",
  "fitness.example./settings",
  "https://fitness.example/@me",
])("the address %j is that of the server", async (address) => {
  expect((await connection.connect(address, `  ${KEY}\n`)).ok).toBe(true);
  expect(await savedServer()).toEqual({ address: ADDRESS, key: KEY });
});

test.each(["", "/", "/api", "/diary/today"])("a server in a folder, with %j", async (end) => {
  folder = "/fitness";
  expect((await connection.connect(`${ADDRESS}/fitness${end}`, KEY)).ok).toBe(true);
  expect(await savedServer()).toEqual({ address: `${ADDRESS}/fitness`, key: KEY });
});

test.each([
  "ftp://fitness.example",
  "",
  " / ",
  "fitness example",
  "https://person:password@fitness.example",
  "https://fitness.example@other.example",
  "https://fitness.example\\@other.example",
])("the address %j gives address and sends nothing", async (address) => {
  expect(await connection.connect(address, KEY)).toEqual({ ok: false, reason: "address" });
  expect(send).not.toHaveBeenCalled();
  await expectNothingSaved();
});

test.each(["http://fitness.example", " HTTP://fitness.example/api "])(
  "the address %j needs https, and nothing is asked",
  async (address) => {
    expect(await connection.connect(address, KEY)).toEqual({ ok: false, reason: "https" });
    expect(send).not.toHaveBeenCalled();
    expect(getNetworkStateAsync).not.toHaveBeenCalled();
    await expectNothingSaved();
  },
);

test.each([VERSION, PRESETS, USER])(
  "no answer to %s within 30 seconds says that the server doesn’t answer",
  async (slow) => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
    let isAsked = false;
    global.fetch = ((url: string, init: RequestInit) => {
      if (!url.endsWith(slow)) return send(url, init);
      isAsked = true;
      return new Promise((_, reject) => {
        init.signal!.addEventListener("abort", () => reject(new Error("Aborted")));
      });
    }) as typeof fetch;
    const result = connection.connect(ADDRESS, KEY);
    while (!isAsked) await new Promise(setImmediate);
    await jest.advanceTimersByTimeAsync(30_000);
    expect(await result).toEqual({ ok: false, reason: "silent" });
    jest.useRealTimers();
    await expectNothingSaved();
  },
);

test.each(["192.168.1.5:3004", "Fitness.Example:8443/api"])(
  "the address %j keeps its port",
  async (address) => {
    await connection.connect(address, KEY);
    expect(calls()[0]!.url).toBe(`https://${address}${VERSION}`);
  },
);

test.each(["", " ", "made-up\nkey", "made-up-k\u00e9y"])(
  "the key %j gives key and sends nothing",
  async (key) => {
    expect(await connection.connect(ADDRESS, key)).toEqual({ ok: false, reason: "key" });
    expect(send).not.toHaveBeenCalled();
  },
);

const withKey = () =>
  send.mock.calls
    .filter(([, { headers }]) => new Headers(headers).has("Authorization"))
    .map(([url]) => url);

test("only a server that said its version gets the key", async () => {
  folder = "/fitness";
  await connection.connect(`${ADDRESS}/fitness/settings`, KEY);
  expect(withKey()).toEqual([PRESETS, USER, ZONE].map((path) => `${ADDRESS}/fitness${path}`));
  send.mockClear();
  // Another app, and one in the folder above it.
  await connection.connect(`${ADDRESS}/other/app`, KEY);
  expect(calls().length).toBeGreaterThan(1);
  expect(withKey()).toEqual([]);
});

test("an unknown host gives address after one request", async () => {
  expect(await connection.connect("https://unknown.example/a/b", KEY)).toEqual({
    ok: false,
    reason: "address",
  });
  expect(send).toHaveBeenCalledTimes(1);
  await expectNothingSaved();
});

const READ_ONLY = { status: 403, body: { error: "This API key is read-only." } };

test.each<[string, string, Answer, ConnectResult]>([
  ["a 401", PRESETS, { status: 401 }, { ok: false, reason: "key" }],
  ["a 401 for the user", USER, { status: 401 }, { ok: false, reason: "key" }],
  ["the 403 of a key that only reads", PRESETS, READ_ONLY, { ok: false, reason: "readOnly" }],
  [
    "a key that is switched off",
    PRESETS,
    { status: 403, body: { error: "API key is disabled." } },
    { ok: false, reason: "key" },
  ],
  ["another 403", USER, { status: 403, body: "no" }, { ok: false, reason: "key" }],
  ["too many requests", PRESETS, { status: 429 }, { ok: false, reason: "busy" }],
  ["a 429 for the version", VERSION, { status: 429 }, { ok: false, reason: "busy" }],
  ["a server that starts", VERSION, { status: 502, body: "no" }, { ok: false, reason: "busy" }],
  ["a 503", PRESETS, { status: 503 }, { ok: false, reason: "busy" }],
  ["a 500 for the user", USER, { status: 500 }, { ok: false, reason: "busy" }],
  ["another address", VERSION, { status: 302 }, { ok: false, reason: "address" }],
  ["a login in front", VERSION, { status: 401 }, { ok: false, reason: "address" }],
  ["a preset that was made", PRESETS, { status: 201 }, { ok: false, reason: "address" }],
  ["no presets", PRESETS, { status: 404 }, { ok: false, reason: "address" }],
  ["no user", USER, { status: 200, body: {} }, { ok: false, reason: "address" }],
  ["a page for the user", USER, PAGE, { ok: false, reason: "address" }],
  ["another site", VERSION, PAGE, { ok: false, reason: "address" }],
  ["a 404", VERSION, { status: 404 }, { ok: false, reason: "address" }],
  ["no version", VERSION, { status: 200, body: {} }, { ok: false, reason: "address" }],
  ["null", VERSION, { status: 200, body: "null" }, { ok: false, reason: "address" }],
])("%s", async (_, path, answer, result) => {
  answers[path] = () => answer;
  expect(await connection.connect(ADDRESS, KEY)).toEqual(result);
  await expectNothingSaved();
});

test.each([
  ["1.14.0", false],
  ["1.9.9", false],
  ["0.20.5", false],
  ["1.14.1", true],
  ["v1.14.1", true],
  ["1.14.10", true],
  ["1.15.0", true],
  ["2.0.0", true],
])("version %s: %s", async (version, ok) => {
  answers[VERSION] = () => ({ status: 200, body: { version } });
  expect(await connection.connect(ADDRESS, KEY)).toEqual(
    ok ? { ok, version } : { ok, reason: "version" },
  );
  if (!ok) await expectNothingSaved();
});

test("airplane mode gives offline", async () => {
  jest.mocked(getNetworkStateAsync).mockResolvedValue({ isConnected: false } as never);
  expect(await connection.connect(ADDRESS, KEY)).toEqual({ ok: false, reason: "offline" });
  expect(send).not.toHaveBeenCalled();
  await expectNothingSaved();
});

test("a connection that goes away halfway gives offline", async () => {
  answers[USER] = () => {
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ isConnected: false } as never);
    throw new TypeError("Network request failed");
  };
  expect(await connection.connect(ADDRESS, KEY)).toEqual({ ok: false, reason: "offline" });
  await expectNothingSaved();
});

test("a phone that can't say whether it has a connection counts as connected", async () => {
  jest.mocked(getNetworkStateAsync).mockRejectedValue(new Error("no"));
  expect((await connection.connect(ADDRESS, KEY)).ok).toBe(true);
});

test("a time zone that isn't taken goes to the log, and we are connected", async () => {
  answers[ZONE] = () => ({ status: 500 });
  expect((await connection.connect(ADDRESS, KEY)).ok).toBe(true);
  expect(await connection.account()).toBe(ACCOUNT);
  expect(jest.mocked(addLog).mock.calls.map(([text]) => text)).toContain(
    `[Lifting] POST ${ZONE}: 500`,
  );
});

test("no log line of a connection has the key or the address", async () => {
  answers[USER] = () => ({ status: 500, body: `${KEY} ${ADDRESS}` });
  await connection.connect(ADDRESS, KEY);
  const lines = JSON.stringify(jest.mocked(addLog).mock.calls);
  expect(lines).toContain(USER);
  expect(lines).not.toContain(KEY);
  expect(lines).not.toContain("fitness.example");
});

test("the account is there after opening the store again", async () => {
  expect(await connection.account()).toBeNull();
  await connection.connect(ADDRESS, KEY);
  expect(await connection.account()).toBe(ACCOUNT);
  expect(await liveConnection(await openStore(db)).account()).toBe(ACCOUNT);
});

test("there is no account without a saved server", async () => {
  await store.write([{ kind: "setting", id: "account", value: ACCOUNT }]);
  expect(await connection.account()).toBeNull();
});

test("a wrong key leaves the connection that was there", async () => {
  await connection.connect(ADDRESS, KEY);
  answers[PRESETS] = () => ({ status: 401 });
  expect((await connection.connect(ADDRESS, "wrong")).ok).toBe(false);
  expect(await savedServer()).toEqual({ address: ADDRESS, key: KEY });
  expect(await connection.account()).toBe(ACCOUNT);
});

test("disconnect leaves the routines, workouts and links", async () => {
  await store.write(
    [
      { kind: "routine", id: "r1", value: { id: "r1", name: "Push" } },
      { kind: "workout", id: "w1", value: { id: "w1" } },
      { kind: "setting", id: "started", value: true },
    ],
    [
      {
        account: ACCOUNT,
        kind: "routine",
        id: "r1",
        link: { serverId: "7", state: "linked", sentChange: 1, revision: null, original: {} },
      },
    ],
  );
  const kept = async () => ({
    rows: (await store.rows()).filter(({ id }) => id !== "account"),
    links: await store.links(),
  });
  const before = await kept();
  await connection.connect(ADDRESS, KEY);
  await connection.disconnect();
  expect(await kept()).toEqual(before);
  expect(before.links).toHaveLength(1);
  expect(await connection.account()).toBeNull();
  expect(await store.get("setting", "account")).toBeNull();
  expect(secrets.size).toBe(0);
});

test("the saved address can be read, without the key", async () => {
  expect(await connection.address()).toBeNull();
  await connection.connect(ADDRESS, KEY);
  expect(await connection.address()).toBe(ADDRESS);
  await connection.disconnect();
  expect(await connection.address()).toBeNull();
});

describe("onStart", () => {
  it("sends nothing without a server", async () => {
    await connection.onStart();
    expect(send).not.toHaveBeenCalled();
  });
  it("sends nothing without an account", async () => {
    await saveServer({ address: ADDRESS, key: KEY });
    await connection.onStart();
    expect(send).not.toHaveBeenCalled();
  });
  const saveConnection = async () => {
    await saveServer({ address: ADDRESS, key: KEY });
    await store.write([{ kind: "setting", id: "account", value: ACCOUNT }]);
  };
  it("sends the time zone once with both", async () => {
    await saveConnection();
    await connection.onStart();
    expect(calls()).toHaveLength(1);
    expect(calls(ZONE)).toHaveLength(1);
  });
  it("never fails, because nobody waits for it", async () => {
    await saveConnection();
    send.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(connection.onStart()).resolves.toBeUndefined();
  });
});

/** An answer that waits until the test lets it go. */
function held(answer: Answer) {
  let go = () => {};
  const waits = new Promise<Answer>((resolve) => (go = () => resolve(answer)));
  return { go: () => go(), answer: () => waits };
}
const asks = async (path: string, times = 1) => {
  for (let i = 0; i < 1000 && calls(path).length < times; i += 1) await new Promise(setImmediate);
  expect(calls(path)).toHaveLength(times);
};

const STOPPED = { ok: false, reason: "stopped" };

describe("two at the same time", () => {
  it("a disconnect during connect wins", async () => {
    const user = held({ status: 200, body: { authenticatedUserId: ACCOUNT } });
    answers[USER] = user.answer;
    const connecting = connection.connect(ADDRESS, KEY);
    await asks(USER);
    await connection.disconnect();
    user.go();
    expect(await connecting).toEqual(STOPPED);
    expect(secrets.size).toBe(0);
    expect(await connection.account()).toBeNull();
    expect(await store.get("setting", "account")).toBeNull();
    expect(calls(ZONE)).toEqual([]);
  });

  it("a disconnect while connect saves wins", async () => {
    let disconnecting: Promise<void> | undefined;
    secureStore.setItemAsync.mockImplementationOnce(async (name, value) => {
      disconnecting = connection.disconnect();
      await new Promise(setImmediate);
      secrets.set(name, value);
    });
    expect(await connection.connect(ADDRESS, KEY)).toEqual(STOPPED);
    await disconnecting;
    expect(disconnecting).toBeDefined();
    expect(secrets.size).toBe(0);
    expect(await connection.account()).toBeNull();
  });

  it("the later connect wins, also when the first one answers last", async () => {
    const first = held({ status: 200, body: { authenticatedUserId: "first" } });
    answers[USER] = first.answer;
    const one = connection.connect(ADDRESS, "first-key");
    await asks(USER);
    answers[USER] = () => ({ status: 200, body: { authenticatedUserId: "second" } });
    // Another service on the same phone, as in App.tsx
    const two = liveConnection(store).connect(ADDRESS, "second-key");
    expect((await two).ok).toBe(true);
    first.go();
    expect(await one).toEqual(STOPPED);
    expect(await savedServer()).toEqual({ address: ADDRESS, key: "second-key" });
    expect(await connection.account()).toBe("second");
  });

  it("a connect that was overtaken saves nothing, also when the later one fails", async () => {
    const first = held({ status: 200, body: { authenticatedUserId: ACCOUNT } });
    answers[USER] = first.answer;
    const one = connection.connect(ADDRESS, KEY);
    await asks(USER);
    expect((await connection.connect("http://fitness.example", KEY)).ok).toBe(false);
    first.go();
    expect(await one).toEqual(STOPPED);
    await expectNothingSaved();
  });

  it("a connect that is overtaken while it saves brings back what was there", async () => {
    await connection.connect(ADDRESS, KEY);
    answers[USER] = () => ({ status: 200, body: { authenticatedUserId: "account-2" } });
    let later: Promise<ConnectResult> | undefined;
    secureStore.setItemAsync.mockImplementationOnce(async (name, value) => {
      later = connection.connect("http://fitness.example", KEY);
      secrets.set(name, value);
    });
    expect(await connection.connect(ADDRESS, "key-2")).toEqual(STOPPED);
    expect(await later).toEqual({ ok: false, reason: "https" });
    expect(await savedServer()).toEqual({ address: ADDRESS, key: KEY });
    expect(await connection.account()).toBe(ACCOUNT);
  });

  it("a disconnect stays when the connect after it fails", async () => {
    await connection.connect(ADDRESS, KEY);
    const disconnecting = connection.disconnect();
    expect((await connection.connect("http://fitness.example", KEY)).ok).toBe(false);
    await disconnecting;
    expect(await connection.account()).toBeNull();
    expect(secrets.size).toBe(0);
  });

  it("nobody waits for the time zone", async () => {
    const zone = held({ status: 200 });
    answers[ZONE] = zone.answer;
    expect((await connection.connect(ADDRESS, KEY)).ok).toBe(true);
    expect(calls(ZONE)).toHaveLength(1);
    zone.go();
  });

  it("of two taps the first one stops", async () => {
    const results = await Promise.all([
      connection.connect(ADDRESS, KEY),
      connection.connect(ADDRESS, KEY),
    ]);
    expect(results).toEqual([STOPPED, { ok: true, version: "1.14.1" }]);
    expect(await connection.account()).toBe(ACCOUNT);
  });

  it("account never waits for the server, and never mixes two connections", async () => {
    await connection.connect(ADDRESS, KEY);
    const user = held({ status: 200, body: { authenticatedUserId: "account-2" } });
    answers[USER] = user.answer;
    const connecting = connection.connect(ADDRESS, "key-2");
    await asks(USER, 2);
    expect(await connection.account()).toBe(ACCOUNT);
    const seen: (string | null)[] = [];
    secureStore.setItemAsync.mockImplementationOnce(async (name, value) => {
      void connection.account().then((account) => seen.push(account));
      await new Promise(setImmediate);
      secrets.set(name, value);
    });
    user.go();
    await connecting;
    await connection.account();
    expect(seen).toEqual(["account-2"]);
  });
});

describe("the phone doesn't save", () => {
  const PHONE = { ok: false, reason: "phone" };
  const refuses = async () => {
    throw new Error(`disk ${KEY}`);
  };
  /** As the real one when the disk is full: it fails, but the new value can be read. */
  const refusesLate = async (name: string, value: string) => {
    secrets.set(name, value);
    throw new Error("disk");
  };
  const expectFirst = async () => {
    expect(await savedServer()).toEqual({ address: ADDRESS, key: KEY });
    expect(await connection.account()).toBe(ACCOUNT);
  };
  const expectNotConnected = async () => {
    expect(secrets.size).toBe(0);
    expect(await connection.account()).toBeNull();
    expect(await store.get("setting", "account")).toBeNull();
  };
  const connectSecond = () => connection.connect(ADDRESS, "key-2");

  beforeEach(async () => {
    await connection.connect(ADDRESS, KEY);
    answers[USER] = () => ({ status: 200, body: { authenticatedUserId: "account-2" } });
    send.mockClear();
  });
  afterEach(() => {
    secureStore.setItemAsync.mockImplementation(async (name, value) => {
      secrets.set(name, value);
    });
    secureStore.deleteItemAsync.mockImplementation(async (name) => {
      secrets.delete(name);
    });
  });

  it.each([refuses, refusesLate])("the old connection stays (%p)", async (fails) => {
    secureStore.setItemAsync.mockImplementationOnce(fails);
    expect(await connectSecond()).toEqual(PHONE);
    await expectFirst();
    expect(calls(ZONE)).toEqual([]);
    // The next one still gets its turn.
    expect((await connectSecond()).ok).toBe(true);
    expect(await connection.account()).toBe("account-2");
  });

  it("the old connection stays when it can't be removed", async () => {
    secureStore.deleteItemAsync.mockImplementation(refuses);
    expect(await connectSecond()).toEqual(PHONE);
    await expectFirst();
  });

  it("the old connection stays when the account can't be written", async () => {
    jest.spyOn(store, "write").mockRejectedValueOnce(new Error("disk"));
    expect(await connectSecond()).toEqual(PHONE);
    await expectFirst();
  });

  it.each([refuses, refusesLate])(
    "not connected when the old one can't be put back (%p)",
    async (fails) => {
      secureStore.setItemAsync.mockImplementation(fails);
      expect(await connectSecond()).toEqual(PHONE);
      await expectNotConnected();
    },
  );

  it("without an old connection nothing is there", async () => {
    await connection.disconnect();
    secureStore.setItemAsync.mockImplementationOnce(refuses);
    expect(await connectSecond()).toEqual(PHONE);
    await expectNotConnected();
  });

  it("an overtaken connect doesn't throw when the old one can't be put back", async () => {
    let later: Promise<ConnectResult> | undefined;
    secureStore.setItemAsync.mockImplementationOnce(async (name, value) => {
      later = connection.connect("http://fitness.example", KEY);
      secrets.set(name, value);
      secureStore.setItemAsync.mockImplementation(refuses);
    });
    expect(await connectSecond()).toEqual(STOPPED);
    expect(await later).toEqual({ ok: false, reason: "https" });
    await expectNotConnected();
  });

  it("the key isn't in the log", async () => {
    secureStore.setItemAsync.mockImplementation(refuses);
    await connectSecond();
    expect(JSON.stringify(jest.mocked(addLog).mock.calls)).not.toMatch(/made-up-key|key-2/);
  });
});

describe("the mock", () => {
  it("connects to its server and forgets it", async () => {
    const mock = mockConnection();
    expect(await mock.account()).toBeNull();
    expect(await mock.connect("fitness.example/api", ` ${KEY} `)).toEqual({
      ok: true,
      version: "1.14.1",
    });
    expect(await mock.account()).toBe(ACCOUNT);
    await mock.onStart();
    await mock.disconnect();
    expect(await mock.account()).toBeNull();
  });
  it("can begin as connected", async () => {
    expect(await mockConnection({ connected: true }).account()).toBe(ACCOUNT);
  });
  it.each<[Parameters<typeof mockConnection>[0], string, string, ConnectResult]>([
    [{}, "http://fitness.example", KEY, { ok: false, reason: "https" }],
    [{}, "https://unknown.example", KEY, { ok: false, reason: "address" }],
    [{}, ADDRESS, "wrong", { ok: false, reason: "key" }],
    [{ readOnly: true }, ADDRESS, KEY, { ok: false, reason: "readOnly" }],
    [{ offline: true }, ADDRESS, KEY, { ok: false, reason: "offline" }],
    [{ version: "1.14.0" }, ADDRESS, KEY, { ok: false, reason: "version" }],
  ])("with %j and %s", async (start, address, key, result) => {
    const mock = mockConnection(start);
    expect(await mock.connect(address, key)).toEqual(result);
    expect(await mock.account()).toBeNull();
  });
  it("sends no request", async () => {
    await mockConnection().connect(ADDRESS, KEY);
    expect(send).not.toHaveBeenCalled();
  });
});
