/**
 * A whole workout without a connection, on one database, with the app stopped in the middle. The
 * database is a real file and `fetch` is a mock that no call of training may reach.
 */
import { addNetworkStateListener } from "expo-network";
import { copyFileSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { AppState } from "react-native";
import type { AppStateStatus } from "react-native";
import type { LiveSession } from "../src/core/running";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { addLog } from "../src/log";
import { liveBody } from "../src/services/liveBody";
import { liveConnection } from "../src/services/liveConnection";
import { liveSync } from "../src/services/liveSync";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Running, WorkoutServices } from "../src/services/workoutTypes";
import { killDb } from "./helpers/killDb";
import {
  BENCH,
  checkSaved,
  CURL,
  DAY,
  doneOf,
  OK,
  PRESS,
  ROUTINE,
  seeded,
  setsOf,
  START,
  tickNext,
  typed,
} from "./helpers/offlineWorkout";
import { secrets } from "./helpers/secureStore";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-secure-store", () => require("./helpers/secureStore").secureStore);
jest.mock("expo-network", () => ({
  addNetworkStateListener: jest.fn(() => ({ remove: () => {} })),
}));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));

const realFetch = global.fetch;
const send = jest.fn<Promise<never>, unknown[]>();
const alarm = {
  set: jest.fn(async (_: string | null) => {}),
  exact: async () => true,
  openExactSettings: async () => {},
};
let folder: string;
let db: ReturnType<typeof createRawTestDb>;
const fileOf = (name: string) => join(folder, name);

beforeEach(() => {
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
  folder = mkdtempSync(join(tmpdir(), "offline-"));
  db = createRawTestDb(fileOf("app"));
  secrets.clear();
  send.mockReset().mockRejectedValue(new TypeError("Network request failed"));
  global.fetch = send as unknown as typeof fetch;
  jest.mocked(addLog).mockClear();
  alarm.set.mockClear();
});
afterEach(async () => {
  // Or a request with no answer holds back the sync of the next test
  await dropTimers();
  global.fetch = realFetch;
  jest.useRealTimers();
  db.close();
  rmSync(folder, { recursive: true });
});

const wait = (seconds: number) => jest.setSystemTime(Date.now() + seconds * 1000);
/** The requests of the app that have no answer yet. */
const open: ((error: unknown) => void)[] = [];

/** The requests and timers of a stopped app are gone. `clearAllTimers` sets the clock back too. */
async function dropTimers() {
  open.splice(0).forEach((fail) => fail(new TypeError("The app is stopped")));
  await settle();
  const now = Date.now();
  jest.clearAllTimers();
  jest.setSystemTime(now);
}
const service = (store: LocalStore) => liveWorkout(store, liveBody(store, mockExercises()), alarm);
async function tickSets(workouts: WorkoutServices, count: number) {
  for (let i = 0; i < count; i++) {
    wait(150);
    await workouts.change(tickNext);
  }
}

async function settle(ms = 0) {
  await jest.advanceTimersByTimeAsync(ms);
  for (let i = 0; i < 50; i++) await new Promise(setImmediate);
}

/** The app as `LiveServices` makes it: training writes through the store of the sync. */
async function openApp() {
  const store = await openStore(db);
  const sync = liveSync(store, liveConnection(store));
  const stop = sync.listen();
  await settle();
  return { sync, stop, workouts: service(sync.store), body: liveBody(sync.store, mockExercises()) };
}

async function connect() {
  const store = await openStore(db);
  await store.write([{ kind: "setting", id: "account", value: "ann" }]);
  secrets.set("sparkylifting.server", `{"address":"https://sparky.example","key":"k"}`);
}

/** The app is stopped and opened `seconds` later, with nothing left but the file. */
async function stopAndOpen(app: Awaited<ReturnType<typeof openApp>>, seconds: number) {
  app.stop();
  await dropTimers();
  db.close();
  db = createRawTestDb(fileOf("app"));
  alarm.set.mockClear();
  wait(seconds);
  return openApp();
}

/** In airplane mode a request fails at once. In a weak network it gets no answer for a long time. */
const NETWORKS = [
  ["no account", false, false],
  ["an account and no network", true, false],
  ["an account and a request with no answer", true, true],
] as const;

