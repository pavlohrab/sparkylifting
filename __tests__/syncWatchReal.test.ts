/** Entries as SparkyFitness 1.14.1 makes them from Health Connect, Apple Health, Garmin and the web. */
import { liveBody } from "../src/services/liveBody";
import { liveHistory } from "../src/services/liveHistory";
import { liveWorkout } from "../src/services/liveWorkout";
import { liveAppCardio } from "../src/services/cardioApp";
import { mockExercises } from "../src/services/mockExercises";
import type { LocalStore } from "../src/services/store/storeTypes";
import { exerciseSessionResponseSchema } from "../src/sync/serverTypes";
import { readBackup, replaceAll, writeBackup } from "../src/services/store/backup";
import type { Backup } from "../src/services/store/backup";
import { openStore } from "../src/services/store/openStore";
import { syncOnce } from "../src/sync/syncOnce";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";
import { closeAll, day, newPhone, sync } from "./helpers/phone";

const mockSwitch = { CARDIO: true };
jest.mock("../src/cardio/switch", () => ({
  get CARDIO() {
    return mockSwitch.CARDIO;
  },
}));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

beforeEach(() => jest.useFakeTimers({ now: new Date("2026-01-05T10:00:00.000Z") }));
afterEach(() => {
  closeAll();
  jest.useRealTimers();
});

const history = (store: LocalStore) => liveHistory(store, mockExercises());
const shown = async (store: LocalStore) =>
  (await history(store).past(100, day(20))).entries.map((e) => e.name).sort();
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

let made = 0;
/** The wall clock of an instant in a zone, as the server writes it. */
const clockIn = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-GB", {
    ...{ timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  }).format(new Date(iso));

function theirs(name: string, part: object = {}) {
  const id = `00000000-0000-4000-9000-${String(++made).padStart(12, "0")}`;
  return exerciseSessionResponseSchema.parse({
    ...{ type: "individual", id, exercise_id: null, name, entry_date: day(3) },
    ...{ entry_time: "08:00:00", record_timezone: null, duration_minutes: 30, distance: null },
    ...{ superset_group: null, source: "Health Connect", sets: [] },
    exercise_snapshot: { name, category: "Cardio" },
    ...part,
  });
}
/** Health Connect: seconds as minutes, km, the clock in the zone of the profile. */
const connect = (iso: string, profile: string, part: object = {}) =>
  theirs("Walking", {
    ...{ entry_time: `${clockIn(iso, profile)}:00`, record_timezone: profile, distance: 2.41 },
    duration_minutes: 31.4166,
    sets: [
      {
        ...{ id: made + 1, set_number: 1, set_type: "Working Set", reps: null, weight: null },
        ...{ duration: 1885, rest_time: null, rpe: null, completed_at: null },
      },
    ],
    ...part,
  });
/** Garmin: the clock of the place, no zone, minutes and km. */
const garmin = (time: string, part: object = {}) =>
  theirs("Utrecht Walking", {
    ...{ entry_time: time, source: "garmin", distance: 2.4, duration_minutes: 30.2 },
    exercise_snapshot: { name: "Walking", category: "cardio" },
    ...part,
  });

async function brought(...sessions: ReturnType<typeof theirs>[]) {
  const phone = await newPhone();
  const server = fakeServer();
  server.data.workouts.push(...sessions);
  await sync(phone, server, 5);
  return phone;
}

test.each([
  ["Health Connect", connect("2026-01-03T08:00:00Z", "UTC")],
  ["Apple Health, no distance", theirs("Outdoor walk", { source: "HealthKit", distance: 0 })],
  ["Garmin", garmin("08:00")],
  ["the web", theirs("Walking", { source: "manual", entry_time: null })],
])("a walk of %s comes in", async (_, session) => {
  expect(await shown(await brought(session))).toHaveLength(1);
});

test("a walk of a watch and of the app that reads it counts once", async () => {
  // The same walk: Garmin sends it to SparkyFitness and also writes it to Health Connect
  const time = "08:00";
  const at = new Date(`${day(3)}T${time}:00`).toISOString();
  const phone = await brought(garmin(time), connect(at, zone()));
  expect(await shown(phone)).toHaveLength(1);
});

