/** A new phone on a server that already has everything. */
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { fakeServer } from "./helpers/fakeServer";
import {
  BENCH,
  closeAll,
  CORE,
  newPhone,
  PLANK,
  PRESS,
  setUp,
  sync,
  targetsOn,
  train,
  UPPER,
  workoutIds,
} from "./helpers/phone";

jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));

beforeEach(() => jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] }));
afterEach(() => {
  jest.useRealTimers();
  closeAll();
});

async function twoPhones(sessions: (old: Awaited<ReturnType<typeof newPhone>>) => Promise<void>) {
  const old = await newPhone();
  await setUp(old);
  await sessions(old);
  const server = fakeServer();
  await sync(old, server, 9);
  const phone = await newPhone();
  await sync(phone, server, 9);
  return { old, phone, server };
}

const numbers = (targets: Awaited<ReturnType<typeof targetsOn>>, key: string) =>
  targets[key]!.sets.map(({ kg, reps, seconds }) => ({ kg, reps, seconds }));

test("gets the same workouts, plan, routines and next targets", async () => {
  const { old, phone } = await twoPhones(async (store) => {
    await train(store, 2, UPPER, {}, (_, key) => ({ kg: key === BENCH ? 40 : 25, reps: 12 }));
    await train(store, 3, CORE, {}, () => ({ seconds: 30 }));
    await train(store, 5, UPPER, { feel: "easy" });
    await train(store, 8, CORE);
  });

  expect(await workoutIds(phone)).toEqual(await workoutIds(old));
  expect(await workoutIds(phone)).toHaveLength(4);
  expect(await phone.get("plan", "current")).toEqual(await old.get("plan", "current"));
  expect(await phone.list("routine")).toEqual(expect.arrayContaining(await old.list("routine")));
  expect(await phone.list("routine")).toHaveLength(2);

  for (const [routine, keys] of [
    [UPPER, [BENCH, PRESS]],
    [CORE, [PLANK]],
  ] as const) {
    const before = await targetsOn(old, 9, routine);
    const after = await targetsOn(phone, 9, routine);
    for (const key of keys) expect(numbers(after, key)).toEqual(numbers(before, key));
  }
});

test("training on it once adds one workout to the server", async () => {
  const { phone, server } = await twoPhones(async (store) => {
    await train(store, 2, UPPER, {}, () => ({ kg: 40 }));
    await train(store, 3, CORE);
  });
  const routine = (await phone.list<typeof UPPER>("routine")).find((r) => r.id === UPPER.id)!;
  await train(phone, 9, routine);
  await sync(phone, server, 9);
  expect(server.data.workouts).toHaveLength(3);
  expect(server.data.presets).toHaveLength(2);
  expect(server.data.exercises).toHaveLength(3);
});

test("gets a pain of the last weeks, and the hurt lift is not heavier there", async () => {
  const { old, phone } = await twoPhones(async (store) => {
    await train(store, 2, UPPER, {}, () => ({ kg: 40, reps: 12 }));
    await train(store, 5, UPPER, { hurt: [{ key: BENCH, area: "shoulder" }] });
  });
  const hurtIn = async (store: typeof old) =>
    (await store.list<WorkoutRecord>("workout")).flatMap((w) =>
      w.exercises.flatMap((e) => (e.pain ? [e.key] : [])),
    );
  expect(await hurtIn(phone)).toEqual([BENCH]);

  const before = numbers(await targetsOn(old, 9, UPPER), BENCH);
  const after = numbers(await targetsOn(phone, 9, UPPER), BENCH);
  expect(before[0]!.kg).toBeLessThan(40);
  after.forEach((set, i) => expect(set.kg).toBeLessThanOrEqual(before[i]!.kg));
});
