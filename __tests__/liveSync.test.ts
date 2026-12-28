import { addNetworkStateListener } from "expo-network";
import { AppState } from "react-native";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { addLog } from "../src/log";
import type { ConnectionServices } from "../src/services/connectionTypes";
import { liveSync } from "../src/services/liveSync";
import { mockSync } from "../src/services/mockSync";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { SyncStatus } from "../src/services/syncTypes";
import { ApiError, NoAnswerError } from "../src/sync/http";
import { syncOnce } from "../src/sync/syncOnce";
import type { SyncServer } from "../src/sync/syncTypes";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

let mockIds = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => `20000000-0000-4000-8000-${String(++mockIds).padStart(12, "0")}`,
}));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));
jest.mock("expo-network", () => ({ addNetworkStateListener: jest.fn() }));
// The real one, counted, and replaced where a test says so
jest.mock("../src/sync/syncOnce", () => {
  const real = jest.requireActual("../src/sync/syncOnce");
  return { syncOnce: jest.fn(real.syncOnce) };
});

const runs = () => jest.mocked(syncOnce).mock.calls.length;
const MINUTE = 60_000;

let network: (state: { isConnected?: boolean }) => void;
let appState: (state: string) => void;
const unsubscribed = jest.fn();
const dbs: { close(): void }[] = [];
const stops: (() => void)[] = [];

beforeEach(() => {
  jest.useFakeTimers({
    doNotFake: ["nextTick", "queueMicrotask", "setImmediate"],
    now: new Date(2026, 11, 28, 23, 30),
  });
  jest.mocked(syncOnce).mockClear();
  jest.mocked(addLog).mockClear();
  unsubscribed.mockClear();
  jest.mocked(addNetworkStateListener).mockImplementation((listener) => {
    network = listener;
    return { remove: unsubscribed };
  });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    appState = listener as (state: string) => void;
    return { remove: unsubscribed } as never;
  });
});
afterEach(async () => {
  stops.splice(0).forEach((stop) => stop());
  await settle();
  dbs.splice(0).forEach((db) => db.close());
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** All that is due now, and what follows from it without a wait. */
async function settle(ms = 0) {
  await jest.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 20; i++) await new Promise(setImmediate);
}

/** A connection whose account a test can change. */
function connectionOf(start: string | null) {
  const made: ConnectionServices & {
    current: string | null;
    connect: jest.Mock<ReturnType<ConnectionServices["connect"]>, [string, string]>;
    account: jest.Mock<Promise<string | null>, []>;
  } = {
    current: start,
    connect: jest.fn<ReturnType<ConnectionServices["connect"]>, [string, string]>(async () => {
      made.current ??= "ann";
      return { ok: true, version: "1.14.1" };
    }),
    disconnect: jest.fn(async () => {
      made.current = null;
    }),
    address: jest.fn(async () => null),
    account: jest.fn(async () => made.current),
    onStart: jest.fn(async () => {}),
  };
  return made;
}

const record = (n: number): WorkoutRecord => ({
  id: `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  date: "2026-12-20",
  startedAt: "2026-12-20T10:00:00.000Z",
  finishedAt: "2026-12-20T11:00:00.000Z",
  name: `Workout ${n}`,
  sport: "lift",
  routineId: null,
  feel: "ok",
  pain: false,
  exercises: [
    {
      entryId: `30000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      key: "barbell-bench-press",
      name: "Bench Press",
      supersetGroup: null,
      pain: null,
      state: null as never,
      program: false,
      planned: 1,
      asked: [],
      full: null,
      sets: [
        {
          kg: 40,
          reps: 10,
          seconds: null,
          warmup: false,
          meters: null,
          setType: null,
          restSeconds: null,
          rir: null,
          rpe: null,
          startedAt: null,
          completedAt: null,
        },
      ],
    },
  ],
});

const put = (store: LocalStore, n: number) =>
  store.write([{ kind: "workout", id: record(n).id, value: record(n) }]);
const running = (store: LocalStore, value: unknown) =>
  store.write([{ kind: "running", id: "current", value }]);

