import { byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import type { InjuryArea } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import type { LiveSet } from "../src/core/running";
import { shorten } from "../src/core/shorten";
import type { TargetSet } from "../src/core/targetTypes";
import type { FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Running, WorkoutServices } from "../src/services/workoutTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";
const SHOULDER: Muscle[] = ["front-delts", "side-delts", "rear-delts", "rotator-cuff"];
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
/** The copies of rows that couldn't be read, without the snapshot of the finish. */
const copies = async () =>
  (await store.rows()).filter((r) => r.kind === "snapshot" && r.id.startsWith("unreadable-"));
const workoutsIn = async () =>
  (await store.list<WorkoutRecord>("workout")).filter(({ id }) => id !== "before");

describe("a repeat and a newer workout from elsewhere", () => {
  const routine = routineOf(lift(BENCH));

  it("stays over when a later finish on this phone is taken back", async () => {
    await history(routine, { [BENCH]: sets(60, 10, 10, 10) });
    await train(3, routine, { repeat: [BENCH] });
    const [own] = await workoutsIn();
    const [done] = own!.exercises;
    const lighter = done!.sets.map((set) => ({ ...set, kg: 40 }));
    const exercises = [{ ...done!, asked: null, full: null, sets: lighter }];
    const [startedAt, finishedAt] = [moment(5).at, moment(5, "11:00").at];
    const theirs = { ...own!, id: "web", date: dateOf(5), startedAt, finishedAt, exercises };
    await store.write([{ kind: "workout", id: theirs.id, value: theirs }]);
    expect(kgs((await next(7, routine))[BENCH])).toEqual([40, 40, 40]);

    const { result, workouts } = await train(7, routine);
    await workouts.remove(result.sessionId);
    expect(await store.get("hold", BENCH)).toMatchObject({ reason: "repeat" });
    expect(kgs((await next(9, routine))[BENCH])).toEqual([40, 40, 40]);
  });
});

describe("finish", () => {
  const routine = routineOf(lift(BENCH));

  it("is in `saved` afterwards, and not before", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const workouts = await startOn(3, routine);
    expect(workouts.saved()).toBeNull();
    await tick(workouts);
    const { id } = workouts.running()!.session;
    const listener = jest.fn(() => [workouts.running(), workouts.saved()?.sessionId]);
    workouts.onChange(listener);
    const result = await workouts.finish(OK, dateOf(3));
    expect(result.sessionId).toBe(id);
    expect(workouts.saved()).toEqual(result);
    expect(workouts.running()).toBeNull();
    expect(listener.mock.results.map(({ value }) => value)).toEqual([[null, id]]);
    expect(alarm.set).toHaveBeenLastCalledWith(null);
    expect((await workoutsIn()).map((w) => w.id)).toEqual([id]);
    expect(await store.get("running", "current")).toBeNull();
  });

  it("puts what was said on the screen into no record and no other row", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const workouts = await startOn(3, routine);
    await workouts.change((r) => ({
      ...r,
      atFinish: { feel: "ok", repeat: [], answer: { no: true, chosen: {} } },
    }));
    await tick(workouts);
    await workouts.finish(OK, dateOf(3));
    expect(JSON.stringify(await store.rows())).not.toContain("atFinish");
  });

  it("throws without a running workout", async () => {
    await expect(service().finish(OK, dateOf(0))).rejects.toThrow("No workout is running");
  });

  it("finishes the workout from before the app was stopped", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    await tick(await startOn(3, routine));
    await service().finish(OK, dateOf(3));
    expect(await workoutsIn()).toHaveLength(1);
  });

  it("has bench press at 40 kg after a healed shoulder, and overhead press still lighter", async () => {
    const both = routineOf(lift(BENCH), lift(PRESS));
    await history(both, { [BENCH]: sets(40, 10, 10, 10), [PRESS]: sets(30, 10, 10, 10) });
    goTo(1);
    await body().addInjury({
      ...{ area: "shoulder", side: "left", cleared: null },
      from: moment(1),
    });
    goTo(2);
    await body().healed("shoulder", "left", moment(2));
    const { result, started } = await train(3, both, { which: (key) => key === BENCH });
    expect(started.session.exercises[0]!.sets.map(({ kg }) => kg)).toEqual([35, 35, 35]);
    expect(kgs(result.targets[BENCH])).toEqual([40, 40, 40]);
    const press = kgs(result.targets[PRESS])!;
    expect(press.every((kg) => kg < 30)).toBe(true);
    expect(kgs((await next(6, both))[PRESS])).toEqual(press);
  });

  it("saves only what was done with less time, and keeps the other targets", async () => {
    const long = routineOf(lift(BENCH), lift(PRESS), lift("barbell-curl"));
    await history(long, { "barbell-curl": sets(20, 10, 10, 10) });
    const before = (await next(3, long))["barbell-curl"];
    if (long.sport !== "lift") throw new Error("a lift");
    const short = { ...long, exercises: shorten(long.exercises, 10, await body().read(dateOf(3))) };
    expect(short.exercises.map(({ catalogId }) => catalogId)).toEqual([BENCH, PRESS]);
    const { result } = await train(3, short);
    const [saved] = await workoutsIn();
    expect(saved!.exercises.map(({ key }) => key)).toEqual([BENCH, PRESS]);
    expect(kgs(result.targets["barbell-curl"])).toEqual(kgs(before));
    expect(result.targets["barbell-curl"]!.sets).toHaveLength(3);
  });

  it("has a target for an exercise that was added", async () => {
    await save(routine);
    const { result } = await train(3, routine, {
      during: (workouts) => workouts.add(lift(PRESS), dateOf(3), false),
    });
    expect(result.targets[PRESS]!.sets).toHaveLength(3);
  });
});

