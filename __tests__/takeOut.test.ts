import { byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import { addSet, changeSet, movedOrder, reorder, tick } from "../src/core/running";
import type { TargetSet } from "../src/core/targetTypes";
import type { FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { takeExerciseOut, takeSetOut } from "../src/services/takeOut";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";
const CURL = "barbell-curl";
const ROW = "band-row";
const START = Date.parse("2026-01-05T10:00:00.000Z");
const SHOULDER: Muscle[] = ["front-delts", "side-delts", "rear-delts", "rotator-cuff"];
const OK: FinishAnswers = { feel: "ok", hurt: "no", repeat: [] };

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  return { ...routineExercise(byId(id)!), sets: 3, restSeconds: 120, ...changes };
}
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});
const sets = (kg: number, ...reps: number[]): TargetSet[] =>
  reps.map((n) => ({ kg, reps: n, seconds: null }));
const dateOf = (day: number) => new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const goTo = (day: number, time = "10:00") =>
  jest.setSystemTime(new Date(`${dateOf(day)}T${time}:00.000Z`));

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
const alarm = { set: jest.fn(async () => {}), exact: jest.fn(), openExactSettings: jest.fn() };

beforeEach(async () => {
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate"] });
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});

const service = () => liveWorkout(store, liveBody(store, mockExercises()), alarm);

/** A workout of day 0 in which all was done as asked for. */
async function history(routine: Routine, done: Record<string, TargetSet[]>) {
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  const at = `${dateOf(0)}T10:00:00.000Z`;
  const value: WorkoutRecord = {
    ...{ id: "before", date: dateOf(0), name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: at, finishedAt: `${dateOf(0)}T11:00:00.000Z`, feel: "ok", pain: false },
    exercises: Object.entries(done).map(([key, asked]) => ({
      ...{ entryId: key, key, name: key, supersetGroup: null, pain: null, state: null },
      ...{ program: false, planned: asked.length, asked, full: asked },
      sets: asked.map((set) => ({
        ...{ ...set, warmup: false, meters: null, setType: null, restSeconds: null },
        ...{ rir: null, rpe: null, startedAt: null, completedAt: at },
      })),
    })),
  };
  await store.write([{ kind: "workout", id: value.id, value }]);
}

async function startOn(day: number, routine: Routine) {
  goTo(day);
  const workouts = service();
  expect(await workouts.start(routine, dateOf(day), [])).toEqual({ state: "started" });
  return workouts;
}
const liveOf = (w: WorkoutServices, key = BENCH) =>
  w.running()!.session.exercises.find((e) => e.key === key)!;
const setsOf = (w: WorkoutServices, key = BENCH) => liveOf(w, key).sets;
const tickSet = (w: WorkoutServices, id: string) =>
  w.change((r) => ({ ...r, session: tick(r.session, id, new Date().toISOString()) }));
const tickAll = async (w: WorkoutServices) => {
  for (const e of w.running()!.session.exercises)
    for (const set of e.sets) await tickSet(w, set.id);
};
const next = async (day: number, routine: Routine) => {
  goTo(day);
  return (await service().prepare(routine, dateOf(day), [])).targets;
};
const kgs = (list: { kg: number }[]) => list.map(({ kg }) => kg);
const finishOn = async (w: WorkoutServices, day: number) => {
  goTo(day, "11:00");
  await w.finish(OK, dateOf(day));
};

/** Takes the last open set, or else the last one. */
function takeLast(w: WorkoutServices, key?: string) {
  const live = key ? liveOf(w, key) : liveOf(w);
  const set = live.sets.findLast((one) => one.completedAt === null) ?? live.sets.at(-1)!;
  return takeSetOut(w, live.entryId, set.id);
}