async function setup(account: string | null = "ann") {
  const db = createRawTestDb();
  dbs.push(db);
  const store = await openStore(db);
  const server = fakeServer();
  const accounts: string[] = [];
  /** Every answer waits while a test holds it. */
  const gate = { held: Promise.resolve(), open: () => {} };
  const hold = () => {
    gate.held = new Promise((resolve) => (gate.open = resolve));
  };
  /** Runs after each request, while its answer is still on the way. */
  const hook = { after: async () => {} };
  const gated = Object.fromEntries(
    Object.entries(server).map(([name, call]) => [
      name,
      async (...args: unknown[]) => {
        await gate.held;
        const answer = await (call as (...a: unknown[]) => unknown)(...args);
        await hook.after();
        return answer;
      },
    ]),
  ) as unknown as SyncServer;
  const connection = connectionOf(account);
  const sync = liveSync(store, connection, (of) => {
    accounts.push(of);
    return gated;
  });
  const states: SyncStatus[] = [];
  sync.onChange(() => states.push(sync.status()));
  const start = async () => {
    stops.push(sync.listen());
    await settle();
  };
  return { store, server, connection, sync, states, accounts, hold, gate, hook, start };
}

test("two calls at once make one run", async () => {
  const { sync } = await setup();
  await Promise.all([sync.now(), sync.now()]);
  expect(runs()).toBe(1);
  expect(sync.status().state).toBe("done");
});

test("calls during a run wait for it, and then one more run follows", async () => {
  const { sync, hold, gate } = await setup();
  hold();
  const first = sync.now();
  await settle();
  expect(sync.status().state).toBe("running");
  const later = [sync.now(), sync.now(), sync.now()];
  gate.open();
  await Promise.all([first, ...later]);
  expect(runs()).toBe(2);
});

// Just before and just after midnight, where the day in UTC is another one east or west of it
test.each([
  [new Date(2026, 11, 28, 23, 30), "2026-12-28"],
  [new Date(2026, 11, 29, 0, 30), "2026-12-29"],
])("today is the day of the phone when the run begins, at %s", async (now, day) => {
  jest.setSystemTime(now);
  const { sync } = await setup();
  await sync.now();
  expect(jest.mocked(syncOnce).mock.calls[0]!.slice(2)).toEqual(["ann", day]);
});

test("without an account there is no request, and the state is off", async () => {
  const { store, sync, server, accounts, start } = await setup(null);
  await start();
  await put(sync.store, 1);
  await sync.now();
  await settle(20 * MINUTE);
  expect(server.requests).toEqual([]);
  expect(accounts).toEqual([]);
  expect(sync.status()).toEqual({ state: "off", sent: 0, total: 1 });
  expect(await store.list("workout")).toHaveLength(1);
});

test("the start of the app, the front and a connection that returns each run it", async () => {
  const { start } = await setup();
  await start();
  expect(runs()).toBe(1);

  appState("background");
  await settle();
  expect(runs()).toBe(1);
  appState("active");
  await settle();
  expect(runs()).toBe(2);

  network({ isConnected: false });
  await settle();
  expect(runs()).toBe(2);
  network({ isConnected: true });
  await settle();
  expect(runs()).toBe(3);
  // Only the type of the network changed
  network({ isConnected: true });
  await settle();
  expect(runs()).toBe(3);
});

test("ten edits make one run, two seconds after the last", async () => {
  const { sync, start } = await setup();
  await start();
  for (let n = 1; n <= 10; n++) await put(sync.store, n);
  await settle(1999);
  expect(runs()).toBe(1);
  await settle(1);
  expect(runs()).toBe(2);
  expect(sync.status()).toEqual({ state: "done", sent: 10, total: 10 });
});

test.each(["workout", "routine", "plan", "own-exercise"] as const)(
  "a write of the kind %s starts a run",
  async (kind) => {
    const { sync, start } = await setup();
    await start();
    // A tombstone of a row that isn't there writes nothing, so the run has nothing to read
    await sync.store.write([{ kind, id: "gone", value: null }]);
    await settle(2000);
    expect(runs()).toBe(2);
  },
);

