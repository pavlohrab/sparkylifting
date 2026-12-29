import { ExerciseType } from "react-native-health-connect";
import { byId } from "../src/catalog/types";
import { liveAppCardio } from "../src/services/cardioApp";
import { routineExercise, type Routine } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveHealth, writingHealth } from "../src/services/liveHealth";
import { liveHistory } from "../src/services/liveHistory";
import { liveSwims } from "../src/services/liveSwims";
import { savedParts } from "../src/core/pastSwims";
import { PARTS } from "../src/core/poolParts";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { type Backup, readBackup, replaceAll, writeBackup } from "../src/services/store/backup";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createRawTestDb } from "./helpers/testDb";
import { withSets } from "./helpers/savedRows";

const mockSwitch = { CARDIO: false };
jest.mock("../src/cardio/switch", () => ({
  get CARDIO() {
    return mockSwitch.CARDIO;
  },
}));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

/** Health Connect as a list of records. */
type Kept = {
  recordType: string;
  startTime: string;
  endTime: string;
  metadata: { clientRecordId: string; dataOrigin?: string };
};
let mockKept: Kept[] = [];
let mockGranted: { accessType: string; recordType: string }[] = [];
let mockStatus = 3;
let mockAllows = true;
const ALL = [
  { accessType: "read", recordType: "ExerciseSession" },
  { accessType: "write", recordType: "ExerciseSession" },
  { accessType: "write", recordType: "Distance" },
];
const mockInsert = jest.fn(async (records: Kept[]) => {
  for (const one of records) {
    mockKept.push({ ...one, metadata: { ...one.metadata, dataOrigin: "app.sparkylifting" } });
  }
  return records.map((r) => r.metadata.clientRecordId);
});
const mockDelete = jest.fn(async (type: string, _ids: string[], clientIds: string[]) => {
  mockKept = mockKept.filter(
    (r) => r.recordType !== type || !clientIds.includes(r.metadata.clientRecordId),
  );
});
const plainDelete = mockDelete.getMockImplementation()!;
const mockAsk = jest.fn(async (asked: typeof ALL) => {
  if (mockAllows) mockGranted = asked;
  return mockGranted;
});
jest.mock("react-native-health-connect", () => ({
  ...jest.requireActual<object>("react-native-health-connect"),
  getSdkStatus: async () => mockStatus,
  initialize: async () => true,
  requestPermission: (asked: typeof ALL) => mockAsk(asked),
  getGrantedPermissions: async () => mockGranted,
  insertRecords: (records: Kept[]) => mockInsert(records),
  deleteRecordsByUuids: (type: string, ids: string[], clientIds: string[]) =>
    mockDelete(type, ids, clientIds),
  readRecords: async (type: string) => ({
    records: mockKept.filter((r) => r.recordType === type),
  }),
}));

const DAY = "2027-01-12";
const at = (time: string) => `${DAY}T${time}:00.000Z`;
const goTo = (time: string) => jest.setSystemTime(new Date(at(time)));

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  jest.useFakeTimers({
    now: new Date(at("08:00")),
    doNotFake: ["nextTick", "setImmediate", "setTimeout", "clearTimeout"],
  });
  db = createRawTestDb();
  store = await openStore(db);
  mockKept = [];
  mockGranted = [];
  mockStatus = 3;
  mockSwitch.CARDIO = false;
  mockAllows = true;
  mockInsert.mockClear();
  mockDelete.mockReset().mockImplementation(plainDelete);
  mockAsk.mockClear();
});
afterEach(async () => {
  await settle();
  jest.useRealTimers();
  db.close();
});

/** Until what runs behind a write is done. */
async function settle() {
  for (let i = 0; i < 50; i++) await new Promise(setImmediate);
}

const press = routineExercise(byId("barbell-bench-press")!);
const upper: Routine = {
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises: [press] },
};

