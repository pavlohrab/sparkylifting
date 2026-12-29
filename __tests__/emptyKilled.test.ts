/** A workout that began empty, with the app killed after each of its writes. */
import { byId } from "../src/catalog/types";
import { PARTS } from "../src/core/poolParts";
import { routineExercise, type Routine } from "../src/core/routineTypes";
import { tick } from "../src/core/running";
import type { FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveSwims } from "../src/services/liveSwims";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { readBackup, replaceAll, writeBackup } from "../src/services/store/backup";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { syncOnce } from "../src/sync/syncOnce";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: async () => null }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const START = Date.parse(`${TODAY}T10:00:00.000Z`);
const bench = routineExercise(byId("barbell-bench-press")!);
const EMPTY: Routine = {
  ...{ id: "one-off", name: "Workout", folder: null, sport: "lift", exercises: [] },
};
const HURT: FinishAnswers = { feel: "ok", hurt: [{ key: null, area: "shoulder" }], repeat: [] };
const alarm = { set: jest.fn(async () => {}), exact: jest.fn(), openExactSettings: jest.fn() };

const open: ReturnType<typeof createRawTestDb>[] = [];
function newDb() {
  const db = createRawTestDb();
  open.push(db);
  return db;
}
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate"] });
});
afterEach(() => {
  jest.useRealTimers();
  open.splice(0).forEach((db) => db.close());
});

function services(store: LocalStore) {
  const body = liveBody(store, mockExercises());
  const workout = liveWorkout(store, body, alarm);
  return { body, workout, swims: liveSwims(store, body, workout) };
}
type All = ReturnType<typeof services>;

const lifting = [
  (all: All) => all.workout.start(EMPTY, TODAY, []),
  (all: All) => all.workout.add(bench, TODAY, false),
  (all: All) =>
    all.workout.change((r) => ({
      ...r,
      session: tick(r.session, r.session.exercises[0]!.sets[0]!.id, new Date().toISOString()),
    })),
  (all: All) => all.workout.finish(HURT, TODAY),
];
const swimming = [
  (all: All) => all.swims.startEmpty(TODAY),
  (all: All) => all.swims.addPart({ ...PARTS.steady.usual, repeats: 4, meters: 50 }),
  (all: All) => all.swims.tick(0, 4, TODAY),
  (all: All) => all.swims.correctPart(0, (part) => ({ ...part, meters: 100 }), TODAY),
  (all: All) => all.swims.finish({ ...HURT, minutes: 90 }, TODAY),
];

describe.each([
  ["lifting", lifting],
  ["pool", swimming],
])("%s", (_, steps) => {
  test("goes on where it was after any write, and is saved, sent and copied once", async () => {
    for (let kept = 1; kept <= steps.length; kept++) {
      jest.setSystemTime(START);
      const db = newDb();
      const store = await openStore(db);
      let writes = 0;
      const stopping: LocalStore = {
        ...store,
        write: async (changes) => {
          if (++writes > kept) throw new Error("killed");
          return store.write(changes);
        },
      };
      const first = services(stopping);
      for (const step of steps) {
        jest.advanceTimersByTime(60_000);
        await step(first).catch(() => {});
      }
      expect(writes).toBeGreaterThanOrEqual(steps.length);

      const again = services(await openStore(db));
      const isDone = kept === steps.length;
      expect(await again.workout.resume()).toBe(isDone ? "none" : "resumed");
      expect(await store.list("workout")).toHaveLength(isDone ? 1 : 0);
      for (const step of steps.slice(kept)) await step(again);

      const [record, ...others] = await store.list<WorkoutRecord>("workout");
      expect(others).toEqual([]);
      expect(record).toMatchObject({ date: TODAY, routineId: null, pain: true });
      expect(record!.exercises).toHaveLength(1);
      expect(await store.get("running", "current")).toBeNull();
      expect((await again.body.read(TODAY)).marks.length).toBeGreaterThan(0);

      const server = fakeServer();
      await syncOnce(store, server, "ann", TODAY);
      await syncOnce(store, server, "ann", TODAY);
      expect(server.data.workouts).toHaveLength(1);

      const other = newDb();
      await openStore(other);
      const copy = readBackup(await writeBackup(store, null));
      if ("problem" in copy) throw new Error(copy.problem);
      await replaceAll(other, copy);
      expect(await (await openStore(other)).list("workout")).toEqual(await store.list("workout"));
    }
  });
});

test("two quick taps on Start an empty workout make one", async () => {
  const store = await openStore(newDb());
  const { workout } = services(store);
  const results = await Promise.all([1, 2].map(() => workout.start(EMPTY, TODAY, [])));
  expect(results).toEqual([{ state: "started" }, { state: "running", name: "Workout" }]);
});

test("the rest of an exercise that was added to an empty workout has its notification", async () => {
  const all = services(await openStore(newDb()));
  for (const step of lifting.slice(0, 3)) await step(all);
  const { rest } = all.workout.running()!.session;
  expect(rest).not.toBeNull();
  expect(alarm.set).toHaveBeenLastCalledWith(rest!.endsAt);
  await all.workout.discard();
  expect(alarm.set).toHaveBeenLastCalledWith(null);
});