test.each(["setting", "running", "draft", "mark", "snapshot"] as const)(
  "a write of the kind %s starts no run",
  async (kind) => {
    const { sync, start } = await setup();
    await start();
    await sync.store.write([{ kind, id: "made", value: { n: 1 } }]);
    await settle(20 * MINUTE);
    expect(runs()).toBe(1);
  },
);

test("the sync's own writes don't start a new run", async () => {
  const { start, store } = await setup();
  await put(store, 1);
  await start();
  await settle(20 * MINUTE);
  expect(runs()).toBe(1);
});

test("no run begins while a workout is running, and what waited starts after Finish", async () => {
  const { sync, start, server } = await setup();
  await running(sync.store, { name: "Day 1" });
  await start();
  await put(sync.store, 1);
  await running(sync.store, { name: "Day 1", tick: 1 });
  appState("active");
  await settle(20 * MINUTE);
  expect(runs()).toBe(0);
  expect(server.requests).toEqual([]);
  expect(sync.status().state).toBe("paused");

  await running(sync.store, null);
  await settle(2000);
  expect(runs()).toBe(1);
  expect(sync.status()).toEqual({ state: "done", sent: 1, total: 1 });
});

test("the end of a workout starts nothing when nothing waited", async () => {
  const { sync, start } = await setup();
  await start();
  await running(sync.store, { name: "Day 1" });
  await running(sync.store, null);
  await settle(20 * MINUTE);
  expect(runs()).toBe(1);
});

test("the person can ask for a run during a workout", async () => {
  const { sync } = await setup();
  await running(sync.store, { name: "Day 1" });
  await sync.now();
  expect(runs()).toBe(1);
});

test("a 401 gives key, and nothing but a new key or now tries again", async () => {
  const { sync, server, start } = await setup();
  server.failNext("exercises", 401);
  await put(sync.store, 1);
  await start();
  expect(sync.status()).toEqual({ state: "key", sent: 0, total: 1 });
  await put(sync.store, 2);
  appState("active");
  network({ isConnected: false });
  network({ isConnected: true });
  await settle(20 * MINUTE);
  expect(runs()).toBe(1);

  await sync.connection.connect("fitness.example", "made-up-key");
  await settle();
  expect(runs()).toBe(2);
  expect(sync.status()).toEqual({ state: "done", sent: 2, total: 2 });
});

test("a 403 gives readonly, and now tries again", async () => {
  const { sync, server, start } = await setup();
  server.failNext("exercises", 403);
  await put(sync.store, 1);
  await start();
  expect(sync.status().state).toBe("readonly");
  await put(sync.store, 2);
  await settle(20 * MINUTE);
  expect(runs()).toBe(1);
  await sync.now();
  expect(sync.status().state).toBe("done");
});

test.each([
  ["a 429", () => new ApiError(429, "")],
  ["a 500", () => new ApiError(500, "")],
  ["no answer", () => new NoAnswerError()],
  ["any other error", () => new Error("A row did not fit")],
])("%s gives paused, with tries after 1, 2, 4, 8 and 15 minutes", async (_, error) => {
  const { sync, start } = await setup();
  jest.mocked(syncOnce).mockImplementation(async () => {
    throw error();
  });
  await start();
  expect(sync.status().state).toBe("paused");
  let tries = 1;
  for (const minutes of [1, 2, 4, 8, 15, 15]) {
    // An edit neither hurries the next try nor adds one
    await put(sync.store, 1);
    await settle(minutes * MINUTE - 1);
    expect(runs()).toBe(tries);
    await settle(1);
    expect(runs()).toBe(++tries);
    expect(jest.getTimerCount()).toBe(1);
  }
  jest.mocked(syncOnce).mockImplementation(jest.requireActual("../src/sync/syncOnce").syncOnce);
  await sync.now();
  expect(sync.status().state).toBe("done");
  expect(jest.getTimerCount()).toBe(0);
});

test("a run with a refused workout is done, and sent leaves it out", async () => {
  const { sync, server } = await setup();
  await put(sync.store, 1);
  await put(sync.store, 2);
  server.failNext("createWorkout", 400);
  await sync.now();
  expect(sync.status()).toEqual({ state: "done", sent: 1, total: 2 });
});

