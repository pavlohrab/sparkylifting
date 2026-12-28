/** A finished cardio workout on its way to SparkyFitness and to another phone. */
import type { Record_ } from "../src/cardio/services/types";
import { liveAppCardio } from "../src/services/cardioApp";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { PresetSessionResponse } from "../src/sync/serverTypes";
import { fakeServer } from "./helpers/fakeServer";
import { closeAll, day, newPhone, sync, workoutIds } from "./helpers/phone";

const mockSwitch = { CARDIO: true };
jest.mock("../src/cardio/switch", () => ({
  get CARDIO() {
    return mockSwitch.CARDIO;
  },
}));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

beforeEach(() => {
  mockSwitch.CARDIO = true;
  jest.useFakeTimers({ now: new Date("2026-01-05T10:00:00.000Z") });
});
afterEach(() => {
  closeAll();
  jest.useRealTimers();
});

const cardioOf = (store: LocalStore) =>
  liveAppCardio(store, {
    body: liveBody(store, mockExercises()),
    workout: liveWorkout(store, liveBody(store, mockExercises())),
  });

async function walk(store: LocalStore, hurt: string | null = null): Promise<string> {
  const cardio = cardioOf(store);
  await cardio.start({ id: "tread-walk-20m" }, day(5));
  jest.setSystemTime(Date.now() + 20 * 60_000);
  const { uid } = (await cardio.running())!.running;
  await cardio.finish(uid, { feel: "hard", hurt });
  return uid;
}

const workoutsOf = (server: ReturnType<typeof fakeServer>) =>
  server.data.workouts as (PresetSessionResponse & { activity_details?: unknown[] })[];
const records = (store: LocalStore) => store.list<Record_>("cardio");

test("sends a walk once, with its time, minutes, exercise, calories and pain", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  const uid = await walk(phone, "shoulder-l");
  await sync(phone, server, 5);
  await sync(phone, server, 5);

  const [sent, ...more] = workoutsOf(server);
  expect(more).toEqual([]);
  expect(sent).toMatchObject({ id: uid, entry_date: day(5), source: "manual" });
  expect(sent!.exercises).toHaveLength(1);
  const [entry] = sent!.exercises;
  expect(entry).toMatchObject({ duration_minutes: 20 });
  expect(entry).toHaveProperty("entry_time");
  expect(entry!.calories_burned).toBeGreaterThan(0);
  expect(entry!.sets[0]!.distance).toBeGreaterThan(0);
  expect(server.data.exercises).toMatchObject([
    { source_id: "treadmill-walking", category: "cardio" },
  ]);
  expect(server.data.feedback[uid]).toEqual({
    session: { difficulty: "too_hard", pain: true },
    exercises: [{ exercise_entry_id: uid, difficulty: null, pain: true }],
  });
});

test.each(["createWorkout", "feedback"] as const)(
  "a lost answer of %s makes no second one",
  async (method) => {
    const phone = await newPhone();
    const server = fakeServer();
    const uid = await walk(phone, "shoulder-l");
    server.loseNext(method);
    await expect(sync(phone, server, 5)).rejects.toThrow();
    await sync(phone, server, 5);
    expect(workoutsOf(server)).toHaveLength(1);
    expect(server.data.feedback[uid]!.session!.pain).toBe(true);
    expect(await records(phone)).toHaveLength(1);
  },
);

test("a change and a delete go too, and Undo brings it back", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  const uid = await walk(phone);
  await sync(phone, server, 5);

  await cardioOf(phone).setMinutes(uid, 10);
  await sync(phone, server, 5);
  expect(workoutsOf(server)[0]!.exercises[0]!.duration_minutes).toBe(10);

  server.loseNext("deleteWorkout");
  const removed = await cardioOf(phone).remove(uid);
  await expect(sync(phone, server, 5)).rejects.toThrow();
  await sync(phone, server, 5);
  expect(workoutsOf(server)).toEqual([]);
  expect(await records(phone)).toEqual([]);

  await removed.undo();
  await sync(phone, server, 5);
  expect(workoutsOf(server)).toMatchObject([{ id: uid }]);
  expect(await records(phone)).toHaveLength(1);
});

test("a second phone gets it back as cardio, once, with its pain, and no lift", async () => {
  const first = await newPhone();
  const server = fakeServer();
  const uid = await walk(first, "shoulder-l");
  // The answers about it never arrive
  server.loseNext("createWorkout");
  await expect(sync(first, server, 5)).rejects.toThrow();

  const second = await newPhone();
  await sync(second, server, 5);
  await sync(second, server, 5);

  const [mine] = await records(first);
  const { marked: _, ...whole } = mine!;
  expect(await records(second)).toEqual([whole]);
  expect((await records(second))[0]).toMatchObject({ uid, hurt: "shoulder-l", feel: "hard" });
  expect(await workoutIds(second)).toEqual([]);
  expect(workoutsOf(server)).toHaveLength(1);
});

test("with cardio off nothing of it is sent or brought in", async () => {
  const first = await newPhone();
  const server = fakeServer();
  await walk(first);
  mockSwitch.CARDIO = false;
  await sync(first, server, 5);
  expect(workoutsOf(server)).toEqual([]);
  expect(server.data.exercises).toEqual([]);

  mockSwitch.CARDIO = true;
  await sync(first, server, 5);
  mockSwitch.CARDIO = false;
  const second = await newPhone();
  await sync(second, server, 5);
  expect(await records(second)).toEqual([]);
  expect(await workoutIds(second)).toEqual([]);
});

test("a workout from another phone ends the length tapped for its machine", async () => {
  const first = await newPhone();
  const second = await newPhone();
  const server = fakeServer();
  await cardioOf(second).setLength("tread", 30);
  await cardioOf(second).setLength("bike", 20);
  await walk(first);
  await sync(first, server, 5);
  await sync(second, server, 5);

  expect((await cardioOf(second).you()).len).toEqual({ bike: 20 });
});

test("a workout of this phone that the server gives back leaves a length tapped since", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  await walk(phone);
  await sync(phone, server, 5);
  await cardioOf(phone).setLength("tread", 30);
  await sync(phone, server, 5);

  expect((await cardioOf(phone).you()).len).toEqual({ tread: 30 });
});