test.each(NETWORKS)("a workout with %s", async (_, isConnected, hangs) => {
  // As the real one, it also ends when its time limit stops it
  if (hangs) {
    send.mockImplementation((...args) => {
      const { signal } = args[1] as { signal: AbortSignal };
      return new Promise<never>((_, no) => {
        open.push(no);
        signal.addEventListener("abort", () => no(new TypeError("Aborted")));
      });
    });
  }
  if (isConnected) await connect();
  let app = await openApp();
  const asked = send.mock.calls.length;

  // No timer is advanced from here to the end, so nothing here can wait for the network
  await app.sync.store.write([{ kind: "routine", id: ROUTINE.id, value: ROUTINE }]);
  expect(await app.workouts.start(ROUTINE, DAY, [])).toEqual({ state: "started" });
  await app.workouts.change(typed);
  await tickSets(app.workouts, 2);
  expect((await app.workouts.hurts(BENCH, "shoulder", DAY)).saved).toBe(true);
  await tickSets(app.workouts, 4);
  const before = app.workouts.running()!;
  const { rest } = before.session;
  expect(rest).not.toBeNull();

  // The app is stopped in the middle of the rest
  app = await stopAndOpen(app, 30);
  expect(await app.workouts.resume()).toBe("resumed");
  expect(app.workouts.running()).toEqual(before);
  expect(alarm.set).toHaveBeenLastCalledWith(rest!.endsAt);

  await tickSets(app.workouts, 6);
  const rows = await (await openStore(db)).list<Running>("running");
  expect(rows).toHaveLength(1);
  const { session } = rows[0]!;
  expect(session.id).toBe(before.session.id);
  expect(doneOf(session)).toHaveLength(12);
  expect(setsOf(session).map(({ id }) => id)).toEqual(setsOf(before.session).map(({ id }) => id));
  const times = setsOf(session).map(({ completedAt }) => completedAt!);
  expect(times).toEqual([...times].sort());

  // A second tap on Finish gets the same answer
  const answers = { ...OK, repeat: [CURL] };
  const finished = await app.workouts.finish(answers, DAY);
  expect(await app.workouts.finish(answers, DAY)).toEqual(finished);
  const { targets } = await app.workouts.prepare(ROUTINE, "2026-01-08", []);
  const saved = await checkSaved(app.sync.store);
  app = await stopAndOpen(app, 3 * 86_400);
  expect(await app.workouts.resume()).toBe("none");
  expect(await checkSaved(app.sync.store)).toEqual(saved);
  expect(saved.id).toBe(session.id);
  expect(saved.exercises.flatMap(({ sets }) => sets.map(({ completedAt }) => completedAt))).toEqual(
    times,
  );
  const next = (await app.workouts.prepare(ROUTINE, "2026-01-08", [])).targets;
  expect(next).toEqual(targets);
  // Lighter after the pain, and the other two as they were done
  expect(next[BENCH]!.sets.every(({ kg }) => kg < 40)).toBe(true);
  for (const [key, index] of [
    [PRESS, 1],
    [CURL, 2],
  ] as const) {
    const done = saved.exercises[index]!.sets.map(({ kg, reps }) => [kg, reps]);
    expect(next[key]!.sets.map(({ kg, reps }) => [kg, reps])).toEqual(done);
  }
  // A request with no answer runs into its time limit
  await settle(40_000);
  app.stop();

  const logs = jest.mocked(addLog).mock.calls;
  expect(logs.filter(([, level]) => level === "ERROR")).toEqual([]);
  if (!isConnected) {
    expect(send).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
    expect(app.sync.status().state).toBe("off");
  } else {
    expect(asked).toBeGreaterThan(0);
    expect(app.sync.status()).toEqual({ state: "paused", sent: 0, total: 1 });
  }
});