test("a workout with an id that the server refuses for good doesn't count as sent", async () => {
  const { sync, server } = await setup();
  await put(sync.store, 1);
  server.failNext("createWorkout", 409);
  await sync.now();
  expect(sync.status()).toEqual({ state: "done", sent: 0, total: 1 });
});

test("an edit of a workout that the server no longer has doesn't count as sent", async () => {
  const { sync, server } = await setup();
  await put(sync.store, 1);
  await put(sync.store, 2);
  await sync.now();
  server.failNext("updateWorkout", 404);
  await sync.store.write([
    { kind: "workout", id: record(1).id, value: { ...record(1), name: "Renamed" } },
  ]);
  await sync.now();
  expect(sync.status()).toEqual({ state: "done", sent: 1, total: 2 });
});

test("one from elsewhere that takes no edit counts as sent until it is edited here", async () => {
  const { sync, store } = await setup();
  await store.write(
    [{ kind: "workout", id: record(1).id, value: record(1) }],
    [
      {
        account: "ann",
        kind: "workout",
        id: record(1).id,
        link: {
          serverId: record(1).id,
          state: "kept",
          sentChange: 1,
          revision: null,
          original: { source: "garmin" },
        },
      },
    ],
  );
  await sync.now();
  expect(sync.status()).toEqual({ state: "done", sent: 1, total: 1 });
  await sync.store.write([
    { kind: "workout", id: record(1).id, value: { ...record(1), name: "Renamed" } },
  ]);
  await sync.now();
  expect(sync.status()).toEqual({ state: "done", sent: 0, total: 1 });
});

test("counting reads no workout by itself", async () => {
  const { sync, store } = await setup();
  await store.write(
    [1, 2, 3].map((n) => ({ kind: "workout" as const, id: record(n).id, value: record(n) })),
    [1, 2, 3].map((n) => ({
      account: "ann",
      kind: "workout" as const,
      id: record(n).id,
      link: {
        serverId: record(n).id,
        state: "kept" as const,
        sentChange: 1,
        revision: null,
        original: { source: "garmin" },
      },
    })),
  );
  const oneRow = jest.spyOn(store, "row");
  await sync.now();
  expect(sync.status()).toEqual({ state: "done", sent: 3, total: 3 });
  expect(oneRow).not.toHaveBeenCalled();
});

test("more runs again at once, and stops after 50 runs", async () => {
  const { sync, start } = await setup();
  jest.mocked(syncOnce).mockImplementation(async () => ({ more: true }));
  await start();
  expect(runs()).toBe(50);
  expect(sync.status().state).toBe("paused");
  await settle(MINUTE);
  expect(runs()).toBe(100);
  jest.mocked(syncOnce).mockImplementation(async () => ({ more: false }));
  await settle(2 * MINUTE);
  expect(sync.status().state).toBe("done");
  jest.mocked(syncOnce).mockImplementation(jest.requireActual("../src/sync/syncOnce").syncOnce);
});

test("after a disconnect during a run the state stays off, and no request follows", async () => {
  const { sync, server, hold, gate, start } = await setup();
  await put(sync.store, 1);
  hold();
  await start();
  await sync.connection.disconnect();
  expect(sync.status()).toEqual({ state: "off", sent: 0, total: 1 });
  gate.open();
  await settle(20 * MINUTE);
  // The one that was on its way
  expect(server.requests).toEqual(["exercises"]);
  expect(sync.status()).toEqual({ state: "off", sent: 0, total: 1 });
  expect(runs()).toBe(1);
});

test("after another account is saved during a run, the next run is for it", async () => {
  const { sync, connection, accounts, hold, gate, start } = await setup();
  hold();
  await start();
  connection.current = "bea";
  await sync.connection.connect("fitness.example", "made-up-key");
  gate.open();
  await settle();
  expect(accounts).toEqual(["ann", "bea"]);
  expect(sync.status().state).toBe("done");
});

test("a refused key of before doesn't stop the run with the new one", async () => {
  const { sync, server, hold, gate, start } = await setup();
  server.failNext("exercises", 401);
  hold();
  await start();
  await sync.connection.connect("fitness.example", "made-up-key");
  gate.open();
  await settle();
  expect(sync.status().state).toBe("done");
});