describe("a set that was taken out", () => {
  const routine = routineOf(lift(BENCH));

  it("is the last one that isn't ticked, and Undo brings it back as it was", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    const [first, second, third] = setsOf(w);
    await w.change((r) => ({
      ...r,
      session: {
        ...r.session,
        exercises: r.session.exercises.map((e) => ({
          ...e,
          sets: e.sets.map((s) => (s.id === second!.id ? { ...s, kg: 55, typed: true } : s)),
        })),
      },
    }));
    await tickSet(w, third!.id);
    const before = setsOf(w);
    const taken = takeLast(w)!;
    expect(taken.number).toBe("2");
    expect(setsOf(w).map((s) => s.id)).toEqual([first!.id, third!.id]);
    taken.undo();
    expect(setsOf(w)).toEqual(before);
  });

  it("takes a ticked one, and never the only set", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    await tickAll(w);
    expect(takeLast(w)).not.toBeNull();
    const one = routineOf(lift(CURL, { sets: 1 }));
    await w.discard();
    await w.start(one, dateOf(3), []);
    expect(takeLast(w, CURL)).toBeNull();
  });

  it("makes nothing heavier, and the routine's sets come again", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const w = await startOn(3, routine);
    takeLast(w);
    await tickAll(w);
    const asked = kgs(setsOf(w));
    await finishOn(w, 3);
    const target = (await next(6, routine))[BENCH]!;
    expect(target.sets).toHaveLength(3);
    expect(Math.max(...kgs(target.sets))).toBeLessThanOrEqual(Math.max(...asked));
    expect(await store.get("routine", "r1")).toEqual(routine);
  });

  it("never raises the limit after a pain", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const hurt = await startOn(3, routine);
    await hurt.hurts(BENCH, "shoulder", dateOf(3));
    await tickAll(hurt);
    await finishOn(hurt, 3);
    // The pain mark is cleared, so only the limit holds the weight
    for (const mark of await store.list<{ id: string; muscle: Muscle }>("mark"))
      if (SHOULDER.includes(mark.muscle))
        await store.write([{ kind: "mark", id: mark.id, value: null }]);
    const limit = kgs((await next(6, routine))[BENCH]!.sets);
    for (const day of [6, 9, 12]) {
      const w = await startOn(day, routine);
      takeLast(w);
      await tickAll(w);
      await finishOn(w, day);
    }
    const after = (await next(15, routine))[BENCH]!;
    expect(after.sets).toHaveLength(3);
    expect(kgs(after.sets)).toEqual(limit);
  });

  it("is still gone after the app was stopped, and back after Undo", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    const all = setsOf(w);
    const taken = takeLast(w)!;
    await w.change((r) => r);
    let again = service();
    await again.resume();
    expect(setsOf(again)).toEqual(all.slice(0, 2));
    taken.undo();
    await w.change((r) => r);
    again = service();
    await again.resume();
    expect(setsOf(again)).toEqual(all);
  });

  it("comes back with the typed weight after a pain that was told before", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    await w.hurts(BENCH, "shoulder", dateOf(3));
    const last = setsOf(w)[2]!.id;
    await w.change((r) => ({
      ...r,
      session: changeSet(r.session, last, { kg: 57.5, typed: true }),
    }));
    takeLast(w)!.undo();
    expect(setsOf(w)[2]).toMatchObject({ id: last, kg: 57.5, typed: true });
  });

  it("asks for no more weight next time, though the other sets were at the top", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const top = async (w: WorkoutServices) => {
      for (const { id } of setsOf(w)) {
        await w.change((r) => ({ ...r, session: changeSet(r.session, id, { reps: 12 }) }));
        await tickSet(w, id);
      }
    };
    const whole = await startOn(3, routine);
    const asked = Math.max(...kgs(setsOf(whole)));
    await top(whole);
    await finishOn(whole, 3);
    // With all three sets the weight goes up
    expect(Math.max(...kgs((await next(6, routine))[BENCH]!.sets))).toBeGreaterThan(asked);
    const [done] = (await store.list<WorkoutRecord>("workout")).filter((r) => r.id !== "before");
    await store.write([{ kind: "workout", id: done!.id, value: null }]);

    const short = await startOn(3, routine);
    takeLast(short);
    await top(short);
    await finishOn(short, 3);
    const target = (await next(6, routine))[BENCH]!;
    expect(target.sets).toHaveLength(3);
    expect(Math.max(...kgs(target.sets))).toBeLessThanOrEqual(asked);
  });

  it("comes back lighter when something hurt after it was taken out", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    const taken = takeLast(w)!;
    await w.hurts(BENCH, "shoulder", dateOf(3));
    const lowered = kgs(setsOf(w));
    taken.undo();
    expect(setsOf(w)).toHaveLength(3);
    expect(Math.max(...kgs(setsOf(w)))).toBe(Math.max(...lowered));
  });

  it("counts a missed set also when a good one was added after it", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    const asked = Math.max(...kgs(setsOf(w)));
    await w.change((r) => ({ ...r, session: addSet(r.session, BENCH, "extra") }));
    for (const [i, { id }] of setsOf(w).entries()) {
      await w.change((r) => ({
        ...r,
        session: changeSet(r.session, id, { reps: i === 1 ? 6 : 12 }),
      }));
      await tickSet(w, id);
    }
    takeSetOut(w, liveOf(w).entryId, setsOf(w)[1]!.id);
    await finishOn(w, 3);
    const target = (await next(6, routine))[BENCH]!;
    expect(Math.max(...kgs(target.sets))).toBeLessThanOrEqual(asked);
    expect(target.why).not.toMatch(/ of /);
  });

  it("does not put its Undo into another workout", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    await tickSet(w, setsOf(w)[0]!.id);
    const taken = takeSetOut(w, liveOf(w).entryId, setsOf(w)[0]!.id)!;
    await w.discard();
    await w.start(routine, dateOf(3), []);
    const other = structuredClone(w.running());
    taken.undo();
    expect(w.running()).toEqual(other);
  });
});