describe("the target that comes", () => {
  const routine = routineOf(lift(BENCH));

  it("is 55 kg because of the left shoulder, as at the next start", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const { result, started } = await train(3, routine, {
      during: () =>
        body().addInjury({
          ...{ area: "shoulder", side: "left", cleared: null },
          from: moment(3),
        }),
    });
    expect(started.session.exercises[0]!.sets.map(({ kg }) => kg)).toEqual([62.5, 62.5, 62.5]);
    expect(kgs(result.targets[BENCH])).toEqual([55, 55, 55]);
    expect(result.targets[BENCH]!.why).toBe("Next time 55 kg, because of your left shoulder.");
    expect(kgs((await next(4, routine))[BENCH])).toEqual([55, 55, 55]);
  });

  it("is 55 kg after It hurts, and then 55, 55, 57.5, 60 and 62.5 kg", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const { result } = await train(3, routine, hurtIn("shoulder"));
    expect(kgs(result.targets[BENCH])).toEqual([55, 55, 55]);
    expect(result.targets[BENCH]!.why).toBe(
      "It hurt, so next time it is lighter: 55 kg. If it hurts again, swap it.",
    );
    goTo(4);
    await body().unmark(SHOULDER, moment(4));
    let told = kgs(result.targets[BENCH]);
    const whys = [];
    const started = [];
    for (let i = 0; i < 5; i++) {
      const one = await train(6 + 3 * i, routine);
      const now = one.started.session.exercises[0]!.sets.map(({ kg }) => kg);
      expect(now).toEqual(told);
      started.push(now[0]);
      told = kgs(one.result.targets[BENCH]);
      whys.push(one.result.targets[BENCH]!.why);
    }
    expect(started).toEqual([55, 55, 57.5, 60, 62.5]);
    expect(whys.slice(1, 3)).toEqual([
      "Still lighter than before it hurt.",
      "Still lighter than before it hurt.",
    ]);
  });

  it("says to see a physiotherapist from the third pain in a row", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    let why = "";
    for (const day of [3, 6, 9]) {
      const { result } = await train(day, routine, {
        ...hurtIn("shoulder"),
        during: async () => {
          await body().unmark(SHOULDER, moment(day));
        },
      });
      why = result.targets[BENCH]!.why;
    }
    expect(why).toBe("It hurt three times. See a physiotherapist.");
  });

  it("is light again after a lighter day that was too hard", async () => {
    await history(routine, { [BENCH]: sets(40, 10, 10, 10) });
    await body().addInjury({ area: "shoulder", side: "left", cleared: null, from: moment(1) });
    await body().healed("shoulder", "left", moment(2));
    const { result } = await train(3, routine, { feel: "hard" });
    expect(kgs(result.targets[BENCH])).toEqual([35, 35, 35]);
    expect(result.targets[BENCH]!.why).toBe(
      "Next time it is light again, because it felt too hard.",
    );
  });

  it("asks for no more reps after a pain than the sets that were repeated", async () => {
    await history(routine, { [BENCH]: sets(40, 8, 8, 8) });
    await train(3, routine, { edit: () => ({ reps: 8 }), repeat: [BENCH] });
    const { result } = await train(6, routine, hurtIn("shoulder"));
    expect(result.targets[BENCH]!.sets.map(({ kg, reps }) => [kg, reps])).toEqual([
      ...[
        [35, 8],
        [35, 8],
        [35, 8],
      ],
    ]);
  });

  it("has more help after a pain on an assisted machine", async () => {
    const key = "assisted-pull-up";
    const assisted = routineOf(lift(key, { stepKg: 5 }));
    await history(assisted, { [key]: sets(30, 8, 8, 8) });
    const { result } = await train(3, assisted, hurtIn("shoulder", key));
    expect(kgs(result.targets[key])).toEqual([35, 35, 35]);
    expect(result.targets[key]!.why).toBe("It hurt, so next time you get more help: 35 kg.");
  });

  it("has fewer reps, or less time, without a weight", async () => {
    const free = routineOf(lift("push-up"), lift("plank"));
    await save(free);
    const { result } = await train(3, free, {
      hurt: [
        { key: "push-up", area: "knee" },
        { key: "plank", area: "knee" },
      ],
    });
    expect(result.targets["push-up"]!.why).toBe("Do fewer reps next time, because it hurt.");
    expect(result.targets["plank"]!.why).toBe("Hold it shorter next time, because it hurt.");
  });

  it("gets lighter next time after a pain in the chest", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    const { result } = await train(3, routine, hurtIn("chest"));
    expect(result.targets[BENCH]).toMatchObject({
      sets: [{ kg: 55 }, { kg: 55 }, { kg: 55 }],
      why: "It hurt, so next time it is lighter: 55 kg. If it hurts again, swap it.",
    });
  });
});