test("a connection that fails changes nothing", async () => {
  const { sync, connection, start } = await setup();
  await start();
  connection.connect.mockResolvedValueOnce({ ok: false, reason: "key" });
  await sync.connection.connect("fitness.example", "made-up-key");
  await settle();
  expect(runs()).toBe(1);
});

test("when the services go away, no timer and no listener is left", async () => {
  const { sync, server } = await setup();
  server.failNext("exercises", 429);
  await put(sync.store, 1);
  const stop = sync.listen();
  await settle();
  expect(jest.getTimerCount()).toBe(1);
  stop();
  expect(jest.getTimerCount()).toBe(0);
  expect(unsubscribed).toHaveBeenCalledTimes(2);
  await put(sync.store, 1);
  await settle(20 * MINUTE);
  expect(runs()).toBe(1);
});

test("the services of a store opened anew wait for the run of the old ones", async () => {
  const old = await setup();
  old.hold();
  await put(old.store, 1);
  stops.push(old.sync.listen());
  await settle();
  stops.splice(0).forEach((stop) => stop());
  const next = await setup();
  await next.start();
  expect(runs()).toBe(1);
  old.gate.open();
  await settle();
  expect(runs()).toBe(2);
  expect(old.server.requests).toEqual(["exercises"]);
});

test("a run of services that are gone writes nothing to the phone any more", async () => {
  const { sync, hold, gate, store } = await setup();
  await put(store, 1);
  hold();
  const stop = sync.listen();
  await settle();
  stop();
  const write = jest.spyOn(store, "write");
  gate.open();
  await settle(20 * MINUTE);
  expect(write).not.toHaveBeenCalled();
});

test("the log has the status of an error, and no address or key", async () => {
  const { sync, connection } = await setup();
  jest.mocked(syncOnce).mockRejectedValueOnce(new ApiError(500, "https://fitness.example"));
  await sync.now();
  jest.mocked(syncOnce).mockRejectedValueOnce(new Error("https://fitness.example made-up-key"));
  await sync.now();
  connection.account.mockRejectedValueOnce(new Error("made-up-key"));
  await sync.now();
  expect(jest.mocked(addLog).mock.calls.length).toBe(3);
  expect(JSON.stringify(jest.mocked(addLog).mock.calls)).not.toMatch(/fitness|made-up/);
});

test("the mock says what the test gave, and tells nobody", async () => {
  expect(mockSync().status()).toEqual({ state: "off", sent: 0, total: 0 });
  const sync = mockSync({ state: "paused", sent: 41, total: 42 });
  await sync.now();
  expect(sync.status()).toEqual({ state: "paused", sent: 41, total: 42 });
  expect(sync.onChange(() => {})).toEqual(expect.any(Function));
});