/** The services as the app has them. */
function app() {
  const health = liveHealth(store);
  const written = writingHealth(store, health);
  const body = liveBody(written, mockExercises());
  const alarm = { set: async () => {}, exact: async () => true, openExactSettings: async () => {} };
  return {
    health,
    written,
    workout: liveWorkout(written, body, alarm),
    history: liveHistory(written, mockExercises()),
  };
}

/** Starts, ticks everything and finishes. Gives the id. */
async function train({ workout }: ReturnType<typeof app>, from: string, to: string) {
  goTo(from);
  await workout.start(upper, DAY, []);
  await workout.change((r) => ({
    ...r,
    session: {
      ...r.session,
      exercises: r.session.exercises.map((e) => ({
        ...e,
        sets: e.sets.map((s) => ({ ...s, kg: 40, reps: 10, completedAt: at(from) })),
      })),
    },
  }));
  goTo(to);
  const { sessionId } = await workout.finish({ feel: "ok", hurt: "no", repeat: [] }, DAY);
  await settle();
  return sessionId;
}

/** The ids of the workouts that have a session in Health Connect, one for each record. */
const sessions = () =>
  mockKept
    .filter((r) => r.recordType === "ExerciseSession")
    .map((r) => r.metadata.clientRecordId.replace(/^sparky-exercise-(.*)-session-\d+$/, "$1"))
    .sort();

const swim = (id: string): WorkoutRecord => ({
  ...{ id, date: DAY, startedAt: at("19:00"), finishedAt: at("20:00"), name: "Swim" },
  ...{ sport: "swim", routineId: null, feel: null, pain: false },
  exercises: [
    {
      ...{ entryId: "e", key: "pool:easy", name: "Easy", supersetGroup: null, pain: null },
      ...{ state: null, program: false, planned: 1, asked: null, full: null },
      sets: [
        {
          ...{ kg: 0, reps: null, seconds: 60, warmup: false, meters: 400, setType: null },
          ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: null },
        },
      ],
    },
  ],
});

/** A record of another app. */
const other = (from: string, to: string, id = "x", app = "com.other.app"): Kept => ({
  ...{ recordType: "ExerciseSession", startTime: at(from), endTime: at(to) },
  metadata: { clientRecordId: id, dataOrigin: app },
});
const SPARKY = "com.SparkyApps.SparkyFitnessMobile";

test("a walk that came in from a watch never goes to Health Connect", async () => {
  const value = {
    ...{ uid: "w", id: "watch", name: "Walking", date: DAY, day: 0, kind: "timer", sec: 1800 },
    ...{ effort: 2, done: 1800, startedAt: at("08:00"), watch: true },
  };
  await store.write([{ kind: "cardio", id: "w", value }]);
  const { health } = app();
  await health.turnOn();
  await health.writeDay(DAY);
  expect(mockInsert).not.toHaveBeenCalled();
});

test("is off at first, and a finish then calls nothing", async () => {
  const phone = app();
  expect(await phone.health.isOn()).toBe(false);
  await train(phone, "09:00", "10:00");
  expect(mockInsert).not.toHaveBeenCalled();
  expect(mockDelete).not.toHaveBeenCalled();
});

test("turning on asks for the permissions and stays on", async () => {
  expect(await app().health.turnOn()).toBe("on");
  expect(mockAsk).toHaveBeenCalledWith(expect.arrayContaining(ALL));
  expect(await app().health.isOn()).toBe(true);
  await app().health.turnOff();
  expect(await app().health.isOn()).toBe(false);
});

test("a refused permission stays off", async () => {
  mockAllows = false;
  expect(await app().health.turnOn()).toBe("refused");
  expect(await app().health.isOn()).toBe(false);
});

test("a phone without Health Connect is told so", async () => {
  mockStatus = 1;
  expect(await app().health.turnOn()).toBe("missing");
  expect(mockAsk).not.toHaveBeenCalled();
});

