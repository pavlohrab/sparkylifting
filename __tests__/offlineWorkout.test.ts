/**
 * A whole workout without a connection, on one database, with the app stopped in the middle. The
 * database is real and `fetch` is a mock that no call of training may reach.
 */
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
  benchKgs,
  DAY,
  doneOf,
  LIFTS,
  OK,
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
jest.mock("expo-network", () => ({ addNetworkStateListener: () => ({ remove: () => {} }) }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));

const realFetch = global.fetch;
const send = jest.fn<Promise<never>, unknown[]>();
const alarm = {
  set: jest.fn(async (_: string | null) => {}),
  exact: async () => true,
  openExactSettings: async () => {},
};
let db: ReturnType<typeof createRawTestDb>;

beforeEach(() => {
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "queueMicrotask", "setImmediate"] });
  db = createRawTestDb();
  secrets.clear();
  send.mockReset().mockRejectedValue(new TypeError("Network request failed"));
  global.fetch = send as unknown as typeof fetch;
  jest.mocked(addLog).mockClear();
  alarm.set.mockClear();
});
afterEach(() => {
  global.fetch = realFetch;
  jest.useRealTimers();
  db.close();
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
  app.stop();
  await dropTimers();
  alarm.set.mockClear();
  wait(30);
  app = await openApp();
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

  await app.workouts.finish(OK, DAY);
  const { targets } = await app.workouts.prepare(ROUTINE, "2026-01-08", []);
  app.stop();
  await dropTimers();
  wait(3 * 86_400);
  app = await openApp();
  expect(await app.workouts.resume()).toBe("none");
  const store = await openStore(db);
  const workouts = await store.list<WorkoutRecord>("workout");
  expect(workouts.map(({ id }) => id)).toEqual([session.id]);
  const saved = workouts[0]!;
  expect(saved.exercises.map(({ key }) => key)).toEqual(LIFTS);
  expect(saved.exercises.flatMap(({ sets }) => sets.map(({ completedAt }) => completedAt))).toEqual(
    times,
  );
  expect(saved.exercises[0]!.pain).not.toBeNull();
  const marks = (await app.body.read("2026-01-08")).marks.filter(({ kind }) => kind === "hurt");
  expect(marks.length).toBeGreaterThan(0);
  expect((await app.workouts.prepare(ROUTINE, "2026-01-08", [])).targets).toEqual(targets);
  const [first, second, third, fourth] = benchKgs(saved);
  expect([first, second]).toEqual([40, 40]);
  expect(Math.max(third!, fourth!)).toBeLessThan(40);
  expect(targets[BENCH]!.sets.every(({ kg }) => kg < 40)).toBe(true);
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
    // Only the sync asked, and only while no workout was running
    expect(asked).toBeGreaterThan(0);
    expect(app.sync.status().state).toBe("paused");
  }
});

test("a sync after the finish fails quietly and keeps the workout for later", async () => {
  await connect();
  const app = await openApp();
  await app.workouts.start(ROUTINE, DAY, []);
  const asked = send.mock.calls.length;
  await tickSets(app.workouts, 12);
  await settle(20 * 60_000);
  expect(send).toHaveBeenCalledTimes(asked);
  await app.workouts.finish(OK, DAY);
  await settle(2000);
  expect(send.mock.calls.length).toBeGreaterThan(asked);
  expect(app.sync.status()).toEqual({ state: "paused", sent: 0, total: 1 });
  app.stop();
});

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
  let workouts = 0;
  let restsKept = 0;
  while (stops < 100) {
    const file = createRawTestDb();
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
      await dropTimers();
      const after = await openStore(file);
      const rows = await after.list<Running>("running");
      const records = await after.list<WorkoutRecord>("workout");
      expect(rows.length + records.length).toBeLessThanOrEqual(1);
      if (seen.done) expect(rows.length + records.length).toBe(1);
      if (rows[0]) {
        check(rows[0], seen);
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
    const last = await openStore(file);
    expect(await last.get("running", "current")).toBeNull();
    const records = await last.list<WorkoutRecord>("workout");
    expect(records).toHaveLength(1);
    const sets = records[0]!.exercises.flatMap((e) => e.sets);
    expect(sets).toHaveLength(12);
    expect(records[0]!.exercises[0]!.pain).not.toBeNull();
    const times = sets.map(({ completedAt }) => completedAt!);
    expect(new Set(times).size).toBe(12);
    const [one, two, three, four] = benchKgs(records[0]!);
    expect([one, two]).toEqual([40, 40]);
    expect(Math.max(three!, four!)).toBeLessThan(40);
    workouts += 1;
    file.close();
  }
  expect(stops).toBe(100);
  expect(workouts).toBeGreaterThan(3);
  expect(restsKept).toBeGreaterThan(10);
  expect(send).not.toHaveBeenCalled();
}, 90_000);