describe("an exercise that was taken out", () => {
  const routine = routineOf(lift(BENCH), lift(PRESS), lift(CURL));

  async function paired() {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    await w.change((r) => ({
      ...r,
      session: {
        ...r.session,
        exercises: r.session.exercises.map((e) =>
          e.key === CURL ? e : { ...e, supersetGroup: 1 },
        ),
      },
    }));
    return w;
  }

  it("leaves its partner alone, ends its rest, and Undo brings place and ticks back", async () => {
    const w = await paired();
    const [first] = setsOf(w, PRESS);
    await tickSet(w, first!.id);
    expect(w.running()!.session.rest?.setId).toBe(first!.id);
    const before = w.running()!.session.exercises;
    const taken = takeExerciseOut(w, liveOf(w, PRESS).entryId)!;
    expect(w.running()!.session.exercises.map((e) => [e.key, e.supersetGroup])).toEqual([
      [BENCH, null],
      [CURL, null],
    ]);
    expect(w.running()!.session.rest).toBeNull();
    taken.undo();
    expect(w.running()!.session.exercises).toEqual(before);
  });

  it("keeps a pain in the workout and on the body, also with ticked sets", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    await tickSet(w, setsOf(w)[0]!.id);
    await w.hurts(BENCH, "shoulder", dateOf(3));
    takeExerciseOut(w, liveOf(w).entryId);
    await finishOn(w, 3);
    const saved = (await store.list<WorkoutRecord>("workout")).find((r) => r.id !== "before")!;
    expect(saved.exercises.find((e) => e.key === BENCH)!.pain).not.toBeNull();
    expect((await store.list("mark")).length).toBeGreaterThan(0);
    const target = (await next(6, routine))[BENCH]!;
    expect(Math.max(...kgs(target.sets))).toBeLessThan(60);
  });

  it("can be the last one, and the workout is empty", async () => {
    const only = routineOf(lift(BENCH));
    await history(only, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, only);
    const taken = takeExerciseOut(w, liveOf(w).entryId)!;
    expect(w.running()!.session.exercises).toEqual([]);
    const again = service();
    await w.change((r) => r);
    await again.resume();
    expect(again.running()!.session.exercises).toEqual([]);
    taken.undo();
    expect(setsOf(w)).toHaveLength(3);
  });

  it("gives its ticked sets back when it was added again before Undo", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    const [first] = setsOf(w);
    await tickSet(w, first!.id);
    const taken = takeExerciseOut(w, liveOf(w).entryId)!;
    await w.add(lift(BENCH), dateOf(3), false);
    const added = setsOf(w).length;
    taken.undo();
    taken.undo();
    expect(setsOf(w)).toHaveLength(added + 1);
    expect(setsOf(w)[0]).toMatchObject({ id: first!.id, completedAt: expect.anything() });
  });

  it("keeps sets, warm-ups, rest and order in a superset, also after the app was stopped", async () => {
    const w = await paired();
    const [first, second] = setsOf(w, PRESS);
    await w.change((r) => ({
      ...r,
      session: {
        ...r.session,
        exercises: r.session.exercises.map((e) => ({
          ...e,
          sets: e.sets.map((set) => (set.id === first!.id ? { ...set, warmup: true } : set)),
        })),
      },
    }));
    await tickSet(w, second!.id);
    const before = structuredClone(w.running()!.session);
    expect(before.rest?.setId).toBe(second!.id);
    const warmup = takeSetOut(w, liveOf(w, PRESS).entryId, first!.id)!;
    expect(warmup.number).toBe("W");
    expect(setsOf(w, PRESS)).toHaveLength(2);
    warmup.undo();
    expect(w.running()!.session).toEqual(before);
    const ticked = takeSetOut(w, liveOf(w, PRESS).entryId, second!.id)!;
    ticked.undo();
    expect(w.running()!.session.exercises).toEqual(before.exercises);
    await w.change((r) => ({
      ...r,
      session: reorder(r.session, movedOrder(r.session, liveOf(w, CURL).entryId, -1)),
    }));
    const again = service();
    await again.resume();
    const [curl, ...pair] = again.running()!.session.exercises;
    expect(curl!.key).toBe(CURL);
    expect(pair).toEqual(before.exercises.slice(0, 2));
  });

  it("comes back next to its partner, and never between two others, after a move", async () => {
    const move = (w: WorkoutServices, key: string, by: -1 | 1) =>
      w.change((r) => ({
        ...r,
        session: reorder(r.session, movedOrder(r.session, liveOf(w, key).entryId, by)),
      }));
    const order = (w: WorkoutServices) => w.running()!.session.exercises.map((e) => e.key);
    const w = await paired();
    const partner = takeExerciseOut(w, liveOf(w, PRESS).entryId)!;
    await move(w, BENCH, 1);
    partner.undo();
    expect(order(w)).toEqual([CURL, BENCH, PRESS]);
    await w.add(lift(ROW), dateOf(3), false);
    await move(w, ROW, -1);
    expect(order(w)).toEqual([CURL, ROW, BENCH, PRESS]);
    const row = takeExerciseOut(w, liveOf(w, ROW).entryId)!;
    await move(w, BENCH, -1);
    row.undo();
    expect(order(w)).toEqual([BENCH, PRESS, ROW, CURL]);
  });

  it("does not put its Undo into another workout", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, routine);
    const taken = takeExerciseOut(w, liveOf(w).entryId)!;
    await w.discard();
    await w.start(routineOf(lift(CURL)), dateOf(3), []);
    taken.undo();
    expect(w.running()!.session.exercises.map((e) => e.key)).toEqual([CURL]);
  });
});