test("a network that comes and goes during a workout brings no request until Finish", async () => {
  const front = jest.spyOn(AppState, "addEventListener");
  await connect();
  const app = await openApp();
  const toFront = front.mock.calls.at(-1)![1] as (state: AppStateStatus) => void;
  const network = jest.mocked(addNetworkStateListener).mock.calls.at(-1)![0];
  const online = async (isConnected: boolean) => {
    network({ isConnected });
    await settle();
  };
  await app.sync.store.write([{ kind: "routine", id: ROUTINE.id, value: ROUTINE }]);
  await app.workouts.start(ROUTINE, DAY, []);
  const asked = send.mock.calls.length;
  for (let i = 0; i < 12; i++) {
    await tickSets(app.workouts, 1);
    await online(i % 2 === 0);
    toFront("active");
    await settle(2 * 60_000);
  }
  expect(send).toHaveBeenCalledTimes(asked);
  await app.workouts.finish(OK, DAY);
  await settle(2000);
  expect(send.mock.calls.length).toBeGreaterThan(asked);
  expect(app.sync.status()).toEqual({ state: "paused", sent: 0, total: 1 });
  // Losing the network asks for nothing, and its return doesn't wait for the pause to end
  const then = send.mock.calls.length;
  await online(false);
  expect(send).toHaveBeenCalledTimes(then);
  await online(true);
  expect(send.mock.calls.length).toBeGreaterThan(then);
  app.stop();
  front.mockRestore();
});

/** The app is stopped at the first step of `act`, then at the second, until it gets to the end. */
async function atEveryStep(
  act: (workouts: WorkoutServices) => Promise<unknown>,
  check: (store: LocalStore, workouts: WorkoutServices) => Promise<void>,
) {
  let inWrite = 0;
  for (let n = 0, isStopped = true; isStopped; n++) {
    copyFileSync(fileOf("app"), fileOf("copy"));
    const before = createRawTestDb(fileOf("copy"));
    const life = killDb(before);
    const workouts = service(await openStore(life.db));
    await workouts.resume();
    life.stopAfter(n);
    await act(workouts).catch((error) => {
      if (!life.isDead) throw error;
    });
    isStopped = life.isDead;
    inWrite += Number(life.isInWrite);
    before.close();
    await dropTimers();
    const after = createRawTestDb(fileOf("copy"));
    const store = await openStore(after);
    const reopened = service(store);
    await reopened.resume();
    await check(store, reopened);
    after.close();
  }
  expect(inWrite).toBeGreaterThan(2);
}

test("stopped at every step of a pain and of Finish, each is saved as a whole or not", async () => {
  const store = await openStore(db);
  await store.write([{ kind: "routine", id: ROUTINE.id, value: ROUTINE }]);
  const workouts = service(store);
  await workouts.start(ROUTINE, DAY, []);
  await workouts.change(typed);
  await tickSets(workouts, 2);
  await atEveryStep(
    (w) => w.hurts(BENCH, "shoulder", DAY),
    async (after) => {
      const row = (await after.get<Running>("running", "current"))!;
      expect(doneOf(row.session)).toHaveLength(2);
      const isSaved = row.hurt.length === 1;
      expect((await after.list("mark")).length > 0).toBe(isSaved);
      expect(row.session.exercises[0]!.sets[3]!.kg < 40).toBe(isSaved);
    },
  );

  await workouts.hurts(BENCH, "shoulder", DAY);
  await tickSets(workouts, 10);
  const marks = (await store.list("mark")).length;
  // With a pain that is only said now, and a weight that is to repeat
  const answers = { ...OK, hurt: [{ key: PRESS, area: "knee" as const }], repeat: [CURL] };
  await atEveryStep(
    (w) => w.finish(answers, DAY),
    async (after, reopened) => {
      const isSaved = (await after.list("workout")).length === 1;
      expect((await after.list("mark")).length > marks).toBe(isSaved);
      expect((await after.get("hold", CURL)) !== null).toBe(isSaved);
      expect(reopened.running() === null).toBe(isSaved);
      if (!isSaved) await reopened.finish(answers, DAY);
      const saved = await checkSaved(after);
      expect(saved.exercises[1]!.pain).not.toBeNull();
    },
  );
}, 60_000);

/** What is on the screen, and what a step that was stopped would have made of it. */
type Seen = { done: LiveSession | null; asked: LiveSession | null; hurt: number };

/**
 * One workout, from what the app shows, so it goes on after each stop. `life` says when the app has
 * been stopped, and nothing that ended after that counts as seen.
 */
