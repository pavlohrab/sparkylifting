/** A cardio workout that is sent again keeps what it has only on the server. */
import { liveAppCardio } from "../src/services/cardioApp";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { readBackup, replaceAll, writeBackup } from "../src/services/store/backup";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { PresetSessionResponse } from "../src/sync/serverTypes";
import { fakeServer } from "./helpers/fakeServer";
import { closeAll, day, newPhone, sync } from "./helpers/phone";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

beforeEach(() => jest.useFakeTimers({ now: new Date("2026-01-05T10:00:00.000Z") }));
afterEach(() => {
  closeAll();
  jest.useRealTimers();
});

const cardioOf = (store: LocalStore) =>
  liveAppCardio(store, {
    body: liveBody(store, mockExercises()),
    workout: liveWorkout(store, liveBody(store, mockExercises())),
  });

async function walk(store: LocalStore, hurt: string | null = "shoulder-l"): Promise<string> {
  const cardio = cardioOf(store);
  await cardio.start({ id: "tread-walk-20m" }, day(5));
  jest.setSystemTime(Date.now() + 20 * 60_000);
  const { uid } = (await cardio.running())!.running;
  await cardio.finish(uid, { feel: "hard", hurt });
  return uid;
}

const first = (server: ReturnType<typeof fakeServer>) =>
  server.data.workouts[0] as PresetSessionResponse;

test("an edit on the phone keeps what was added on the web", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  const uid = await walk(phone);
  await sync(phone, server, 5);

  const there = first(server);
  there.name = "Walk with Ana";
  const entry = there.exercises[0]!;
  Object.assign(entry, { notes: "Windy" });
  Object.assign(entry.sets[0]!, { notes: "New shoes" });
  there.exercises.push({ ...structuredClone(entry), id: "web", notes: "Added on the web" });
  server.data.feedback[uid]!.session!.pain_note = "Front of it";

  await cardioOf(phone).setMinutes(uid, 10);
  await sync(phone, server, 5);

  expect(first(server).name).toBe("Walk with Ana");
  expect(first(server).exercises).toMatchObject([
    { id: uid, duration_minutes: 10, notes: "Windy", sets: [{ notes: "New shoes" }] },
    { id: "web", notes: "Added on the web", sets: [{ completed_at: expect.any(String) }] },
  ]);
  expect(first(server).exercises[0]!.sets).toHaveLength(1);
  expect(server.data.feedback[uid]!.session).toMatchObject({
    pain: true,
    pain_note: "Front of it",
  });
});

test("an edit that wasn't sent still goes after a copy without cardio is brought back", async () => {
  const db = createRawTestDb();
  const phone = await openStore(db);
  const server = fakeServer();
  const copy = readBackup(await writeBackup(phone, null));
  if ("problem" in copy) throw new Error(copy.problem);
  const uid = await walk(phone);
  await sync(phone, server, 5);
  await cardioOf(phone).setMinutes(uid, 10);
  await replaceAll(db, copy);
  await sync(phone, server, 5);

  expect(server.data.workouts).toHaveLength(1);
  expect(first(server).exercises[0]!.duration_minutes).toBe(10);
  db.close();
});

test("a delete after a copy without cardio still reaches the server", async () => {
  const db = createRawTestDb();
  const phone = await openStore(db);
  const server = fakeServer();
  const copy = readBackup(await writeBackup(phone, null));
  if ("problem" in copy) throw new Error(copy.problem);
  const uid = await walk(phone);
  await sync(phone, server, 5);
  await replaceAll(db, copy);
  await cardioOf(phone).remove(uid);
  await sync(phone, server, 5);

  expect(server.data.workouts).toEqual([]);
  db.close();
});

test("a feeling that was taken back after a lost answer leaves the server too", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  const uid = await walk(phone, null);
  server.loseNext("feedback");
  await expect(sync(phone, server, 5)).rejects.toThrow();
  await cardioOf(phone).setFeel(uid, null);
  await sync(phone, server, 5);

  expect(server.data.feedback[uid]!.session).toBeNull();
});
