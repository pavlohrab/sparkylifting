/** No pain of a cardio workout is lost, and a delete takes back what the workout set. */
import { fireEvent, screen } from "@testing-library/react-native";
import type { Mark } from "../src/core/body";
import { CopyButtons } from "../src/screens/CopyButtons";
import { liveAppCardio } from "../src/services/cardioApp";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { readBackup, replaceAll, writeBackup } from "../src/services/store/backup";
import type { Backup } from "../src/services/store/backup";
import { openStore } from "../src/services/store/openStore";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/cardio/switch", () => ({ CARDIO: true }));

const TODAY = "2026-12-28";

async function setup() {
  const db = createRawTestDb();
  const store = await openStore(db);
  const body = liveBody(store, mockExercises());
  const workout = liveWorkout(store, body);
  const cardio = liveAppCardio(store, { body, workout });
  const openPains = async () =>
    (await store.list<Mark>("mark")).filter((m) => m.to === null).map((m) => m.muscle);
  const copy = async () => readBackup(await writeBackup(store, null)) as Backup;
  return { db, store, body, workout, cardio, openPains, copy };
}

async function start(t: Awaited<ReturnType<typeof setup>>) {
  const started = await t.cardio.start({ id: "tread-walk-20m" }, TODAY);
  if (started.state !== "started") throw new Error(started.state);
  jest.setSystemTime(Date.now() + 20 * 60_000);
  return started.uid;
}

const now = () => ({ day: TODAY, at: new Date().toISOString() });

beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 11, 28, 10) }));
afterEach(() => jest.useRealTimers());

test("a delete takes back a pain said at Save, also when the writes take time", async () => {
  const t = await setup();
  const uid = await start(t);
  // On a phone the time goes on between the finish and the mark
  const list = t.store.list;
  t.store.list = async (kind) => {
    jest.setSystemTime(Date.now() + 5);
    return list(kind);
  };
  await t.cardio.finish(uid, { hurt: "knee" });
  expect(await t.openPains()).not.toHaveLength(0);
  await t.cardio.remove(uid);
  expect(await t.openPains()).toEqual([]);
});

test("a copy from before cardio keeps the pains of the cardio workouts that it keeps", async () => {
  const t = await setup();
  const old = await t.copy();
  const uid = await start(t);
  await t.cardio.finish(uid, { hurt: "knee" });
  await replaceAll(t.db, old);
  expect(await t.cardio.list()).toHaveLength(1);
  expect((await t.openPains()).sort()).toEqual(["hamstrings", "quads"]);
  // And the delete still takes them back
  await t.cardio.remove(uid);
  expect(await t.openPains()).toEqual([]);
});

test("also a pain that a newer mark held, and each muscle once", async () => {
  const t = await setup();
  await t.body.mark(["quads"], "hurt", now());
  const old = await t.copy();
  await t.body.mark(["hamstrings"], "hurt", now());
  const uid = await start(t);
  // No new mark for the hamstrings, so the workout holds none for them
  await t.cardio.finish(uid, { hurt: "knee" });
  await replaceAll(t.db, old);
  expect((await t.openPains()).sort()).toEqual(["hamstrings", "quads"]);
});

test("a copy with cardio brings the phone back as it was", async () => {
  const t = await setup();
  const first = await start(t);
  await t.cardio.finish(first);
  const saved = await t.copy();
  jest.setSystemTime(Date.now() + 60_000);
  const second = await start(t);
  await t.cardio.finish(second, { hurt: "knee" });
  await replaceAll(t.db, saved);
  expect((await t.cardio.list()).map((one) => one.uid)).toEqual([first]);
  expect(await t.openPains()).toEqual([]);
});

test("no copy is brought back while cardio runs", async () => {
  jest.useRealTimers();
  const t = await setup();
  await t.cardio.start({ id: "tread-walk-20m" }, TODAY);
  drawScreen(CopyButtons, {}, { cardio: t.cardio, workout: t.workout });
  await moment();
  fireEvent.press(screen.getByText("Bring a copy back"));
  expect(screen.getByRole("button", { name: "Bring a copy back" })).toBeDisabled();
  screen.getByText("Finish your workout first.");
  await t.cardio.discard();
  await moment();
  expect(screen.getByRole("button", { name: "Bring a copy back" })).toBeEnabled();
});

test("the sheet counts the cardio workouts of the copy", async () => {
  const t = await setup();
  await t.cardio.finish(await start(t));
  const saved = await t.copy();
  jest.useRealTimers();
  const backup = { save: async () => {}, pick: async () => saved, bringBack: async () => {} };
  drawScreen(CopyButtons, {}, { backup, cardio: t.cardio, workout: t.workout });
  await moment();
  fireEvent.press(screen.getByText("Bring a copy back"));
  await moment();
  screen.getByText("The copy has 1 workout.");
});