test("each finish leaves one record for each workout of the day", async () => {
  const phone = app();
  await phone.health.turnOn();
  const first = await train(phone, "09:00", "10:00");
  const second = await train(phone, "17:00", "18:00");
  expect(sessions()).toEqual([first, second].sort());
});

test("writing a day again makes no second record", async () => {
  const phone = app();
  await phone.health.turnOn();
  const id = await train(phone, "09:00", "10:00");
  const before = mockKept[0]!.metadata.clientRecordId;
  goTo("11:00");
  await phone.health.writeDay(DAY);
  expect(mockDelete).toHaveBeenCalledWith("ExerciseSession", [], [before]);
  expect(sessions()).toEqual([id]);
});

test("two calls for a day run one after another", async () => {
  await store.write([{ kind: "workout", id: "s", value: swim("s") }]);
  const { health } = app();
  await health.turnOn();
  await Promise.all([health.writeDay(DAY), health.writeDay(DAY)]);
  expect(sessions()).toEqual(["s"]);
});

test("a changed, a deleted and a brought back workout follow", async () => {
  const phone = app();
  await phone.health.turnOn();
  const first = await train(phone, "09:00", "10:00");
  const second = await train(phone, "17:00", "18:00");

  goTo("19:00");
  const done = (await phone.history.workout(first))!;
  await phone.history.change(
    first,
    done.exercises.map((e) => ({
      entryId: e.entryId,
      sets: e.sets.map((s) => ({ ...s, kg: 30 })),
    })),
  );
  await settle();
  expect(sessions()).toEqual([first, second].sort());
  expect(JSON.stringify(mockKept)).toContain("@ 30 kg");

  goTo("19:01");
  const { undo } = await phone.workout.remove(first);
  await settle();
  expect(sessions()).toEqual([second]);

  goTo("19:02");
  await undo();
  await settle();
  expect(sessions()).toEqual([first, second].sort());
});

test("the last workout of a day takes its record along when deleted", async () => {
  const phone = app();
  await phone.health.turnOn();
  const id = await train(phone, "09:00", "10:00");
  goTo("11:00");
  await phone.workout.remove(id);
  await settle();
  expect(mockKept).toEqual([]);
});

test("a workout whose day changes is there once", async () => {
  const { health, written } = app();
  await health.turnOn();
  await written.write([{ kind: "workout", id: "s", value: swim("s") }]);
  await settle();
  goTo("12:00");
  const moved = { ...swim("s"), date: "2027-01-13" };
  await written.write([{ kind: "workout", id: "s", value: moved, ifChange: 1 }]);
  await settle();
  expect(sessions()).toEqual(["s"]);
});

test("an error of Health Connect stays away from Finish, and the next write repairs it", async () => {
  const phone = app();
  await phone.health.turnOn();
  mockInsert.mockRejectedValueOnce(new Error("no"));
  const id = await train(phone, "09:00", "10:00");
  expect(sessions()).toEqual([]);
  await phone.health.writeDay(DAY);
  expect(sessions()).toEqual([id]);
});

test("Finish doesn't wait for Health Connect", async () => {
  const phone = app();
  await phone.health.turnOn();
  let release = () => {};
  mockInsert.mockImplementationOnce(() => new Promise((done) => (release = () => done([]))));
  await train(phone, "09:00", "10:00");
  expect(mockInsert).toHaveBeenCalled();
  release();
});

test("a stop between the insert and its end leaves one record", async () => {
  const phone = app();
  await phone.health.turnOn();
  const real = mockInsert.getMockImplementation()!;
  mockInsert.mockImplementationOnce(async (records) => {
    await real(records);
    throw new Error("killed");
  });
  const id = await train(phone, "09:00", "10:00");
  goTo("11:00");
  await phone.health.writeDay(DAY);
  expect(sessions()).toEqual([id]);
});

