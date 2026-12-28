import { byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import type { Injury, Mark } from "../src/core/body";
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
};

/** Writes a workout with these sets. Without `asked`, they are what was asked for. */
async function log(day: number, sets: TargetSet[], more: Done = {}) {
  const { key = BENCH, feel = "ok", hurt = false, routineId = "r1", ...done } = more;
  const { day: date } = moment(day);
  const id = `${date} ${key}`;
  const value: WorkoutRecord = {
    ...{ id, date, name: "Upper", sport: "lift", routineId, feel, pain: false },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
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
};

/** Asks for the target of a day, does it, and keeps what Finish would keep. */
async function train(day: number, step: Step = {}) {
  const { sets = (asked) => asked, asPlanned = false, repeat = false, ...more } = step;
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
