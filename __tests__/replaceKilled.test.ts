/** One running workout is replaced by another, and the app is killed on the way. */
import { byId } from "../src/catalog/types";
import { PARTS } from "../src/core/poolParts";
import { routineExercise, type Routine } from "../src/core/routineTypes";
import { liveAppCardio } from "../src/services/cardioApp";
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
const alarm = { set: jest.fn(async () => {}), exact: jest.fn(), openExactSettings: jest.fn() };
const bench = routineExercise(byId("barbell-bench-press")!);
const EMPTY: Routine = {
  ...{ id: "one-off", name: "Workout", folder: null, sport: "lift", exercises: [] },
};
const SHOULDER = { chosen: { "": "shoulder" as const } };

const open: ReturnType<typeof createRawTestDb>[] = [];
beforeEach(() => {
  jest.useFakeTimers({
    now: Date.parse(`${TODAY}T10:00:00.000Z`),
    doNotFake: ["nextTick", "setImmediate"],
  });
});
afterEach(() => {
  jest.useRealTimers();
  open.splice(0).forEach((db) => db.close());
});

async function app(store: LocalStore) {
  const body = liveBody(store, mockExercises());
  const workout = liveWorkout(store, body, alarm);
  await workout.resume();
  const cardio = liveAppCardio(store, { body, workout });
  return { body, workout, cardio, swims: liveSwims(store, body, workout) };
}
type App = Awaited<ReturnType<typeof app>>;

/** Each with a pain in the shoulder that only the running workout knows yet. */
const RUNNING = {
  lifting: async ({ workout }: App) => {
    await workout.start(EMPTY, TODAY, []);
    await workout.add(bench, TODAY, false);
    await workout.change((r) => ({
      ...r,
      atFinish: { feel: null, answer: SHOULDER, repeat: [] },
    }));
  },
  pool: async ({ workout, swims }: App) => {
    await swims.startEmpty(TODAY);
    await swims.addPart({ ...PARTS.steady.usual, repeats: 4, meters: 50 });
    await swims.tick(0, 4, TODAY);
    await workout.change((r) => ({
      ...r,
      atFinish: { feel: null, answer: SHOULDER, repeat: [] },
    }));
  },
  cardio: async ({ cardio }: App) => {
    expect(await cardio.start({ empty: "tread" }, TODAY)).toMatchObject({ state: "started" });
    await cardio.say({ feel: null, answer: SHOULDER });
  },
};
const NEXT = {
  lifting: ({ workout }: App) => workout.start(EMPTY, TODAY, []),
  pool: ({ swims }: App) => swims.startEmpty(TODAY),
  cardio: ({ cardio }: App) => cardio.start({ empty: "tread" }, TODAY),
};
type Kind = keyof typeof RUNNING;
const KINDS = Object.keys(RUNNING) as Kind[];

async function running({ workout, cardio }: App): Promise<Kind[]> {
  const own = workout.running();
  return [
    ...(own ? [own.pool ? "pool" : "lifting"] : []),
    ...((await cardio.running()) ? ["cardio"] : []),
  ] as Kind[];
}

describe.each(KINDS)("a running %s workout", (old) => {
  test.each(KINDS)("is replaced by %s", async (next) => {
    // The writes of the replacement that the phone still takes
    for (let kept = 0; kept <= 2; kept++) {
      const db = createRawTestDb();
      open.push(db);
      const store = await openStore(db);
      await RUNNING[old](await app(store));

      let left = Infinity;
      const stopping: LocalStore = {
        ...store,
        write: async (changes, links) => {
          if (left-- <= 0) throw new Error("killed");
          return store.write(changes, links);
        },
      };
      const first = await app(stopping);
      left = kept;
      // As Train does it
      await (async () => {
        await ((await first.cardio.running()) ? first.cardio.discard() : first.workout.discard());
        await NEXT[next](first);
      })().catch(() => {});

      const again = await app(await openStore(db));
      expect(await running(again)).toEqual([[old], [], [next]][kept]);
      if (kept > 0) {
        const { marks } = await again.body.read(TODAY);
        expect(marks.filter((mark) => mark.to === null).length).toBeGreaterThan(0);
      }
      expect(await store.list("workout")).toEqual([]);
      expect(await store.list("cardio")).toEqual([]);
    }
  });
});