test("a swim has its distance, and none without that permission", async () => {
  await store.write([{ kind: "workout", id: "s", value: swim("s") }]);
  const { health } = app();
  await health.turnOn();
  await health.writeDay(DAY);
  expect(mockKept.map((r) => r.recordType)).toEqual(["ExerciseSession", "Distance"]);

  mockGranted = ALL.filter((p) => p.recordType !== "Distance");
  mockKept = [];
  goTo("21:00");
  await health.writeDay(DAY);
  expect(mockKept.map((r) => r.recordType)).toEqual(["ExerciseSession"]);
});

test("a workout that another app recorded isn't written, and its record stays", async () => {
  const theirs = other("09:05", "10:00");
  mockKept = [theirs];
  const phone = app();
  await phone.health.turnOn();
  await train(phone, "09:00", "10:00");
  const second = await train(phone, "17:00", "18:00");
  expect(mockKept).toContain(theirs);
  expect(sessions()).toEqual([second, "x"].sort());
});

test("nothing is written without the permission to read workouts", async () => {
  const phone = app();
  await phone.health.turnOn();
  mockGranted = ALL.filter((p) => p.accessType !== "read");
  await train(phone, "09:00", "10:00");
  expect(mockInsert).not.toHaveBeenCalled();
});

test("a workout that came from the server isn't written", async () => {
  const { health, written } = app();
  await health.turnOn();
  const link = {
    ...{ serverId: "p", state: "linked" as const, sentChange: 1, revision: 1 },
    original: { pulled: true },
  };
  await written.write(
    [{ kind: "workout", id: "s", value: swim("s") }],
    [{ account: "a", kind: "workout", id: "s", link }],
  );
  await written.write([{ kind: "workout", id: "t", value: swim("t") }]);
  await settle();
  expect(sessions()).toEqual(["t"]);
});

test("sees that the SparkyFitness app writes workouts too", async () => {
  const { health } = app();
  await health.turnOn();
  mockKept = [other("09:00", "10:00", "sparky-exercise-1", "app.sparkylifting")];
  expect(await health.otherAppWrites()).toBe(false);
  mockKept.push(other("09:00", "10:00", "sparky-exercise-1", SPARKY));
  expect(await health.otherAppWrites()).toBe(true);
});

test("a copy of the data has neither the switch nor the written ids", async () => {
  const phone = app();
  await phone.health.turnOn();
  await train(phone, "09:00", "10:00");
  expect(await writeBackup(store, null)).not.toContain('"health');
});

test("the row learns what Health Connect allows, also after it was turned on", async () => {
  const { health } = app();
  expect(await health.access()).toBe("refused");
  await health.turnOn();
  expect(await health.access()).toBe("allowed");
  mockGranted = ALL.slice(1);
  expect(await health.access()).toBe("refused");
  mockStatus = 1;
  expect(await health.access()).toBe("missing");
});

/** As Android says it may do: one id that isn't there fails the whole call. */
function refusesUnknownIds() {
  const real = mockDelete.getMockImplementation()!;
  const strict = async (type: string, ids: string[], clientIds: string[]) => {
    const isThere = (id: string) =>
      mockKept.some((r) => r.recordType === type && r.metadata.clientRecordId === id);
    if (!mockGranted.some((p) => p.accessType === "write" && p.recordType === type)) {
      throw new Error("SecurityException");
    }
    if (!clientIds.every(isThere)) throw new Error("RemoteException");
    await real(type, ids, clientIds);
  };
  mockDelete.mockImplementation(strict);
}

test("a day with an id that was never written is written and corrected again", async () => {
  refusesUnknownIds();
  const phone = app();
  await phone.health.turnOn();
  const first = await train(phone, "09:00", "10:00");
  mockInsert.mockRejectedValueOnce(new Error("no"));
  const second = await train(phone, "17:00", "18:00");
  goTo("19:00");
  await phone.health.writeDay(DAY);
  expect(sessions()).toEqual([first, second].sort());
  goTo("19:01");
  await phone.workout.remove(first);
  await settle();
  expect(sessions()).toEqual([second]);
});

