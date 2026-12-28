/** A copy that is brought back works together with the sync. */
import { addNetworkStateListener } from "expo-network";
import { AppState } from "react-native";
import { byId } from "../src/catalog/types";
import type { Injury, Mark } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine } from "../src/core/routineTypes";
import type { Plan } from "../src/core/week";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import type { ConnectionServices } from "../src/services/connectionTypes";
import { liveSync } from "../src/services/liveSync";
import { readBackup, replaceAll, writeBackup } from "../src/services/store/backup";
import type { Backup } from "../src/services/store/backup";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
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

const TODAY = "2026-12-28";
const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Server = ReturnType<typeof fakeServer>;
type Phone = { db: ReturnType<typeof createRawTestDb>; store: LocalStore };

const dbs: { close(): void }[] = [];
async function newPhone(): Promise<Phone> {
  const db = createRawTestDb();
  dbs.push(db);
  return { db, store: await openStore(db) };
}
beforeEach(() => {
  jest.mocked(addNetworkStateListener).mockReturnValue({ remove: () => {} });
  jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: () => {} } as never);
});
afterEach(() => {
  dbs.splice(0).forEach((db) => db.close());
  jest.restoreAllMocks();
});

async function runAll(store: LocalStore, server: SyncServer, account = "ann") {
  while ((await syncOnce(store, server, account, TODAY)).more);
}

const routine = (id: string, key: string): Routine => ({
  id,
  name: `Routine ${id}`,
  folder: null,
  sport: "lift",
  exercises: [routineExercise(byId(key)!)],
});

