/**
 * Phones that train and sync with a `fakeServer`. A test that uses `train` sets fake timers, and
 * mocks `expo-crypto`, the log and the animations.
 */
import { byId } from "../../src/catalog/types";
import { routineExercise } from "../../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../../src/core/routineTypes";
import type { LiveSet } from "../../src/core/running";
import type { FinishAnswers, WorkoutRecord } from "../../src/core/workoutTypes";
import { liveBody } from "../../src/services/liveBody";
import { liveWorkout } from "../../src/services/liveWorkout";
import { mockExercises } from "../../src/services/mockExercises";
import { openStore } from "../../src/services/store/openStore";
import type { LocalStore } from "../../src/services/store/storeTypes";
import { NoAnswerError } from "../../src/sync/http";
import { syncOnce } from "../../src/sync/syncOnce";
import type { SyncServer } from "../../src/sync/syncTypes";
import { createRawTestDb } from "./testDb";

const ACCOUNT = "user";

export const BENCH = "barbell-bench-press";
export const PRESS = "barbell-overhead-press";
export const PLANK = "plank";

/** A day of January 2026, which starts on a Thursday. */
export const day = (n: number): string => `2026-01-${String(n).padStart(2, "0")}`;
const goTo = (n: number, time = "10:00") =>
  jest.setSystemTime(new Date(`${day(n)}T${time}:00.000Z`));

const opened: ReturnType<typeof createRawTestDb>[] = [];
export const closeAll = () => opened.splice(0).forEach((db) => db.close());
export async function newPhone(): Promise<LocalStore> {
  const db = createRawTestDb();
  opened.push(db);
  return openStore(db);
}

export function lift(key: string): RoutineExercise {
  const found = byId(key);
  if (!found) throw new Error(`No exercise ${key}`);
  return routineExercise(found);
}
export const routine = (id: string, name: string, ...keys: string[]): Routine => ({
  ...{ id, name, folder: null, sport: "lift" },
  exercises: keys.map(lift),
});
export const UPPER = routine("r1", "Upper", BENCH, PRESS);
export const CORE = routine("r2", "Core", PLANK);

/** Two routines, and a plan that has one on Monday and one on Thursday. */
export const setUp = (store: LocalStore) =>
  store.write([
    { kind: "routine", id: UPPER.id, value: UPPER },
    { kind: "routine", id: CORE.id, value: CORE },
    {
      kind: "plan",
      id: "current",
      value: {
        ...{ start: day(1), order: [UPPER.id, CORE.id], daysPerWeek: 2 },
        ...{ mode: "fixed", weekday: { [UPPER.id]: 1, [CORE.id]: 4 } },
      },
    },
  ]);

const workoutsOn = (store: LocalStore) =>
  liveWorkout(store, liveBody(store, mockExercises()), {
    set: async () => {},
    exact: async () => true,
    openExactSettings: async () => {},
  });

/** A whole workout on day `n`. Every set is done as asked, or as `edit` changes it. */
export async function train(
  store: LocalStore,
  n: number,
  what: Routine,
  answers: Partial<FinishAnswers> = {},
  edit: (set: LiveSet, key: string) => Partial<LiveSet> = () => ({}),
): Promise<string> {
  goTo(n);
  const workouts = workoutsOn(store);
  const started = await workouts.start(what, day(n), []);
  if (started.state !== "started") throw new Error(`Not started: ${started.state}`);
  const completedAt = new Date().toISOString();
  await workouts.change((r) => ({
    ...r,
    session: {
      ...r.session,
      exercises: r.session.exercises.map((e) => ({
        ...e,
        sets: e.sets.map((set) => ({ ...set, ...edit(set, e.key), completedAt })),
      })),
    },
  }));
  goTo(n, "11:00");
  const finished = await workouts.finish(
    { feel: "ok", hurt: "no", repeat: [], ...answers },
    day(n),
  );
  return finished.sessionId;
}

/** What every exercise of the routine asks for on day `n`. */
export async function targetsOn(store: LocalStore, n: number, what: Routine) {
  goTo(n);
  return (await workoutsOn(store).prepare(what, day(n), [])).targets;
}

export const workoutIds = async (store: LocalStore) =>
  (await store.list<WorkoutRecord>("workout")).map(({ id }) => id).sort();

/** Until the history is complete, as `liveSync` does. */
export async function sync(store: LocalStore, server: SyncServer, n: number) {
  for (let pass = 1; (await syncOnce(store, server, ACCOUNT, day(n))).more; pass += 1) {
    if (pass === 10) throw new Error("The history never gets complete");
  }
}

/**
 * The server is lost at call number `nth` of `method`, after it did the work or before. No later
 * call gets through.
 */
export function goingDown(
  server: SyncServer,
  method: keyof SyncServer,
  nth: number,
  isDone: boolean,
): SyncServer {
  let calls = 0;
  let isDown = false;
  const wrapped = Object.entries(server).map(([name, call]) => [
    name,
    async (...args: unknown[]) => {
      const isThis = !isDown && name === method && ++calls === nth;
      if (isDown || (isThis && !isDone)) {
        isDown = true;
        throw new NoAnswerError("Down");
      }
      const answer = await (call as (...a: unknown[]) => Promise<unknown>)(...args);
      if (!isThis) return answer;
      isDown = true;
      throw new NoAnswerError("Down");
    },
  ]);
  return Object.fromEntries(wrapped) as SyncServer;
}
