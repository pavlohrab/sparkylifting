/** A time that was said at Finish, when the person goes Back and swims on. */
import { PARTS } from "../src/core/poolParts";
import type { PoolPart } from "../src/core/poolTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { saidAtFinish } from "../src/services/finishRecord";
import { liveBody } from "../src/services/liveBody";
import { liveSwims } from "../src/services/liveSwims";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const START = Date.parse(`${TODAY}T10:00:00.000Z`);
const alarm = { set: jest.fn(async () => {}), exact: jest.fn(), openExactSettings: jest.fn() };
const steady: PoolPart = { ...PARTS.steady.usual, repeats: 4, meters: 50 };

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
beforeEach(async () => {
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate"] });
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});

/** A new life of the app. */
async function open() {
  const body = liveBody(store, mockExercises());
  const workout = liveWorkout(store, body, alarm);
  await workout.resume();
  return { workout, swims: liveSwims(store, body, workout) };
}
type App = Awaited<ReturnType<typeof open>>;

/** Two parts, the first one ticked, and at Finish the clock is corrected to 20 minutes. */
async function correctedAt30() {
  const app = await open();
  await app.swims.startEmpty(TODAY);
  await app.swims.addPart(steady);
  await app.swims.addPart(steady);
  await app.swims.tick(0, 4, TODAY);
  jest.setSystemTime(START + 30 * 60_000);
  await app.workout.change((r) => ({ ...r, atFinish: { ...saidAtFinish(r), minutes: 20 } }));
  return app;
}
const said = (app: App) => saidAtFinish(app.workout.running()!).minutes;

test("a corrected time stays when somebody only looked back, also after a kill", async () => {
  await correctedAt30();
  const app = await open();
  await app.swims.running(TODAY);
  expect(said(app)).toBe(20);
});

test("a corrected time stays when a part is given the amounts that it has", async () => {
  const app = await correctedAt30();
  await app.swims.changePart(1, (p) => ({ ...p }));
  expect(said(app)).toBe(20);
});

test.each<[string, (app: App) => Promise<unknown>]>([
  ["a part is ticked", (app) => app.swims.tick(1, 4, TODAY)],
  ["a tick is taken back", (app) => app.swims.tick(0, 0, TODAY)],
  [
    "what was swum is corrected",
    (app) => app.swims.correctPart(0, (p) => ({ ...p, meters: 100 }), TODAY),
  ],
  ["an open part is changed", (app) => app.swims.changePart(1, (p) => ({ ...p, meters: 100 }))],
  ["a part is added", (app) => app.swims.addPart(steady)],
])("Finish shows the clock again when %s, also after a kill", async (_, act) => {
  const app = await correctedAt30();
  await act(app);
  expect(said(app)).toBeUndefined();
  expect(said(await open())).toBeUndefined();
});

test("the whole time of the clock is saved after swimming on", async () => {
  const app = await correctedAt30();
  await app.swims.tick(1, 4, TODAY);
  jest.setSystemTime(START + 50 * 60_000);
  const { atFinish } = app.workout.running()!;
  const { feel, minutes } = saidAtFinish({ atFinish });
  await app.swims.finish({ feel, hurt: "no", repeat: [], ...(minutes && { minutes }) }, TODAY);
  const [record] = await store.list<WorkoutRecord>("workout");
  expect(Date.parse(record!.finishedAt) - Date.parse(record!.startedAt)).toBe(50 * 60_000);
});
