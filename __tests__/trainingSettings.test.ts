import { byId } from "../src/catalog/types";
import type { InjuryArea } from "../src/core/body";
import { asLastTime } from "../src/core/targets";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import { changeSet } from "../src/core/running";
import type { LiveSet } from "../src/core/running";
import type { TargetSet } from "../src/core/targetTypes";
import type { FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Running, WorkoutServices } from "../src/services/workoutTypes";
import { liveSettings } from "../src/services/liveSettings";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";
const START = Date.parse("2026-01-05T10:00:00.000Z");

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});
const sets = (kg: number, ...reps: number[]): TargetSet[] =>
  reps.map((n) => ({ kg, reps: n, seconds: null }));

const dateOf = (day: number): string =>
  new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const goTo = (day: number, time = "10:00") =>
  jest.setSystemTime(new Date(`${dateOf(day)}T${time}:00.000Z`));
const moment = (day: number, time = "10:00") => ({
  day: dateOf(day),
  at: `${dateOf(day)}T${time}:00.000Z`,
});

const OK: FinishAnswers = { feel: "ok", hurt: "no", repeat: [] };
const hurtIn = (area: InjuryArea, key = BENCH): Partial<FinishAnswers> => ({
  hurt: [{ key, area }],
});

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
const alarm = {
  set: jest.fn(async () => {}),
  exact: async () => true,
  openExactSettings: async () => {},
};

beforeEach(async () => {
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate"] });
  db = createRawTestDb();
  store = await openStore(db);
  alarm.set.mockClear();
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});

const body = (s = store) => liveBody(s, mockExercises());
const service = (s = store) => liveWorkout(s, body(s), alarm);

const save = (routine: Routine) =>
  store.write([{ kind: "routine", id: routine.id, value: routine }]);

/** A workout of day 0 in which all was done as asked for. */
async function history(routine: Routine, done: Record<string, TargetSet[]>) {
  await save(routine);
  const value: WorkoutRecord = {
    ...{ id: "before", date: dateOf(0), name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: moment(0).at, finishedAt: moment(0, "11:00").at, feel: "ok", pain: false },
    exercises: Object.entries(done).map(([key, asked]) => ({
      ...{ entryId: key, key, name: key, supersetGroup: null, pain: null, state: null },
      ...{ program: false, planned: asked.length, asked, full: asked },
      sets: asked.map((set) => ({
        ...{ ...set, warmup: false, meters: null, setType: null, restSeconds: null },
        ...{ rir: null, rpe: null, startedAt: null, completedAt: moment(0).at },
      })),
    })),
  };
  await store.write([{ kind: "workout", id: value.id, value }]);
}

/** Ticks all sets, or the ones that `which` picks, after `edit`. */
function tick(
  workouts: WorkoutServices,
  edit: (set: LiveSet, index: number, key: string) => Partial<LiveSet> = () => ({}),
  which: (key: string) => boolean = () => true,
) {
  const completedAt = new Date().toISOString();
  return workouts.change((r: Running) => {
    const exercises = r.session.exercises.map((live) => ({
      ...live,
      sets: which(live.key)
        ? live.sets.map((set, index) => ({
            ...set,
            ...edit(set, index, live.key),
            completedAt,
          }))
        : live.sets,
    }));
    return { ...r, session: { ...r.session, exercises } };
  });
}

type Step = Partial<FinishAnswers> & {
  routine?: Routine;
  edit?: Parameters<typeof tick>[1];
  which?: Parameters<typeof tick>[2];
  during?: (workouts: WorkoutServices) => Promise<unknown>;
};

async function startOn(day: number, routine: Routine, workouts = service()) {
  goTo(day);
  expect(await workouts.start(routine, dateOf(day), [])).toEqual({ state: "started" });
  return workouts;
}