test("a record that can't be deleted gets no twin", async () => {
  const phone = app();
  await phone.health.turnOn();
  const id = await train(phone, "09:00", "10:00");
  const real = mockDelete.getMockImplementation()!;
  mockDelete.mockRejectedValue(new Error("busy"));
  goTo("11:00");
  await expect(phone.health.writeDay(DAY)).rejects.toThrow();
  expect(sessions()).toEqual([id]);
  mockDelete.mockImplementation(real);
  goTo("12:00");
  await phone.health.writeDay(DAY);
  expect(sessions()).toEqual([id]);
});

test("a swim is still written after the distance permission was taken away", async () => {
  refusesUnknownIds();
  await store.write([{ kind: "workout", id: "s", value: swim("s") }]);
  const { health } = app();
  await health.turnOn();
  await health.writeDay(DAY);
  mockGranted = ALL.filter((p) => p.recordType !== "Distance");
  goTo("21:00");
  await health.writeDay(DAY);
  expect(sessions()).toEqual(["s"]);
  mockGranted = ALL;
  goTo("22:00");
  await health.writeDay(DAY);
  expect(mockKept.map((r) => r.recordType).sort()).toEqual(["Distance", "ExerciseSession"]);
});

test("without the permission to read, a corrected workout stays and a deleted one goes", async () => {
  const phone = app();
  await phone.health.turnOn();
  const first = await train(phone, "09:00", "10:00");
  const second = await train(phone, "17:00", "18:00");
  mockGranted = ALL.filter((p) => p.accessType !== "read");
  goTo("19:00");
  await phone.health.writeDay(DAY);
  expect(sessions()).toEqual([first, second].sort());
  goTo("19:01");
  await phone.workout.remove(first);
  await settle();
  expect(sessions()).toEqual([second]);
});

test("records whose ids the phone lost are replaced, as after a new install", async () => {
  await store.write([{ kind: "workout", id: "s", value: swim("s") }]);
  const { health } = app();
  await health.turnOn();
  await health.writeDay(DAY);
  await store.write([{ kind: "setting", id: `health:${DAY}`, value: null }]);
  goTo("21:00");
  await health.writeDay(DAY);
  expect(mockKept.map((r) => r.recordType).sort()).toEqual(["Distance", "ExerciseSession"]);
});

test("a call that never comes back doesn't hold up the next write", async () => {
  await store.write([{ kind: "workout", id: "s", value: swim("s") }]);
  const { health } = app();
  await health.turnOn();
  jest.useFakeTimers({ now: new Date(at("21:00")), doNotFake: ["nextTick", "setImmediate"] });
  mockInsert.mockImplementationOnce(() => new Promise(() => {}));
  const first = health.writeDay(DAY).catch(() => "gave up");
  const second = health.writeDay(DAY);
  await settle();
  await jest.advanceTimersByTimeAsync(60_000);
  await settle();
  expect(await first).toBe("gave up");
  await second;
  expect(sessions()).toEqual(["s"]);
}, 5000);

test("a write that a copy overtook changes nothing in the file that was brought back", async () => {
  const { written } = app();
  await store.write([{ kind: "workout", id: "s", value: swim("s") }]);
  const copy = readBackup(await writeBackup(store, null)) as Backup;
  const late = written.write([
    { kind: "workout", id: "s", value: { ...swim("s"), name: "Late" }, ifChange: 1 },
  ]);
  await replaceAll(db, copy);
  expect(await late).toBe(false);
  expect(await store.get<WorkoutRecord>("workout", "s")).toMatchObject({ name: "Swim" });
});

/** A cardio workout of twenty minutes, finished in the app. */
async function cardio(t: ReturnType<typeof app>, id: string) {
  const services = liveAppCardio(t.written, {
    body: liveBody(t.written, mockExercises()),
    workout: t.workout,
  });
  goTo("12:00");
  await services.start({ id }, DAY);
  goTo("12:20");
  const { uid } = (await services.running())!.running;
  await services.finish(uid, { feel: null, hurt: null });
  await settle();
  return { services, uid };
}