describe("the whole workout", () => {
  it("is saved once with its 12 sets, without the network", async () => {
    const fetched = jest.spyOn(global, "fetch").mockRejectedValue(new Error("no network"));
    const four = routineOf(
      lift(BENCH),
      lift(PRESS),
      lift("barbell-curl"),
      lift("barbell-bent-over-row"),
    );
    await save(four);
    const reps = [10, 9, 9];
    const { result } = await train(3, four, {
      edit: (_, index, key) => (key === BENCH ? { kg: 40, reps: reps[index]! } : { kg: 20 }),
    });
    const target = (await next(6, four))[BENCH]!;
    expect(target.sets).toEqual(sets(40, 11, 10, 10));
    expect(result.targets[BENCH]!.sets).toEqual(target.sets);
    const all = await workoutsIn();
    expect(all).toHaveLength(1);
    expect(all[0]!.exercises.flatMap((e) => e.sets)).toHaveLength(12);
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });
});

describe("a finish that stops", () => {
  const routine = routineOf(lift(BENCH));
  const shoulder = { ...OK, ...hurtIn("shoulder") };

  async function ready() {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    await store.write([
      { kind: "hold", id: BENCH, value: { sets: sets(62.5, 8, 8, 8), reason: "repeat" } },
    ]);
  }
  /** `after` runs in place of the answer of the write of a finish. */
  function failing(after: (write: () => Promise<boolean>) => Promise<boolean>): LocalStore {
    return {
      ...store,
      write: (changes, links) =>
        changes.some(({ kind }) => kind === "workout")
          ? after(() => store.write(changes, links))
          : store.write(changes, links),
    };
  }
  const state = async () => ({
    workouts: await workoutsIn(),
    marks: await store.list("mark"),
    hold: await store.row("hold", BENCH),
  });

  it("keeps the workout running and changes nothing when the write fails", async () => {
    await ready();
    let fails = true;
    const workouts = await startOn(
      3,
      routine,
      service(
        failing((write) => (fails ? Promise.reject(new Error("the disk is full")) : write())),
      ),
    );
    await tick(workouts);
    const running = workouts.running();
    const before = await state();
    alarm.set.mockClear();
    await expect(workouts.finish(shoulder, dateOf(3))).rejects.toThrow("the disk is full");
    expect(workouts.running()).toBe(running);
    expect(workouts.saved()).toBeNull();
    expect(await state()).toEqual(before);
    expect(await store.get("running", "current")).not.toBeNull();
    expect(alarm.set).not.toHaveBeenCalled();

    fails = false;
    await workouts.finish(shoulder, dateOf(3));
    expect(await workoutsIn()).toHaveLength(1);
    expect(await store.list("mark")).toHaveLength(4);
  });

  it("is saved when the write throws after it was saved", async () => {
    await ready();
    const workouts = await startOn(
      3,
      routine,
      service(
        failing(async (write) => {
          await write();
          throw new Error("late");
        }),
      ),
    );
    await tick(workouts);
    const result = await workouts.finish(shoulder, dateOf(3));
    expect(kgs(result.targets[BENCH])).toEqual([55, 55, 55]);
    expect(workouts.running()).toBeNull();
    expect(await workoutsIn()).toHaveLength(1);
  });

  it("leaves one workout when the app stops right after the write", async () => {
    await ready();
    let stopped: () => void;
    const isStopped = new Promise<void>((resolve) => (stopped = resolve));
    const workouts = await startOn(
      3,
      routine,
      service(
        failing(async (write) => {
          await write();
          stopped();
          return new Promise(() => {});
        }),
      ),
    );
    await tick(workouts);
    void workouts.finish(shoulder, dateOf(3));
    await isStopped;
    const holds = await store.row("hold", BENCH);
    // A new start of the app has a new store on the same file
    const later = await openStore(db);
    expect(await service(later).resume()).toBe("none");
    const [saved] = await later
      .list<WorkoutRecord>("workout")
      .then((all) => all.filter(({ id }) => id !== "before"));
    expect((await later.row("workout", saved!.id))?.change).toBe(1);
    expect((await later.list("workout")).length).toBe(2);
    expect(await later.row("hold", BENCH)).toEqual(holds);
    expect(holds).toMatchObject({ deleted: true, change: 2 });
    expect(await later.list("mark")).toHaveLength(4);
  });

  it("makes one workout for two calls", async () => {
    await ready();
    const workouts = await startOn(3, routine);
    await tick(workouts);
    const [one, two] = await Promise.all([
      workouts.finish(shoulder, dateOf(3)),
      workouts.finish(shoulder, dateOf(3)),
    ]);
    expect(two).toEqual(one);
    expect(await workouts.finish(shoulder, dateOf(3))).toEqual(one);
    expect(await workoutsIn()).toHaveLength(1);
    expect(await store.list("mark")).toHaveLength(4);
  });

  it("makes one workout for two services", async () => {
    await ready();
    const first = await startOn(3, routine);
    await tick(first);
    const second = service();
    await second.resume();
    const one = await first.finish(shoulder, dateOf(3));
    const two = await second.finish(shoulder, dateOf(3));
    expect(two.sessionId).toBe(one.sessionId);
    expect(await workoutsIn()).toHaveLength(1);
    expect(await store.list("mark")).toHaveLength(4);
  });

  it("doesn't give the last result for a workout that was thrown away", async () => {
    await ready();
    const { workouts } = await train(3, routine);
    await startOn(6, routine, workouts);
    await workouts.discard();
    await expect(workouts.finish(OK, dateOf(6))).rejects.toThrow("No workout is running");
  });

  it("saves the marks of It hurts that couldn't be saved before", async () => {
    await ready();
    let fails = false;
    const flaky: LocalStore = {
      ...store,
      write: (changes, links) =>
        fails ? Promise.reject(new Error("busy")) : store.write(changes, links),
    };
    const workouts = await startOn(3, routine, service(flaky));
    await tick(workouts);
    fails = true;
    await workouts.hurts(BENCH, "shoulder", dateOf(3));
    expect(await store.list("mark")).toHaveLength(0);
    fails = false;
    const result = await workouts.finish(OK, dateOf(3));
    expect(await store.list("mark")).toHaveLength(4);
    expect(kgs(result.targets[BENCH])).toEqual([55, 55, 55]);
  });

  it("copies a hold that can't be read before it writes over it", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    await store.write([{ kind: "hold", id: BENCH, value: { old: "text" } }]);
    await train(3, routine);
    const [copy] = await copies();
    expect((copy!.value as { value: unknown }).value).toEqual({ old: "text" });
  });

  it("copies a hold that the store can't read", async () => {
    await history(routine, { [BENCH]: sets(60, 12, 12, 12) });
    await db.run(
      "INSERT INTO store_rows (kind, id, value, shape, change) VALUES ('hold', ?, '{broken', 1, 1)",
      [BENCH],
    );
    expect(await store.unreadable(["hold"])).toHaveLength(1);
    await train(3, routine);
    const [copy] = await copies();
    expect((copy!.value as { text: string }).text).toBe("{broken");
  });
});
