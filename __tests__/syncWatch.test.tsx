/** Walks and rides that a watch or the website put into SparkyFitness. */
import { screen } from "@testing-library/react-native";
import { CardioSheet } from "../src/cardio/screens/Detail";
import type { Record_ } from "../src/cardio/services/types";
import { liveAppCardio } from "../src/services/cardioApp";
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import type { LocalStore } from "../src/services/store/storeTypes";
import { pullWorkouts } from "../src/sync/pullWorkouts";
import { exerciseSessionResponseSchema } from "../src/sync/serverTypes";
import { syncOnce } from "../src/sync/syncOnce";
import { drawScreen, moment } from "./helpers/drawScreen";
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
const history = (store: LocalStore) => liveHistory(store, mockExercises());
const records = (store: LocalStore) => store.list<Record_>("cardio");
const shown = async (store: LocalStore) =>
  (await history(store).past(10, day(20))).entries.map((e) => e.name);

let made = 0;
const uuid = () => `00000000-0000-4000-9000-${String(++made).padStart(12, "0")}`;
const clock = (at: Date) =>
  `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;

/** One entry of a watch, as SparkyFitness gives it. */
function theirs(name: string, n: number, part: object = {}) {
  return exerciseSessionResponseSchema.parse({
    type: "individual",
    id: uuid(),
    exercise_id: null,
    name,
    entry_date: day(n),
    entry_time: "08:00",
    duration_minutes: 30,
    distance: 2.5,
    superset_group: null,
    source: "Health Connect",
    sets: [],
    exercise_snapshot: { name, category: "Cardio" },
    ...part,
  });
}

/** Ours: 20 minutes on the treadmill, on day `n` from now on the clock. */
async function walk(store: LocalStore, n: number) {
  const cardio = cardioOf(store);
  const start = new Date();
  await cardio.start({ id: "tread-walk-20m" }, day(n));
  jest.setSystemTime(Date.now() + 20 * 60_000);
  await cardio.finish((await cardio.running())!.running.uid);
  return start;
}

test("comes in once with day, name, minutes and distance, and is never sent or changed", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  const session = theirs("Walking", 3);
  server.data.workouts.push(session);
  await sync(phone, server, 5);
  await sync(phone, server, 5);

  expect(await records(phone)).toMatchObject([
    { uid: session.id, date: day(3), name: "Walking", done: 1800, km: 2.5, watch: true },
  ]);
  expect(await shown(phone)).toEqual(["Walking"]);
  expect(await workoutIds(phone)).toEqual([]);
  expect(server.data.workouts).toEqual([session]);
  expect(server.data.exercises).toEqual([]);

  // Another account gets nothing of it
  const other = fakeServer();
  await syncOnce(phone, other, "other", day(5));
  expect(other.data.workouts).toEqual([]);
  expect(other.data.exercises).toEqual([]);
});

test("counts for the muscles only where the kind is known, and moves nothing", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  server.data.workouts.push(theirs("Kayaking", 3));
  await sync(phone, server, 5);
  expect((await history(phone).week(7, day(5))).cardio).toEqual({});

  server.data.workouts.push(theirs("Running", 4));
  await sync(phone, server, 5);
  expect((await history(phone).week(7, day(5))).cardio!.quads).toBeGreaterThan(0);
  expect(await cardioOf(phone).list()).toEqual([]);
});

test.each([
  ["Active Calories", { duration_minutes: 30 }],
  ["Walking", { duration_minutes: 0 }],
])("%s of %o is no workout", async (name, part) => {
  const phone = await newPhone();
  const server = fakeServer();
  server.data.workouts.push(theirs(name, 3, part));
  await sync(phone, server, 5);
  expect(await records(phone)).toEqual([]);
});

test.each(["before", "after"])("the same walk of the watch, %s ours, counts once", async (when) => {
  const phone = await newPhone();
  const server = fakeServer();
  const session = theirs("Walking", 5, {
    entry_time: clock(new Date("2026-01-05T10:02:00.000Z")),
    duration_minutes: 19,
  });
  if (when === "before") {
    server.data.workouts.push(session);
    await sync(phone, server, 5);
  }
  await walk(phone, 5);
  if (when === "after") server.data.workouts.push(session);
  await sync(phone, server, 6);
  await sync(phone, server, 9);
  expect(await shown(phone)).toHaveLength(1);
  expect(await shown(phone)).not.toContain("Walking");
});

test("a walk at another time of the day stays", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  server.data.workouts.push(
    theirs("Walking", 5, { entry_time: clock(new Date("2026-01-05T15:00:00.000Z")) }),
  );
  await walk(phone, 5);
  await sync(phone, server, 5);
  expect(await shown(phone)).toHaveLength(2);
});

test("walks skipped before come in once, a few pages at a time", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  for (let i = 0; i < 550; i += 1) {
    server.data.workouts.push(theirs("Walking", 1 + (i % 4), { entry_time: null }));
  }
  mockSwitch.CARDIO = false;
  await sync(phone, server, 5);
  expect(await records(phone)).toEqual([]);

  mockSwitch.CARDIO = true;
  const reads = () => server.requests.filter((r) => r === "history").length;
  const seen: number[] = [];
  for (let pass = 0; pass < 10 && (await records(phone)).length < 550; pass += 1) {
    const before = reads();
    await pullWorkouts(phone, server, "user", day(5));
    seen.push(reads() - before);
  }
  expect(await records(phone)).toHaveLength(550);
  expect(Math.max(...seen)).toBeLessThanOrEqual(4);
  expect(seen.length).toBeGreaterThan(1);
  const before = reads();
  await sync(phone, server, 5);
  expect(reads() - before).toBe(1);
});

test("runs of a watch don't end a pain, because nobody was asked about one", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  const from = { day: day(1), at: `${day(1)}T10:00:00.000Z` };
  const mark = { id: "m", muscle: "quads", kind: "hurt", from, to: null };
  await phone.write([{ kind: "mark", id: "m", value: mark }]);
  server.data.workouts.push(theirs("Running", 2), theirs("Running", 3));
  await sync(phone, server, 5);
  expect(await records(phone)).toHaveLength(2);
  const { marks } = await liveBody(phone, mockExercises()).read(day(5));
  expect(marks.map((one) => one.muscle)).toEqual(["quads"]);
});

test("its page shows day, minutes and distance, with nothing to change", async () => {
  const phone = await newPhone();
  const server = fakeServer();
  const session = theirs("Walking", 3);
  server.data.workouts.push(session);
  await sync(phone, server, 5);
  jest.useRealTimers();
  const Page = () => <CardioSheet uid={session.id} onClose={() => {}} onDone={() => {}} />;
  await drawScreen(Page, {}, { cardio: cardioOf(phone) });
  await moment();
  expect(await screen.findByText(/30 min, 2\.5 km, from SparkyFitness/)).toBeTruthy();
  expect(screen.queryByText("Change minutes")).toBeNull();
  expect(screen.queryByText("Delete workout")).toBeNull();
});
