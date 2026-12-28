import { byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import type { Injury, Mark } from "../src/core/body";
import { stateToday } from "../src/core/dayPlan";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import { holdAfter } from "../src/core/targets";
import type { TargetSet } from "../src/core/targetTypes";
import type { DoneExercise, Feel, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";
const HELPED = "assisted-pull-up";
const SHOULDER: Muscle[] = ["front-delts", "side-delts", "rear-delts", "rotator-cuff"];

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const routineOf = (exercises: RoutineExercise[], id = "r1"): Routine => ({
  ...{ id, name: "Upper", folder: null, sport: "lift", exercises },
});

const at = (kg: number, ...reps: number[]): TargetSet[] =>
  reps.map((count) => ({ kg, reps: count, seconds: null }));
const three = (kg: number, reps = 10): TargetSet[] => at(kg, reps, reps, reps);

const START = Date.UTC(2026, 0, 5);
const dateOf = (day: number): string =>
  new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const moment = (day: number, time = "20:00") => ({
  day: dateOf(day),
  at: `${dateOf(day)}T${time}:00.000Z`,
});

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

type Done = Partial<Pick<DoneExercise, "asked" | "full" | "state" | "planned">> & {
  key?: string;
  feel?: Feel;
  hurt?: boolean;
  routineId?: string;
  /** The hour it started, for a second workout on one day. */
  hour?: number;
};

/** Writes a workout with these sets. Without `asked`, they are what was asked for. */
async function log(day: number, sets: TargetSet[], more: Done = {}) {
  const { key = BENCH, feel = "ok", hurt = false, routineId = "r1", hour = 10, ...done } = more;
  const { day: date } = moment(day);
  const id = hour === 10 ? `${date} ${key}` : `${date} ${key} ${hour}`;
  const value: WorkoutRecord = {
    ...{ id, date, name: "Upper", sport: "lift", routineId, feel, pain: false },
    ...{ startedAt: `${date}T${hour}:00:00.000Z`, finishedAt: `${date}T${hour + 1}:00:00.000Z` },
    exercises: [
      {
        ...{ entryId: id, key, name: key, supersetGroup: null, state: null, program: false },
        ...{ planned: 3, asked: sets, full: sets, ...done },
        pain: hurt ? { after: sets.length, bar: [] } : null,
        sets: sets.map((set) => ({
          ...{ ...set, warmup: false, meters: null, setType: null, restSeconds: null },
          ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
        })),
      },
    ],
  };
  await store.write([{ kind: "workout", id, value }]);
}

const service = () => liveWorkout(store, liveBody(store, mockExercises()));

async function next(day: number, key = BENCH, asPlanned = false, routineId = "r1") {
  const routine = routineOf([lift(key)], routineId);
  const { targets, items } = await service().prepare(routine, dateOf(day), asPlanned ? [key] : []);
  const [target, item] = [targets[key], items[0]];
  if (!target || !item) throw new Error(`No target for ${key}`);
  return { ...target, item, kg: target.sets[0]?.kg, fullKg: target.full[0]?.kg };
}

type Step = Done & {
  /** The sets that were done, when they weren't those of the target. */
  sets?: (asked: TargetSet[]) => TargetSet[];
  asPlanned?: boolean;
  repeat?: boolean;
  /** What happens to the body before this day. */
  before?: () => Promise<void>;
};

/** Asks for the target of a day, does it, and keeps what Finish would keep. */
async function train(day: number, step: Step = {}) {
  const { sets = (asked) => asked, asPlanned = false, repeat = false, before, ...more } = step;
  await before?.();
  const key = more.key ?? BENCH;
  const target = await next(day, key, asPlanned);
  const done = sets(target.sets);
  await log(day, done, { asked: target.sets, full: target.full, ...more });
  const { item: dayItem, from } = target;
  const state = more.state ?? null;
  const pain = more.hurt ?? false;
  const value = holdAfter({ done, planned: 3, state, dayItem, pain, from, repeat });
  await store.write([{ kind: "hold", id: key, value }]);
  return target;
}

/** The weights of several workouts, each 3 days after the one before. */
async function trainAll(from: number, count: number, step: Step = {}) {
  const kgs: (number | undefined)[] = [];
  for (let i = 0; i < count; i++) kgs.push((await train(from + 3 * i, step)).kg);
  return kgs;
}

const CHEST: Muscle[] = ["chest"];
async function mark(muscles: Muscle[], kind: Mark["kind"], from: number, to: number | null) {
  const over = to === null ? null : moment(to);
  for (const muscle of muscles) {
    const value: Mark = { id: `${muscle} ${from}`, muscle, kind, from: moment(from), to: over };
    await store.write([{ kind: "mark", id: value.id, value }]);
  }
}
async function injure(from: number, to: number | null) {
  const value: Injury = {
    ...{ id: "shoulder", area: "shoulder", side: "left", cleared: null },
    ...{ from: moment(from), to: to === null ? null : moment(to) },
  };
  await store.write([{ kind: "injury", id: value.id, value }]);
}

const to12 = (asked: TargetSet[]) => asked.map((set) => ({ ...set, reps: 12 }));
const twoOf = (asked: TargetSet[]) => asked.slice(0, 2);

/** Three times 10 at 40 kg ask for 11 next, and three times 12 for the next weight. */
const full40 = () => log(0, three(40));
const full425 = () => log(0, three(40, 12));
const full625 = () => log(0, three(60, 12));

const holds = () => store.list("hold");

const ALSO_WORKS = "This also works your left shoulder, so do 55 kg today. Stop if it hurts.";

describe("after a pain in the chest on the body", () => {
  it("is the full target after one lighter day", async () => {
    await full40();
    await mark(CHEST, "hurt", 1, 2);
    expect((await train(3, { state: "back" })).kg).toBe(35);
    const after = await next(6);
    expect(after).toMatchObject({ sets: three(40, 11), full: three(40, 11), from: "hold" });
    expect(after.why).toBe(
      "Last time you did 35 kg for 11, 11, 11 reps. Your target stays 40 kg × 11.",
    );
    expect(await holds()).toEqual([]);
  });

  it("is lighter once more when that was too hard", async () => {
    await full40();
    await mark(CHEST, "hurt", 1, 2);
    await train(3, { state: "back", feel: "hard" });
    const again = await train(6);
    expect(again).toMatchObject({ kg: 35, fullKg: 40 });
    expect(again.why).toBe("It was too hard last time, so it is lighter today.");
    expect((await next(9)).kg).toBe(40);
  });
});

describe("5 weeks after 40 kg for 12, 12, 12", () => {
  it("comes back to 42.5 kg over 3 weeks", async () => {
    await full425();
    const kgs = await trainAll(35, 8);
    expect(kgs).toEqual([27.5, 27.5, 27.5, 32.5, 32.5, 37.5, 37.5, 42.5]);
    expect(await holds()).toEqual([]);
  });

  it("starts the 3 weeks after the first day with all sets", async () => {
    await full425();
    expect((await train(35, { sets: twoOf })).kg).toBe(27.5);
    const kgs = await trainAll(38, 8);
    expect(kgs).toEqual([27.5, 27.5, 27.5, 32.5, 32.5, 37.5, 37.5, 42.5]);
  });
});

it("goes up after a day with a sore chest", async () => {
  await full425();
  await mark(CHEST, "sore", 2, null);
  expect((await train(3, { state: "sore" })).sets).toEqual(three(40, 12));
  expect((await next(6)).sets).toEqual(three(42.5, 8));
});

describe("after a pain at Finish", () => {
  it("goes down once from 40 kg and comes back", async () => {
    await full40();
    expect((await train(3, { hurt: true, state: "hurt" })).kg).toBe(40);
    await mark(CHEST, "hurt", 3, 5);
    expect((await train(6, { state: "back" })).kg).toBe(35);
    expect(await trainAll(9, 3)).toEqual([35, 37.5, 40]);
  });

  it("goes down once from 62.5 kg, also when it is marked again", async () => {
    await full625();
    expect((await train(3, { hurt: true, state: "hurt" })).kg).toBe(62.5);
    await mark(CHEST, "hurt", 3, 4);
    await mark(CHEST, "hurt", 4, 5);
    expect((await train(6, { state: "back" })).kg).toBe(55);
    expect(await trainAll(9, 4)).toEqual([55, 57.5, 60, 62.5]);
    expect(await holds()).toEqual([]);
  });

  it("comes back one step a day at most", async () => {
    await full625();
    await train(3, { hurt: true });
    const kgs: (number | undefined)[] = [];
    for (const day of [6, 7, 8])
      for (const hour of [10, 14, 18]) kgs.push((await train(day, { hour })).kg);
    // The first good day keeps 55 kg, and the second one adds a step for the day after
    expect(kgs).toEqual([55, 55, 55, 55, 55, 55, 57.5, 57.5, 57.5]);
  });

  it("doesn't go up after a day with one good workout and one that was too hard", async () => {
    await full625();
    await train(3, { hurt: true });
    await train(6);
    await train(9);
    await train(9, { hour: 18, feel: "hard" });
    expect((await next(12)).kg).toBe(55);
  });

  it("keeps the goal after a day that was too hard", async () => {
    await full625();
    await train(3, { hurt: true });
    expect((await train(6, { feel: "hard" })).kg).toBe(55);
    expect(await next(9)).toMatchObject({ kg: 55, fullKg: 62.5 });
  });

  it("is more help on an assisted machine, and then less", async () => {
    const key = HELPED;
    await log(0, three(30), { key });
    expect((await train(3, { key, hurt: true })).kg).toBe(30);
    expect(await trainAll(6, 2, { key })).toEqual([35, 35]);
    expect((await train(12, { key, sets: to12 })).kg).toBe(30);
    expect((await next(15, key)).kg).toBe(25);
  });

  it("keeps the weight of the very first time as the goal", async () => {
    await train(0, { sets: () => three(40), hurt: true });
    expect(await next(3)).toMatchObject({ kg: 35, full: three(40) });
    expect(await trainAll(3, 4)).toEqual([35, 35, 37.5, 40]);
  });

  it("is the full target at once when the workout is deleted", async () => {
    await full625();
    await train(3, { hurt: true });
    expect((await next(6)).kg).toBe(55);
    await store.write([{ kind: "workout", id: `${dateOf(3)} ${BENCH}`, value: null }]);
    expect(await next(6)).toMatchObject({ kg: 62.5, from: "rule" });
  });
});

describe("with an injury of the left shoulder", () => {
  it("is lighter each time and once more after it", async () => {
    await full40();
    await injure(1, null);
    expect(await trainAll(3, 3, { state: "injury" })).toEqual([35, 35, 35]);
    await injure(1, 11);
    expect((await train(12, { state: "back" })).kg).toBe(35);
    expect((await next(15)).sets).toEqual(three(40, 11));
  });

  it("doesn't go up from a day as planned", async () => {
    await full40();
    await injure(1, null);
    for (const day of [3, 6]) {
      const target = await train(day, { state: "injury", asPlanned: true, sets: to12 });
      expect(target.sets).toEqual(three(40, 11));
    }
    expect(await next(9)).toMatchObject({ kg: 35, full: three(40, 11) });
  });

  it("is lighter after a workout in which it was marked", async () => {
    await full625();
    expect((await train(3, { state: "injury", sets: to12 })).kg).toBe(62.5);
    await injure(3, null);
    const target = await train(6, { state: "injury" });
    expect(target).toMatchObject({ kg: 55, fullKg: 62.5, why: ALSO_WORKS });
    await injure(3, 8);
    expect((await train(9, { state: "back" })).kg).toBe(55);
    expect((await next(12)).kg).toBe(62.5);
  });

  it("doesn't count the first weight of all as a step up", async () => {
    await injure(-1, null);
    await train(0, { state: "injury", sets: () => three(40, 12) });
    expect(await trainAll(3, 3, { state: "injury" })).toEqual([35, 35, 35]);
  });
});

it("comes back in steps when it hurt in the shoulder during the workout", async () => {
  await full625();
  await train(3, { hurt: true, state: "hurt", sets: to12 });
  await mark(SHOULDER, "hurt", 3, null);
  expect((await train(6, { state: "hurt" })).kg).toBe(55);
  await mark(SHOULDER, "hurt", 3, 8);
  expect((await train(9, { state: "back" })).kg).toBe(55);
  expect(await trainAll(12, 3)).toEqual([57.5, 60, 62.5]);
});

describe("after missing sets", () => {
  it("stays the same", async () => {
    await full40();
    await train(3, { sets: twoOf });
    const after = await next(6);
    expect(after).toMatchObject({ sets: three(40, 11), from: "hold" });
    expect(after.why).toBe(
      "Last time you did 40 kg for 11, 11 reps. You did 2 of 3 sets, so the target stays the same.",
    );
    expect(await holds()).toEqual([]);
  });

  it("gets lighter after two that were too hard, and stays there", async () => {
    await full425();
    const hard: Step = { sets: twoOf, feel: "hard" };
    expect(await trainAll(3, 2, hard)).toEqual([42.5, 42.5]);
    const lighter = await train(9, { sets: twoOf });
    expect(lighter.kg).toBe(37.5);
    expect(lighter.why).toContain("It was too hard two times in a row, so use 37.5 kg.");
    // The hard days are no longer the last ones, and the target still waits at 37.5 kg
    expect(await next(12)).toMatchObject({ kg: 37.5, from: "hold" });
  });
});

it("keeps what two hard days took off, through weeks with an injury", async () => {
  await full425();
  expect(await trainAll(3, 2, { feel: "hard" })).toEqual([42.5, 42.5]);
  await injure(8, null);
  // One step under 37.5 kg is 32.5 kg
  expect(await trainAll(9, 12, { state: "injury" })).toEqual(Array(12).fill(32.5));
  expect((await next(45)).fullKg).toBe(37.5);
});

describe("after two days that were too hard", () => {
  it("stays lighter when it hurt before the first set of the next one", async () => {
    await full425();
    await trainAll(3, 2, { feel: "hard" });
    expect((await train(9, { hurt: true, sets: () => [] })).kg).toBe(37.5);
    expect((await next(12)).fullKg).toBe(37.5);
  });

  it("stays lighter after a break", async () => {
    await full425();
    await trainAll(3, 2, { feel: "hard" });
    for (const day of [27, 28, 60]) expect((await next(day)).fullKg).toBe(37.5);
  });
});

it("doesn't call a set missing that is new in the routine", async () => {
  await full40();
  const routine = routineOf([lift(BENCH, { sets: 4 })]);
  const target = (await service().prepare(routine, dateOf(3), [])).targets[BENCH];
  expect(target?.sets).toEqual(at(40, 11, 11, 11, 8));
  expect(target?.why).toBe(
    "Last time you did 40 kg for 10, 10, 10 reps. Your target is 40 kg × 11.",
  );
});

describe("Repeat today's sets", () => {
  it("asks for them once, and the other exercises go on", async () => {
    await full425();
    await log(0, three(30, 12), { key: PRESS });
    await train(3, { sets: () => three(40), repeat: true });
    expect((await next(6, PRESS)).kg).toBe(32.5);
    const again = await train(6, { sets: to12 });
    expect(again).toMatchObject({ sets: three(40), full: three(40), from: "hold" });
    expect(again.why).toContain("You chose to repeat the sets of last time.");
    expect(await holds()).toEqual([]);
    expect(await next(9)).toMatchObject({ kg: 42.5, from: "rule" });
  });

  it("has as many sets as the routine has now", async () => {
    await store.write([{ kind: "hold", id: BENCH, value: { sets: three(40), reason: "repeat" } }]);
    const asked = async (sets: number) => {
      const routine = routineOf([lift(BENCH, { sets })]);
      return (await service().prepare(routine, dateOf(1), [])).targets[BENCH]?.sets;
    };
    expect(await asked(2)).toEqual(at(40, 10, 10));
    expect(await asked(4)).toEqual(at(40, 10, 10, 10, 10));
  });

  it("doesn't count when the row can't be read", async () => {
    await full40();
    await store.write([{ kind: "hold", id: BENCH, value: { sets: [{}], reason: "repeat" } }]);
    expect(await next(3)).toMatchObject({ sets: three(40, 11), from: "rule" });
  });
});

describe("the same exercise in two routines", () => {
  it.each([
    [20, 40],
    [21, 20],
    [365, 20],
  ])("last done here %s days before the other one, it is %s kg", async (days, kg) => {
    await log(0, three(40), { routineId: "r1" });
    await log(days, three(20), { routineId: "r2" });
    expect((await next(days + 7)).fullKg).toBe(kg);
  });
});

describe("a plank", () => {
  const held = (seconds: number): TargetSet[] =>
    [1, 2, 3].map(() => ({ kg: 0, reps: null, seconds }));

  it.each<[Feel, number]>([
    ["ok", 45],
    ["hard", 40],
  ])("after a day that was %s has %s seconds", async (feel, seconds) => {
    await log(0, held(40), { key: "plank", feel });
    expect((await next(3, "plank")).sets).toEqual(held(seconds));
  });

  it("doesn't start again from a shorter day", async () => {
    await log(0, held(40), { key: "plank" });
    await log(3, held(30), { key: "plank", full: held(45) });
    expect((await next(6, "plank")).full).toEqual(held(45));
  });
});

it("is the same for two orders of the rows", async () => {
  await full625();
  await train(3, { hurt: true });
  await train(6);
  const rows = await store.list<WorkoutRecord>("workout");
  const target = await next(9);
  const list = store.list.bind(store);
  jest
    .spyOn(store, "list")
    .mockImplementation(async (kind) =>
      kind === "workout" ? ([...rows].reverse() as never) : list(kind),
    );
  expect(await next(9)).toEqual(target);
});

describe("a muscle that isn't rested", () => {
  const FLY = "dumbbell-fly";
  const tenFlies = at(12, ...Array<number>(10).fill(12));

  /** With what the log and the marks say about the body, and more sets for the chest after it. */
  async function trainTired(day: number, { before, ...step }: Step = {}) {
    await before?.();
    const key = step.key ?? BENCH;
    const body = await liveBody(store, mockExercises()).read(dateOf(day));
    const target = await train(day, { ...step, state: stateToday(lift(key), body, dateOf(day)) });
    // 10 sets or more need 3 days of rest
    if (key === BENCH) await log(day, tenFlies, { key: FLY });
    return target;
  }

  /** Bench press every other day after 40 kg for 10, 10, 10, as weight and reps. */
  async function everyOtherDay(count: number, steps: Record<number, Step> = {}) {
    await trainTired(0, { sets: () => three(40) });
    const shown: string[] = [];
    for (let time = 1; time <= count; time++) {
      const { sets } = await trainTired(2 * time, steps[time]);
      expect(sets).toEqual(three(sets[0]?.kg ?? 0, sets[0]?.reps ?? 0));
      shown.push(`${sets[0]?.kg} x ${sets[0]?.reps}`);
    }
    return shown;
  }

  it("lets a plank each day go up every second time", async () => {
    const seconds: (number | null | undefined)[] = [];
    for (let day = 0; day < 10; day++)
      seconds.push((await trainTired(day, { key: "plank" })).sets[0]?.seconds);
    expect(seconds).toEqual([30, 30, 35, 35, 40, 40, 45, 45, 50, 50]);
  });

  it("lets bench press every other day go up every second time", async () => {
    expect(await everyOtherDay(10)).toEqual([
      ...["40 x 10", "40 x 11", "40 x 11", "40 x 12", "40 x 12"],
      ...["42.5 x 8", "42.5 x 8", "42.5 x 9", "42.5 x 9", "42.5 x 10"],
    ]);
  });

  it("does the same again after a workout that was too hard", async () => {
    expect(await everyOtherDay(10, { 3: { feel: "hard" } })).toEqual([
      ...["40 x 10", "40 x 11", "40 x 11", "40 x 11", "40 x 11"],
      ...["40 x 12", "40 x 12", "42.5 x 8", "42.5 x 8", "42.5 x 9"],
    ]);
  });

  it("gets lighter after two that were too hard, also when the first one kept the weight", async () => {
    const hard: Step = { feel: "hard" };
    expect(await everyOtherDay(5, { 3: hard, 4: hard })).toEqual([
      ...["40 x 10", "40 x 11", "40 x 11", "40 x 11", "35 x 11"],
    ]);
  });

  it("waits for a sore muscle, and then once more", async () => {
    const before = () => mark(CHEST, "sore", 4, null);
    expect(await everyOtherDay(10, { 2: { before } })).toEqual([
      ...["40 x 10", "40 x 10", "40 x 10", "40 x 11", "40 x 11"],
      ...["40 x 12", "40 x 12", "42.5 x 8", "42.5 x 8", "42.5 x 9"],
    ]);
  });

  it("never goes up while the muscle is sore", async () => {
    const soreOn = (day: number): Step => ({ before: () => mark(CHEST, "sore", day, null) });
    const steps = { 1: soreOn(2), 2: soreOn(4), 3: soreOn(6), 4: soreOn(8) };
    expect(await everyOtherDay(4, steps)).toEqual(Array(4).fill("40 x 10"));
  });

  it("is lighter with an injured shoulder, and goes on after it", async () => {
    const steps = { 3: { before: () => injure(5, null) }, 5: { before: () => injure(5, 9) } };
    // Workouts 3 and 4 are with the injury, and 5 is the first time back
    expect(await everyOtherDay(10, steps)).toEqual([
      ...["40 x 10", "40 x 11", "35 x 12", "35 x 12", "35 x 12"],
      ...["40 x 11", "40 x 12", "40 x 12", "42.5 x 8", "42.5 x 8"],
    ]);
  });

  it.each<[string, Step]>([
    ["with a set missing", { sets: twoOf }],
    ["with too few reps", { sets: () => at(40, 10, 10, 9) }],
    ["that hurt", { hurt: true }],
  ])("doesn't go up after a time %s", async (_name, step) => {
    const [first, second] = await everyOtherDay(2, { 1: step });
    expect(first).toBe("40 x 10");
    expect(second).toBe(step.hurt ? "35 x 11" : "40 x 10");
  });

  it("keeps the full target when it was too hard and hurt", async () => {
    await everyOtherDay(3, { 3: { feel: "hard", hurt: true } });
    expect((await next(8)).full).toEqual(three(40, 12));
  });

  it("doesn't call the way back after a break a time that kept the weight", async () => {
    await log(0, three(40, 12));
    await log(21, tenFlies, { key: FLY });
    // Under 28 days away, one good day at 0.8 of 42.5 kg is enough. That is 34, so 32.5 kg
    expect((await trainTired(22)).sets).toEqual(three(32.5, 8));
    expect((await next(24)).sets).toEqual(three(40, 12));
  });

  it("goes up once a day at most", async () => {
    await trainTired(0, { sets: () => three(40) });
    const shown: (number | null | undefined)[] = [];
    for (const day of [1, 2])
      for (const hour of [10, 14, 18, 22])
        shown.push((await trainTired(day, { hour })).sets[0]?.reps);
    expect(shown).toEqual([10, 10, 10, 10, 11, 11, 11, 11]);
  });

  it("gets lighter after two that were too hard, also with a set missing in the second", async () => {
    const steps: Record<number, Step> = { 3: { feel: "hard" }, 4: { feel: "hard", sets: twoOf } };
    expect((await everyOtherDay(5, steps))[4]).toBe("35 x 11");
  });

  it("stays the same on a rested day after one that missed a set", async () => {
    await everyOtherDay(1, { 1: { sets: twoOf } });
    const after = await next(12);
    expect(after.sets).toEqual(three(40));
    expect(after.why).toBe(
      "Last time you did 40 kg for 10, 10 reps. You did 2 of 3 sets, so the target stays the same.",
    );
  });

  it("stays the same on a rested day after one that missed a rep", async () => {
    await everyOtherDay(1, { 1: { sets: () => at(40, 10, 10, 9) } });
    expect((await next(12)).sets).toEqual(three(40));
  });

  it.each<[string, Step]>([
    ["missed a set", { sets: () => at(40, 10, 10) }],
    ["was too hard on a sore chest", { sets: () => three(40), feel: "hard", state: "sore" }],
  ])("keeps the weight that you chose when the first time %s", async (_name, step) => {
    await train(0, step);
    expect((await next(12)).sets).toEqual(three(40));
  });

  it("asks for no more reps with an empty bar while the shoulder is injured", async () => {
    await log(0, three(20));
    await injure(1, null);
    expect(await next(9)).toMatchObject({ sets: three(20), full: three(20, 11) });
  });

  it("stays the same after a sore day that was too hard, and then goes up", async () => {
    const before = () => mark(CHEST, "sore", 2, null);
    await everyOtherDay(1, { 1: { before, feel: "hard" } });
    const after = await train(12);
    expect(after.sets).toEqual(three(40));
    expect(after.why).toBe(
      "Last time you did 40 kg for 10, 10, 10 reps. Your target stays 40 kg × 10.",
    );
    expect((await next(19)).sets).toEqual(three(40, 11));
  });

  it("says why it stays and why it goes up", async () => {
    await everyOtherDay(1);
    const up = await next(4);
    expect(up).toMatchObject({ sets: three(40, 11), full: three(40, 11) });
    expect(up.item.kind).toBe("planned");
    expect(up.why).toBe(
      "Last time you did 40 kg for 10, 10, 10 reps. Try one more rep on every set.",
    );
    const { changes } = await service().prepare(routineOf([lift(BENCH)]), dateOf(4), []);
    expect(changes).toEqual([]);
    await trainTired(4);
    const kept = await next(6);
    expect(kept.item.kind).toBe("hold");
    expect(kept.why).toBe("Your chest may not be rested yet, so we don’t add weight today.");
  });
});