test("two walks right after each other both stay", async () => {
  const phone = await brought(garmin("08:00"), garmin("08:30", { name: "Second" }));
  expect(await shown(phone)).toHaveLength(2);
});

test("a clock of another zone than the phone's is read in that zone", async () => {
  // The profile is in Tokyo. The phone records its own walk at the same moment.
  const phone = await newPhone();
  const cardio = liveAppCardio(phone, {
    body: liveBody(phone, mockExercises()),
    workout: liveWorkout(phone, liveBody(phone, mockExercises())),
  });
  await cardio.start({ id: "tread-walk-20m" }, day(5));
  jest.setSystemTime(Date.now() + 20 * 60_000);
  await cardio.finish((await cardio.running())!.running.uid);
  const server = fakeServer();
  server.data.workouts.push(
    connect("2026-01-05T10:00:00Z", "Asia/Tokyo", { entry_date: day(5), duration_minutes: 20 }),
  );
  await sync(phone, server, 5);
  expect(await shown(phone)).toHaveLength(1);
});

test("an entry of a plan for a day to come is not done yet", async () => {
  const phone = await brought(theirs("Walking", { source: "Workout Plan", entry_date: day(9) }));
  expect(await shown(phone)).toEqual([]);
});

test.each(["Hand Cycling", "Wheelchair Run Pace"])("%s counts for no leg", async (name) => {
  const phone = await brought(theirs(name));
  expect((await history(phone).week(7, day(5))).cardio).toEqual({});
});

test("a long walk from the watch leaves the legs rested", async () => {
  const phone = await brought(theirs("Walking", { entry_date: day(4), duration_minutes: 300 }));
  expect((await liveBody(phone, mockExercises()).read(day(5))).tired).toEqual({});
});

test.each([
  ["reps", { reps: 8, weight: null }],
  ["a weight", { reps: null, weight: 20 }],
])("an entry of the category cardio with %s never becomes a walk", async (_, set) => {
  const full = { id: 1, set_number: 1, set_type: null, duration: null, rest_time: null };
  const sets = [{ ...full, rpe: null, completed_at: null, ...set }];
  const phone = await brought(theirs("Farmer's walk", { sets }));
  expect(await phone.list("cardio")).toEqual([]);
});

test.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])(
  "random run %i changes nothing on a server",
  async (seed) => {
    let n = seed * 7919;
    const pick = (of: number) => (n = (n * 48271) % 2147483647) % of;
    const servers = { a: fakeServer(), b: fakeServer() };
    const put = { a: [] as string[], b: [] as string[] };
    const dbs: ReturnType<typeof createRawTestDb>[] = [];
    const make = async () => {
      const db = createRawTestDb();
      dbs.push(db);
      return { db, store: await openStore(db), account: "a" as "a" | "b" };
    };
    const phones = [await make(), await make()];
    const done: string[] = [];
    for (let step = 0; step < 40; step += 1) {
      const phone = phones[pick(2)]!;
      const act = pick(6);
      done.push(`${act}`);
      if (act === 0) {
        const to = pick(2) ? "a" : "b";
        const session = theirs("Walking", {
          entry_date: day(1 + pick(5)),
          ...(pick(2) && { entry_time: null }),
        });
        servers[to].data.workouts.push(session);
        put[to].push(JSON.stringify(session));
      } else if (act === 1) phone.account = phone.account === "a" ? "b" : "a";
      else if (act === 2) mockSwitch.CARDIO = !mockSwitch.CARDIO;
      else if (act === 3) {
        const copy = readBackup(await writeBackup(phone.store, null)) as Backup;
        const to = phones[pick(2)]!;
        await replaceAll(to.db, copy);
      } else {
        const { account, store } = phone;
        while ((await syncOnce(store, servers[account], account, day(5))).more);
      }
    }
    for (const key of ["a", "b"] as const) {
      expect(servers[key].data.workouts.map((w) => JSON.stringify(w))).toEqual(put[key]);
      expect(servers[key].data.exercises).toEqual([]);
    }
    for (const phone of phones) expect(await phone.store.list("workout")).toEqual([]);
    mockSwitch.CARDIO = true;
    dbs.forEach((db) => db.close());
  },
);