async function train(day: number, routine: Routine, step: Step = {}) {
  const { routine: _, edit, which, during, ...answers } = step;
  const workouts = await startOn(day, routine);
  const started = workouts.running()!;
  await during?.(workouts);
  await tick(workouts, edit, which);
  goTo(day, "11:00");
  const result = await workouts.finish({ ...OK, ...answers }, dateOf(day));
  return { result, started, workouts };
}

const next = async (day: number, routine: Routine) => {
  goTo(day);
  return (await service().prepare(routine, dateOf(day), [])).targets;
};
const kgs = (target: { sets: TargetSet[] } | undefined) => target?.sets.map(({ kg }) => kg);
const workoutsIn = async () =>
  (await store.list<WorkoutRecord>("workout")).filter(({ id }) => id !== "before");
const settings = () => liveSettings(store);
const suggest = (on: boolean) => settings().setTraining({ suggest: on });
const routine = routineOf(lift(BENCH));
const target = async (day: number) => (await next(day, routine))[BENCH]!;

describe("Suggest the next weight", () => {
  it("is on at first, and off fills in the sets of the last time without a reason", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const on = await target(3);
    expect(kgs(on)).toEqual([62.5, 62.5, 62.5]);
    expect(on.why).not.toBe("");
    await suggest(false);
    const off = await target(3);
    expect(off.sets).toEqual(sets(60, 12, 12, 12));
    expect(off.why).toBe("");
    await suggest(true);
    expect(await target(3)).toEqual(on);
  });

  it("still makes an exercise lighter after a pain when it is off", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    await train(3, routine, hurtIn("shoulder"));
    const on = await target(6);
    await suggest(false);
    const off = await target(6);
    expect(Math.max(...kgs(off)!)).toBeLessThan(60);
    expect(off.sets).toEqual(on.sets);
    expect(off.why).toBe(on.why);
  });

  it("keeps a chosen repeat", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    await train(3, routine, { repeat: [BENCH] });
    await suggest(false);
    expect(kgs(await target(6))).toEqual([62.5, 62.5, 62.5]);
  });

  it("keeps the program of a program lift", async () => {
    const program = routineOf(lift(BENCH, { program: { kind: "t1" } }));
    await save(program);
    await store.write([]);
    await history(program, { [BENCH]: sets(60, 3, 3, 3, 3, 3) });
    const on = await next(3, program);
    await suggest(false);
    expect(await next(3, program)).toEqual(on);
  });

  it("is never heavier than on after a pain or with an injury, nor than the last sets", async () => {
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 60; round++) {
      db.close();
      db = createRawTestDb();
      store = await openStore(db);
      const kg = 20 + 2.5 * pick(30);
      const last = sets(kg, 1 + pick(14), 1 + pick(14), 1 + pick(14));
      await history(routine, { [BENCH]: last });
      const hurts = pick(2) === 0;
      const lastKg = kg + 2.5 * (pick(5) - 2);
      await train(3, routine, {
        ...(hurts && hurtIn("shoulder")),
        edit: () => ({ kg: lastKg, reps: 1 + pick(14) }),
      });
      const day = 4 + pick(60);
      const done = (await workoutsIn())[0]!.exercises[0]!.sets;
      // Every third round has an injury from then on
      if (round % 3 === 0) {
        const from = moment(3, "12:00");
        await body().addInjury({ area: "shoulder", side: "left", from, cleared: null });
      }
      await suggest(true);
      const on = await target(day);
      await suggest(false);
      const off = await target(day);
      off.sets.forEach((set, i) => {
        const before = done[i] ?? done.at(-1)!;
        expect(set.kg).toBeLessThanOrEqual(on.sets[i]!.kg);
        expect(set.kg).toBeLessThanOrEqual(before.kg);
        if (set.kg === before.kg) expect(set.reps!).toBeLessThanOrEqual(before.reps!);
      });
    }
  }, 60_000);

  it("keeps the full target of a lighter day, so that on again takes it for one", () => {
    const [lighter, full] = [sets(50, 8), sets(60, 12)];
    const target = { sets: lighter, full, why: "", from: "day" as const, pains: 0 };
    expect(asLastTime(BENCH, target, sets(55, 4)).full).toEqual(full);
  });

  it("leaves a set that was typed with the number of its target", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const workouts = await startOn(3, routine);
    await workouts.change((r) => ({
      ...r,
      session: changeSet(r.session, r.session.exercises[0]!.sets[0]!.id, { kg: 62.5, typed: true }),
    }));
    await suggest(false);
    await workouts.suggestChanged(dateOf(3));
    const now = workouts.running()!.session.exercises[0]!.sets;
    expect(now.map((set) => set.kg)).toEqual([62.5, 62.5, 62.5]);
  });

  it("never gives more during a workout when an injury came after the start", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const hurtAt = (at: string) =>
      body().addInjury({ area: "shoulder", side: "left", from: moment(1, at), cleared: null });
    const added = await hurtAt("12:00");
    const workouts = await startOn(3, routine);
    const kgNow = () => workouts.running()!.session.exercises[0]!.sets.map((set) => set.kg);
    const before = kgNow();
    expect(Math.max(...before)).toBeLessThan(60);
    await added.undo();
    for (const on of [false, true]) {
      await suggest(on);
      await workouts.suggestChanged(dateOf(3));
      kgNow().forEach((kg, i) => expect(kg).toBeLessThanOrEqual(before[i]!));
    }
  });

  it("keeps in a lighter workout that a set was left out", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const workouts = await startOn(3, routine);
    await workouts.change((r) => {
      const [bench] = r.session.exercises;
      const target = r.day.targets[BENCH]!;
      return {
        ...r,
        session: { ...r.session, exercises: [{ ...bench!, sets: bench!.sets.slice(0, 2) }] },
        day: {
          ...r.day,
          targets: { [BENCH]: { ...target, sets: target.sets.slice(0, 2), left: 1 } },
        },
      };
    });
    await suggest(false);
    await workouts.suggestChanged(dateOf(3));
    const target = workouts.running()!.day.targets[BENCH]!;
    expect([target.sets.length, target.left]).toEqual([2, 1]);
  });

  it("changes only the exercises that aren't started during a workout", async () => {
    const two = routineOf(lift(BENCH), lift(PRESS));
    await history(two, { [BENCH]: sets(60, 12, 12, 12), [PRESS]: sets(40, 12, 12, 12) });
    const workouts = await startOn(3, two);
    const of = (key: string) =>
      workouts.running()!.session.exercises.find((e) => e.key === key)!.sets;
    const before = of(BENCH);
    await workouts.change((r) => ({
      ...r,
      session: changeSet(r.session, before[0]!.id, { kg: 70 }),
    }));
    await suggest(false);
    await workouts.suggestChanged(dateOf(3));
    expect(of(BENCH).map((set) => set.kg)).toEqual([70, 62.5, 62.5]);
    expect(of(PRESS).map((set) => [set.kg, set.reps])).toEqual([
      [40, 12],
      [40, 12],
      [40, 12],
    ]);
    await suggest(true);
    await workouts.suggestChanged(dateOf(3));
    expect(of(PRESS).map((set) => set.kg)).toEqual([42.5, 42.5, 42.5]);
  });
});

describe("the training settings", () => {
  it("gives the first values, and keeps what was chosen", async () => {
    expect(await settings().training()).toEqual({ suggest: true, effort: "words", dark: null });
    await settings().setTraining({ effort: "rpe" });
    await suggest(false);
    expect(await settings().training()).toEqual({ suggest: false, effort: "rpe", dark: null });
  });

  it("gives the first value of a setting that can't be read", async () => {
    const value = { suggest: "no", effort: 4, dark: true };
    await store.write([{ kind: "setting", id: "training", value }]);
    expect(await settings().training()).toEqual({ suggest: true, effort: "words", dark: true });
  });
});