async function goOn(life: { isDead: boolean }, store: LocalStore, seen: Seen) {
  const workouts = service(store);
  await workouts.resume();
  if (life.isDead) return false;
  if ((await store.list("workout")).length > 0) return true;
  if (!workouts.running()) await workouts.start(ROUTINE, DAY, []);
  // A stop can come before the typed weights are saved
  const fresh = workouts.running();
  if (!life.isDead && fresh && setsOf(fresh.session).every(({ kg }) => kg === 0)) {
    seen.asked = typed(fresh).session;
    await workouts.change(typed);
  }
  for (;;) {
    const now = workouts.running();
    if (life.isDead || !now) return false;
    seen.done = now.session;
    seen.hurt = now.hurt.length;
    const count = doneOf(now.session).length;
    if (count === 12) break;
    if (count === 2 && seen.hurt === 0) {
      // Its open sets get lighter, which the stop can leave saved or not
      seen.asked = null;
      await workouts.hurts(BENCH, "shoulder", DAY);
      continue;
    }
    wait(20);
    const next = tickNext(now);
    seen.asked = next.session;
    await workouts.change(() => next);
  }
  await workouts.finish(OK, DAY);
  return !life.isDead;
}

/** The row after a stop: what was seen as saved, or the step that was on its way, and once. */
function check(row: Running, { done, asked, hurt }: Seen) {
  const ids = setsOf(row.session).map(({ id }) => id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(row.hurt.length).toBeGreaterThanOrEqual(hurt);
  expect(row.hurt.length).toBeLessThanOrEqual(1);
  if (!done) return;
  expect(row.session.id).toBe(done.id);
  // No set that was done is open again, gone or moved
  const stored = doneOf(row.session).map(({ id }) => id);
  const known = doneOf(done).map(({ id }) => id);
  expect(stored.slice(0, known.length)).toEqual(known);
  expect(stored.length).toBeLessThanOrEqual(known.length + 1);
  // A pain that was said on the way changes the weights of open sets, and nothing else
  if (row.hurt.length === hurt) {
    expect([done, asked]).toContainEqual(row.session);
  }
}

test("stopped at a random place 100 times, no finished set is gone or there twice", async () => {
  const random = seeded(7);
  let stops = 0;
  let inWrite = 0;
  let workouts = 0;
  let restsKept = 0;
  while (stops < 100) {
    const path = fileOf(`app-${workouts}`);
    let file = createRawTestDb(path);
    const first = await openStore(file);
    await first.write([{ kind: "routine", id: ROUTINE.id, value: ROUTINE }]);
    jest.setSystemTime(START);
    const seen: Seen = { done: null, asked: null, hurt: 0 };
    let isDone = false;
    while (!isDone) {
      const life = killDb(file, stops < 100 ? 3 + random(60) : Infinity);
      try {
        isDone = await goOn(life, await openStore(life.db), seen);
      } catch (error) {
        if (!life.isDead) throw error;
      }
      if (!life.isDead) continue;
      stops += 1;
      inWrite += Number(life.isInWrite);
      await dropTimers();
      file.close();
      file = createRawTestDb(path);
      const after = await openStore(file);
      const rows = await after.list<Running>("running");
      const records = await after.list<WorkoutRecord>("workout");
      expect(rows.length + records.length).toBeLessThanOrEqual(1);
      if (seen.done) expect(rows.length + records.length).toBe(1);
      if (rows[0]) {
        check(rows[0], seen);
        // A pain and its mark are in one write
        expect((await after.list("mark")).length > 0).toBe(rows[0].hurt.length > 0);
        const { rest } = rows[0].session;
        if (rest && Date.parse(rest.endsAt) > Date.now()) {
          alarm.set.mockClear();
          const reopened = service(after);
          await reopened.resume();
          expect(reopened.running()!.session.rest).toEqual(rest);
          expect(alarm.set).toHaveBeenLastCalledWith(rest.endsAt);
          restsKept += 1;
        }
        seen.done = rows[0].session;
        seen.hurt = rows[0].hurt.length;
      }
    }
    await checkSaved(await openStore(file));
    workouts += 1;
    file.close();
  }
  expect(stops).toBe(100);
  expect(inWrite).toBeGreaterThan(20);
  process.stdout.write(`inWrite=${inWrite} workouts=${workouts} rests=${restsKept}\n`);
  expect(workouts).toBeGreaterThan(3);
  expect(restsKept).toBeGreaterThan(10);
  expect(send).not.toHaveBeenCalled();
}, 90_000);