describe("fewer sets by the person's choice never count as all of them", () => {
  const twice = routineOf(lift(BENCH), lift(PRESS), lift(BENCH));
  const one = routineOf(lift(BENCH));

  it("keeps the limit after a pain when one of the two of an exercise is taken out", async () => {
    await history(twice, { [BENCH]: sets(60, 10, 10, 10) });
    const hurt = await startOn(3, twice);
    await hurt.hurts(BENCH, "shoulder", dateOf(3));
    await tickAll(hurt);
    await finishOn(hurt, 3);
    for (const mark of await store.list<{ id: string; muscle: Muscle }>("mark"))
      await store.write([{ kind: "mark", id: mark.id, value: null }]);
    const limit = Math.max(...kgs((await next(6, twice))[BENCH]!.sets));
    for (const day of [6, 9, 12, 15]) {
      const w = await startOn(day, twice);
      takeExerciseOut(w, w.running()!.session.exercises[2]!.entryId);
      await tickAll(w);
      await finishOn(w, day);
    }
    expect(Math.max(...kgs((await next(18, twice))[BENCH]!.sets))).toBeLessThanOrEqual(limit);
  });

  it("does not forget a taken set when the exercise is swapped", async () => {
    await history(one, { [BENCH]: sets(60, 10, 10, 10) });
    const w = await startOn(3, one);
    takeLast(w);
    await w.swap(liveOf(w).entryId, lift(PRESS), dateOf(3), true);
    expect(setsOf(w, PRESS)).toHaveLength(2);
    await tickAll(w);
    await finishOn(w, 3);
    const saved = (await store.list<WorkoutRecord>("workout")).find((r) => r.id !== "before")!;
    expect(saved.exercises.find((e) => e.key === PRESS)!.planned).toBe(3);
  });
});
