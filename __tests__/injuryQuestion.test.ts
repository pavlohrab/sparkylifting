/** Whether Train asks a phone that got its workouts from the server about injuries. */
import { asksInjuries, musclesOf } from "../src/core/body";
import { liveBody } from "../src/services/liveBody";
import { mockExercises } from "../src/services/mockExercises";
import { readBackup, writeBackup } from "../src/services/store/backup";
import { fakeServer } from "./helpers/fakeServer";
import { closeAll, day, newPhone, setUp, sync, train, UPPER } from "./helpers/phone";

jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));

beforeEach(() => jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] }));
afterEach(() => {
  jest.useRealTimers();
  closeAll();
});

test("asks only after a pull asked for it, and while Your body is unused", () => {
  expect(asksInjuries("ask", 0)).toBe(true);
  expect(asksInjuries("ask", 1)).toBe(false);
  expect(asksInjuries("no", 0)).toBe(false);
  expect(asksInjuries(null, 0)).toBe(false);
});

const bodyOf = (store: Awaited<ReturnType<typeof newPhone>>) => liveBody(store, mockExercises());

/** A server with one workout of another phone. */
async function filled() {
  const old = await newPhone();
  await setUp(old);
  await train(old, 2, UPPER);
  const server = fakeServer();
  await sync(old, server, 9);
  return { old, server };
}

test("a new phone that got workouts is asked, and No is for good", async () => {
  const { old, server } = await filled();
  const phone = await newPhone();
  expect(await bodyOf(phone).asksInjuries()).toBe(false);
  await sync(phone, server, 9);
  expect(await bodyOf(phone).asksInjuries()).toBe(true);

  await bodyOf(phone).noInjuries();
  expect(await bodyOf(phone).asksInjuries()).toBe(false);
  await train(old, 3, UPPER);
  await sync(old, server, 9);
  await sync(phone, server, 9);
  expect(await bodyOf(phone).asksInjuries()).toBe(false);
});

test("a mark that is over also counts as Your body was used", async () => {
  const { server } = await filled();
  const phone = await newPhone();
  await sync(phone, server, 9);
  const now = { day: day(9), at: `${day(9)}T10:00:00.000Z` };
  await bodyOf(phone).mark(musclesOf("shoulder"), "sore", now);
  await bodyOf(phone).unmark(musclesOf("shoulder"), now);
  expect(await bodyOf(phone).asksInjuries()).toBe(false);
});

test("a phone with its own workouts is not asked when it connects", async () => {
  const { server } = await filled();
  const phone = await newPhone();
  await setUp(phone);
  await train(phone, 4, UPPER);
  await sync(phone, server, 9);
  expect(await bodyOf(phone).asksInjuries()).toBe(false);
});

test("a copy that is brought back has the answer", async () => {
  const { server } = await filled();
  const phone = await newPhone();
  await sync(phone, server, 9);
  await bodyOf(phone).noInjuries();
  const copy = readBackup(await writeBackup(phone, null));
  const row = expect.objectContaining({ kind: "setting", id: "injury-question", value: "no" });
  expect(copy).toMatchObject({ rows: expect.arrayContaining([row]) });
});

test("a phone that only trains after it connected is not asked", async () => {
  const phone = await newPhone();
  await setUp(phone);
  await sync(phone, fakeServer(), 9);
  await train(phone, 4, UPPER);
  expect(await bodyOf(phone).asksInjuries()).toBe(false);
});