const lift = (n: number, sets = 3) => ({
  id: `40000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  name: `Day ${n}`,
  folder: null,
  sport: "lift",
  exercises: [
    {
      catalogId: "barbell-bench-press",
      ownId: null,
      name: "Bench Press",
      muscles: null,
      sets,
      restSeconds: 120,
      timed: false,
      repsMin: 8,
      repsMax: 12,
      stepKg: 2.5,
      supersetGroup: null,
      program: null,
    },
  ],
});

/** Disconnects at request `at` of a run that sends new things and edits, then connects again. */
async function cutAt(at: number) {
  const { store, sync, server, hook } = await setup();
  const plan = (n: number) => ({
    start: "2026-12-01",
    order: [lift(n).id],
    daysPerWeek: 3,
    mode: "in-order",
    weekday: {},
  });
  const write = (kind: "routine" | "plan", id: string, value: unknown) =>
    store.write([{ kind, id, value }]);
  await write("routine", lift(1).id, lift(1));
  await write("routine", lift(2).id, lift(2));
  await write("plan", "current", plan(1));
  await put(store, 1);
  await put(store, 2);
  await sync.now();
  await write("routine", lift(1).id, lift(1, 4));
  await write("routine", lift(2).id, null);
  await write("routine", lift(3).id, lift(3));
  await write("plan", "current", plan(3));
  await store.write([{ kind: "workout", id: record(1).id, value: { ...record(1), name: "New" } }]);
  await store.write([{ kind: "workout", id: record(2).id, value: null }]);
  await put(store, 3);

  let requests = 0;
  hook.after = async () => {
    if (++requests === at) await sync.connection.disconnect();
  };
  await sync.now();
  await settle();
  const isCut = sync.status().state === "off";
  if (isCut) {
    await sync.connection.connect("fitness.example", "made-up-key");
    await settle();
  }
  await sync.now();
  const { exercises, presets, plans, workouts } = server.data;
  const waiting = await Promise.all(
    (["workout", "routine", "plan"] as const).map((kind) => store.waiting("ann", kind)),
  );
  return {
    isCut,
    server: [exercises, presets, plans, workouts].map((all) =>
      all
        .map((one) => ("plan_name" in one ? `${one.plan_name} ${one.is_active}` : one.name))
        .sort(),
    ),
    waiting: waiting.flat().length,
  };
}

test("a disconnect at any request leaves nothing that is sent twice", async () => {
  const whole = await cutAt(0);
  expect(whole.waiting).toBe(0);
  let cuts = 0;
  for (let at = 1; ; at++) {
    const cut = await cutAt(at);
    if (!cut.isCut) break;
    cuts += 1;
    expect({ at, ...cut }).toEqual({ ...whole, at, isCut: true });
  }
  expect(cuts).toBeGreaterThan(5);
  // The run ends at once, and doesn't try its other parts
  expect(jest.mocked(addLog).mock.calls.filter(([line]) => /Could not sync/.test(line))).toEqual(
    [],
  );
});

test("after a disconnect during a run nothing counts as sent", async () => {
  const { sync, hold, gate } = await setup();
  await put(sync.store, 1);
  await sync.now();
  await put(sync.store, 2);
  hold();
  void sync.now();
  await settle();
  await sync.connection.disconnect();
  gate.open();
  await settle();
  expect(sync.status()).toEqual({ state: "off", sent: 0, total: 2 });
});

test("an edit and a delete count at once", async () => {
  const { sync } = await setup();
  await put(sync.store, 1);
  await put(sync.store, 2);
  await sync.now();
  await put(sync.store, 1);
  await settle();
  expect(sync.status()).toMatchObject({ sent: 1, total: 2 });
  await sync.store.write([{ kind: "workout", id: record(1).id, value: null }]);
  await settle();
  expect(sync.status()).toMatchObject({ sent: 1, total: 1 });
});

test("a write that throws may be saved, so it starts a run too", async () => {
  const { sync, store, start } = await setup();
  await start();
  jest.spyOn(store, "write").mockRejectedValueOnce(new Error("after the commit"));
  await expect(put(sync.store, 1)).rejects.toThrow("after the commit");
  await settle(2000);
  expect(runs()).toBe(2);
});

test("what the person asks for during a run follows it, also when that run fails", async () => {
  const { sync } = await setup();
  let fail = () => {};
  jest
    .mocked(syncOnce)
    .mockImplementationOnce(
      () => new Promise((_, reject) => (fail = () => reject(new ApiError(500, "")))),
    );
  void sync.now();
  await settle();
  void sync.now();
  fail();
  await settle();
  expect(runs()).toBe(2);
  expect(sync.status().state).toBe("done");
});

test("after a run that ends, the waits begin at one minute again", async () => {
  const { sync } = await setup();
  const failing = () => jest.mocked(syncOnce).mockRejectedValueOnce(new ApiError(429, ""));
  failing();
  await sync.now();
  await settle(MINUTE);
  expect(sync.status().state).toBe("done");
  failing();
  await sync.now();
  await settle(MINUTE);
  expect(runs()).toBe(4);
});

test("no request follows once another account is saved, also before the connect ends", async () => {
  const { sync, connection, server, hold, gate, start } = await setup();
  await put(sync.store, 1);
  hold();
  await start();
  connection.current = "bea";
  gate.open();
  await settle();
  expect(server.requests).toEqual(["exercises"]);
});