const workout = (n: number, routineId: string, pain = false): WorkoutRecord => ({
  id: uuid(200 + n),
  date: `2026-12-${String(20 + n).padStart(2, "0")}`,
  startedAt: `2026-12-${String(20 + n).padStart(2, "0")}T10:00:00.000Z`,
  finishedAt: `2026-12-${String(20 + n).padStart(2, "0")}T11:00:00.000Z`,
  name: `Workout ${n}`,
  sport: "lift",
  routineId,
  feel: "ok",
  pain,
  exercises: [
    {
      entryId: uuid(100 + n),
      key: "barbell-bench-press",
      name: "Bench Press",
      supersetGroup: null,
      pain: pain ? { after: 1, bar: [] } : null,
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

const moment = { day: "2026-12-22", at: "2026-12-22T11:00:00.000Z" };
const injury: Injury = {
  id: "i1",
  area: "shoulder",
  side: "left",
  cleared: null,
  from: moment,
  to: null,
};
const mark: Mark = { id: "m1", muscle: "rotator-cuff", kind: "hurt", from: moment, to: null };
const plan: Plan = {
  start: "2026-12-01",
  order: ["a", "b"],
  daysPerWeek: 2,
  mode: "in-order",
  weekday: {},
};

/** 3 workouts, 2 routines and a plan, and a pain and an injury. */
async function train(store: LocalStore) {
  await store.write([
    { kind: "routine", id: "a", value: routine("a", "barbell-bench-press") },
    { kind: "routine", id: "b", value: routine("b", "plank") },
    { kind: "plan", id: "current", value: plan },
    { kind: "injury", id: injury.id, value: injury },
    { kind: "mark", id: mark.id, value: mark },
    ...[workout(1, "a"), workout(2, "b", true), workout(3, "a")].map((w) => ({
      kind: "workout" as const,
      id: w.id,
      value: w,
    })),
  ]);
}

const copyOf = async ({ store }: Phone) => {
  const read = readBackup(await writeBackup(store, null));
  if ("problem" in read) throw new Error(read.problem);
  return read;
};
const bringBack = ({ db }: Phone, copy: Backup) => replaceAll(db, copy);

const names = async (store: LocalStore, kind: "workout" | "routine") =>
  (await store.list<{ name: string }>(kind)).map((one) => one.name).sort();

async function expectAllOnce({ store }: Phone, server: Server) {
  expect(await names(store, "workout")).toEqual(["Workout 1", "Workout 2", "Workout 3"]);
  expect(await names(store, "routine")).toEqual(["Routine a", "Routine b"]);
  expect(server.data.workouts.map((w) => (w as { name: string }).name).sort()).toEqual([
    "Workout 1",
    "Workout 2",
    "Workout 3",
  ]);
  expect(server.data.presets.map((p) => p.name).sort()).toEqual(["Routine a", "Routine b"]);
  expect(server.data.plans.filter((p) => p.is_active)).toHaveLength(1);
  expect(server.data.exercises.map((e) => e.source_id).sort()).toEqual([
    "barbell-bench-press",
    "plank",
  ]);
}

async function expectPainAndInjury({ store }: Phone) {
  expect(await store.get("injury", injury.id)).toEqual(injury);
  expect(await store.get("mark", mark.id)).toEqual(mark);
  expect(await store.get("workout", uuid(202))).toEqual(workout(2, "b", true));
}

/** The old phone, with a copy from before or after its first sync, and the server after it. */
async function oldPhone(when: "before" | "after") {
  const server = fakeServer();
  const phone = await newPhone();
  await train(phone.store);
  const before = await copyOf(phone);
  await runAll(phone.store, server);
  return { server, phone, copy: when === "before" ? before : await copyOf(phone) };
}

test.each(["before", "after"] as const)(
  "a new phone connects and then brings back a copy from %s the first sync",
  async (when) => {
    const { server, copy } = await oldPhone(when);
    const phone = await newPhone();
    await runAll(phone.store, server);
    await bringBack(phone, copy);
    await runAll(phone.store, server);
    await runAll(phone.store, server);
    await expectAllOnce(phone, server);
    await expectPainAndInjury(phone);
    expect(server.data.feedback[uuid(202)]?.session?.pain).toBe(true);
  },
);

test("a workout that was made and synced after the copy comes back from the server", async () => {
  const { server, phone } = await oldPhone("after");
  // Older than a page of the history, so only a pass over all pages finds it
  const late = workout(4, "a");
  const older = (n: number) => ({
    ...structuredClone(server.data.workouts[0]!),
    id: uuid(1000 + n),
    entry_date: "2026-12-10",
    name: `Web ${n}`,
  });
  const many = Array.from({ length: 100 }, (_, n) => older(n));
  server.data.workouts.push(...many);
  await runAll(phone.store, server);
  const later = await copyOf(phone);
  await phone.store.write([
    { kind: "workout", id: late.id, value: { ...late, date: "2026-12-01" } },
  ]);
  await runAll(phone.store, server);
  await bringBack(phone, later);
  await runAll(phone.store, server);
  expect(await names(phone.store, "workout")).toContain("Workout 4");
});

test("a workout that was deleted or corrected since the copy is not doubled", async () => {
  const { server, phone, copy } = await oldPhone("after");
  await phone.store.write([
    { kind: "workout", id: uuid(201), value: null },
    { kind: "workout", id: uuid(203), value: { ...workout(3, "a"), name: "Corrected" } },
  ]);
  await runAll(phone.store, server);
  await bringBack(phone, copy);
  await runAll(phone.store, server);
  expect(await names(phone.store, "workout")).toEqual(["Workout 1", "Workout 2", "Workout 3"]);
  expect(server.data.workouts.map((w) => w.id).sort()).toEqual([uuid(202), uuid(203)]);
  // The next correction of the old version still arrives
  await phone.store.write([
    { kind: "workout", id: uuid(203), value: { ...workout(3, "a"), name: "Again" } },
  ]);
  await runAll(phone.store, server);
  expect(server.data.workouts.find((w) => w.id === uuid(203))).toMatchObject({ name: "Again" });
});

test("a preset that was changed on the web isn't written over by a copy from before the sync", async () => {
  const { server, copy } = await oldPhone("before");
  const preset = server.data.presets[0]!;
  preset.name = "Changed on the web";
  preset.exercises.push(structuredClone(server.data.presets[1]!.exercises[0]!));
  const there = structuredClone(server.data.presets);
  const phone = await newPhone();
  await bringBack(phone, copy);
  await runAll(phone.store, server);
  await runAll(phone.store, server);
  expect(server.data.presets).toEqual(there);
  expect(await names(phone.store, "routine")).toEqual(["Routine a", "Routine b"]);
});

test("a copy of another account goes to the account that is connected", async () => {
  const { copy } = await oldPhone("after");
  const server = fakeServer();
  const phone = await newPhone();
  await runAll(phone.store, server, "bob");
  await bringBack(phone, copy);
  await runAll(phone.store, server, "bob");
  await runAll(phone.store, server, "bob");
  await expectAllOnce(phone, server);
  await expectPainAndInjury(phone);
  expect(server.data.feedback[uuid(202)]?.session?.pain).toBe(true);
});

const connection: ConnectionServices = {
  connect: async () => ({ ok: true, version: "1.14.1" }),
  disconnect: async () => {},
  address: async () => "https://server.example",
  account: async () => "ann",
  onStart: async () => {},
};

async function settle() {
  for (let i = 0; i < 100; i++) await new Promise(setImmediate);
}

test("the automatic sync right after the copy is back sends nothing twice", async () => {
  const { server, copy } = await oldPhone("before");
  const phone = await newPhone();
  await bringBack(phone, copy);
  const sync = liveSync(await openStore(phone.db), connection, () => server);
  const stop = sync.listen();
  await settle();
  stop();
  await expectAllOnce(phone, server);
  await expectPainAndInjury(phone);
});

/** The server, whose answer to `method` waits until the test lets it go. */
function held(server: Server, method: keyof SyncServer) {
  let release!: () => void;
  let reached!: () => void;
  const gate = new Promise<void>((done) => (release = done));
  const isReached = new Promise<void>((done) => (reached = done));
  let isFirst = true;
  const real = server[method] as (...a: unknown[]) => Promise<unknown>;
  const slow = async (...args: unknown[]) => {
    const answer = await real(...args);
    if (isFirst) {
      isFirst = false;
      reached();
      await gate;
    }
    return answer;
  };
  return { server: { ...server, [method]: slow } as SyncServer, release, isReached };
}

test.each(["createWorkout", "savePreset", "history"] as const)(
  "a copy brought back while a sync waits for %s leaves every later correction to be sent",
  async (method) => {
    const server = fakeServer();
    const phone = await newPhone();
    await train(phone.store);
    const copy = await copyOf(phone);
    // Two corrections, so the rows of the copy have a lower change than those that are sent
    for (const name of ["x", "Workout 1"]) {
      await phone.store.write([
        { kind: "workout", id: uuid(201), value: { ...workout(1, "a"), name } },
      ]);
    }
    const slow = held(server, method);
    const old = liveSync(phone.store, connection, () => slow.server);
    const stopOld = old.listen();
    await slow.isReached;
    await bringBack(phone, copy);
    // As `openAgain` does, only after the copy is back and after the old run had time to write
    slow.release();
    await settle();
    stopOld();
    const store = await openStore(phone.db);
    const sync = liveSync(store, connection, () => server);
    const stop = sync.listen();
    await settle();
    await sync.now();
    await sync.store.write([
      { kind: "workout", id: uuid(201), value: { ...workout(1, "a"), name: "Corrected" } },
    ]);
    await sync.now();
    stop();
    expect(server.data.workouts.find((w) => w.id === uuid(201))).toMatchObject({
      name: "Corrected",
    });
    expect(server.data.workouts).toHaveLength(3);
    expect(server.data.presets).toHaveLength(2);
    await expectPainAndInjury(phone);
  },
);
