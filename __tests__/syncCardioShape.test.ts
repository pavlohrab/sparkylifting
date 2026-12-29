/** What the numbers of a sent cardio workout are: the calories for the person, and when it ended. */
import { calories } from "../src/cardio/core";
import type { Record_ } from "../src/cardio/services/types";
import { cardioAsWorkout } from "../src/services/healthRecords";
import { liveAppCardio } from "../src/services/cardioApp";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import type { LocalStore } from "../src/services/store/storeTypes";
import { ApiError } from "../src/sync/http";
import { fakeServer } from "./helpers/fakeServer";
import { closeAll, day, newPhone, sync } from "./helpers/phone";

jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const START = "2026-01-05T10:00:00.000Z";
const at = (minutes: number) => new Date(Date.parse(START) + minutes * 60_000).toISOString();

beforeEach(() => jest.useFakeTimers({ now: new Date(START) }));
afterEach(() => {
  closeAll();
  jest.useRealTimers();
});

const cardioOf = (store: LocalStore) =>
  liveAppCardio(store, {
    body: liveBody(store, mockExercises()),
    workout: liveWorkout(store, liveBody(store, mockExercises())),
  });

/** A walk of twenty minutes, saved `saved` minutes after its start. */
async function walk(store: LocalStore, saved = 20) {
  const cardio = cardioOf(store);
  await cardio.start({ id: "tread-walk-20m" }, day(5));
  const { uid } = (await cardio.running())!.running;
  jest.setSystemTime(Date.parse(at(saved)));
  await cardio.finish(uid, { feel: null, hurt: null });
  return { cardio, uid, entry: (await cardio.get(uid))! };
}

const sent = (server: ReturnType<typeof fakeServer>) => {
  const workout = server.data.workouts[0]!;
  if (workout.type !== "preset") throw new Error("Not a workout");
  return workout.exercises[0]!;
};
const kcal = (e: Record_, kg?: number) =>
  calories.show(calories.cardio(e as Parameters<typeof calories.cardio>[0], kg));

test.each([50, 100])("the calories are for the %i kg that SparkyFitness knows", async (kg) => {
  const phone = await newPhone();
  const server = fakeServer({ weight: kg });
  const { entry } = await walk(phone);
  await sync(phone, server, 5);
  expect(kcal(entry, kg)).not.toBe(kcal(entry));
  expect(sent(server).calories_burned).toBe(kcal(entry, kg));
});

test.each([
  ["without a weight there", () => Promise.resolve(null)],
  ["with a key that may not read it", () => Promise.reject(new ApiError(403, "no"))],
])("%s the calories are for 70 kg", async (_, weight) => {
  const phone = await newPhone();
  const server = fakeServer();
  const { entry } = await walk(phone);
  await sync(phone, { ...server, weight }, 5);
  expect(sent(server).calories_burned).toBe(kcal(entry, 70));
});

test("fewer minutes end the workout earlier, on the server and in Health Connect", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  const { cardio, uid, entry } = await walk(phone);
  const undo = await cardio.setMinutes(uid, 10);
  const short = (await cardio.get(uid))!;
  expect(cardioAsWorkout(short).finishedAt).toBe(at(10));
  // What the marks of a pain go by stays
  expect(short.finishedAt).toBe(entry.finishedAt);
  await sync(phone, server, 5);
  expect(sent(server).sets[0]!.completed_at).toBe(at(10));
  await undo.undo();
  expect(cardioAsWorkout((await cardio.get(uid))!).finishedAt).toBe(at(20));
});

test("a workout saved hours after its clock ran out ends when the clock did", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  const { entry } = await walk(phone, 200);
  expect(cardioAsWorkout(entry).finishedAt).toBe(at(20));
  await sync(phone, server, 5);
  expect(sent(server).sets[0]!.completed_at).toBe(at(20));
});