test("a cardio workout is one session of its machine, replaced and deleted with it", async () => {
  mockSwitch.CARDIO = true;
  const t = app();
  await t.health.turnOn();
  const { services, uid } = await cardio(t, "tread-walk-20m");

  expect(mockKept).toHaveLength(1);
  expect(mockKept[0]).toMatchObject({
    recordType: "ExerciseSession",
    exerciseType: ExerciseType.WALKING,
    startTime: at("12:00"),
    endTime: at("12:20"),
    title: (await services.get(uid))!.name,
  });
  expect(mockKept[0]!.metadata.clientRecordId).toMatch(`sparky-exercise-${uid}-session-`);

  await services.setMinutes(uid, 10);
  await settle();
  expect(mockKept).toHaveLength(1);
  await services.remove(uid);
  await settle();
  expect(mockKept).toEqual([]);
});

test("cardio from another phone, or with cardio off, is not written", async () => {
  const t = app();
  await t.health.turnOn();
  await cardio(t, "tread-walk-20m");
  expect(mockKept).toEqual([]);

  mockSwitch.CARDIO = true;
  const [record] = await store.list<{ uid: string }>("cardio");
  await t.written.write(
    [{ kind: "cardio", id: "other", value: { ...record, uid: "other" }, ifChange: 0 }],
    [
      {
        account: "user",
        kind: "cardio",
        id: "other",
        link: {
          ...{ serverId: "other", state: "linked", sentChange: 1, revision: null },
          original: { pulled: true },
        },
      },
    ],
  );
  // A pulled one starts no write of its own, so the day is written here
  await t.health.writeDay(DAY);
  expect(mockKept.map((r) => r.metadata.clientRecordId)).toEqual([
    expect.stringContaining(record!.uid),
  ]);
});

/** A pool training that ran from 10:00 to 10:40, with the time that was said at Finish. */
async function poolTraining(phone: ReturnType<typeof app>, minutes: number) {
  const body = liveBody(phone.written, mockExercises());
  const swims = liveSwims(phone.written, body, phone.workout);
  goTo("10:00");
  await swims.startEmpty(DAY);
  await swims.addPart({ ...PARTS.steady.usual, repeats: 4, meters: 50 });
  await swims.tick(0, 4, DAY);
  goTo("10:40");
  const answers = { feel: "ok" as const, hurt: "no" as const, repeat: [], minutes };
  const { sessionId } = await swims.finish(answers, DAY);
  await settle();
  return sessionId;
}

type Session = Kept & { segments: { startTime: string; endTime: string }[] };

test.each([
  ["a start that moved back", 60, "09:40", "10:40"],
  ["a shorter time", 20, "10:00", "10:20"],
])("a pool training with %s is one record, also when changed", async (_, minutes, from, to) => {
  const phone = app();
  await phone.health.turnOn();
  const id = await poolTraining(phone, minutes);
  const check = (parts: number) => {
    expect(sessions()).toEqual([id]);
    expect(mockKept.map((r) => [r.recordType, r.startTime, r.endTime])).toEqual([
      ["ExerciseSession", at(from), at(to)],
      ["Distance", at(from), at(to)],
    ]);
    const { segments } = mockKept[0] as Session;
    expect(segments).toHaveLength(parts);
    expect(segments[0]!.startTime >= at(from)).toBe(true);
    expect(segments.at(-1)!.endTime <= at(to)).toBe(true);
  };
  check(4);

  goTo("12:00");
  const saved = (await store.get<WorkoutRecord>("workout", id))!;
  const [part] = savedParts(saved.exercises);
  await phone.history.changeSwim(id, [withSets(part!, 3)]);
  await settle();
  check(3);
});
