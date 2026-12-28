import { byId } from "../src/catalog/types";
import { musclesOf } from "../src/core/body";
import type { InjuryArea } from "../src/core/body";
import type { ProgramLift, Routine, RoutineExercise } from "../src/core/routineTypes";
import { routineExercise } from "../src/core/routineTypes";
import type { LiveSet } from "../src/core/running";
import type { TargetSet, TargetView } from "../src/core/targetTypes";
import type { FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { livePrograms } from "../src/services/livePrograms";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";
const SQUAT = "barbell-back-squat";
const START = Date.parse("2026-01-05T10:00:00.000Z");

function lift(id: string, program: ProgramLift | null): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), program };
}
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});
const t1 = routineOf(lift(BENCH, { kind: "t1" }));
const w531 = routineOf(lift(BENCH, { kind: "w531", back: "fsl" }));

const dateOf = (day: number): string =>
  new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const goTo = (day: number, time = "10:00") =>
  jest.setSystemTime(new Date(`${dateOf(day)}T${time}:00.000Z`));
const moment = (day: number) => ({ day: dateOf(day), at: `${dateOf(day)}T10:00:00.000Z` });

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
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});

const body = () => liveBody(store, mockExercises());
const service = () => liveWorkout(store, body(), alarm);

/** The routine is saved and each program lift starts, on this day. */
async function begin(routine: Routine, bestFiveKg: number, day = 0) {
  if (routine.sport !== "lift") throw new Error("lift");
  goTo(day, "08:00");
  await store.write([{ kind: "routine", id: routine.id, value: routine }]);
  for (const e of routine.exercises) {
    if (e.program) await livePrograms(store).start(routine.id, e.catalogId!, bestFiveKg);
  }
}

const injure = async (day: number, area: InjuryArea = "shoulder") => {
  goTo(day, "08:00");
  await body().addInjury({ area, side: "left", cleared: null, from: moment(day) });
};
const heal = async (day: number) => {
  goTo(day, "08:00");
  await body().healed("shoulder", "left", moment(day));
};

function tick(workouts: WorkoutServices, edit: (set: LiveSet) => Partial<LiveSet> = () => ({})) {
  const completedAt = new Date().toISOString();
  return workouts.change((r) => ({
    ...r,
    session: {
      ...r.session,
      exercises: r.session.exercises.map((live) => ({
        ...live,
        sets: live.sets.map((set) => ({ ...set, ...edit(set), completedAt })),
      })),
    },
  }));
}

/** The person says that the pain is gone. */
const better = async (day: number) => {
  goTo(day, "08:00");
  await body().unmark(musclesOf("shoulder"), moment(day));
};

type Step = {
  hurt?: InjuryArea;
  edit?: (set: LiveSet) => Partial<LiveSet>;
  asPlanned?: boolean;
  during?: () => Promise<unknown>;
};

/** Does every set that the day asks for, on this day. */
async function train(day: number, routine: Routine, step: Step = {}) {
  const workouts = service();
  goTo(day);
  const keys = routine.sport === "lift" ? routine.exercises.map((e) => e.catalogId!) : [];
  await workouts.start(routine, dateOf(day), step.asPlanned ? keys : []);
  const started = workouts.running()!;
  await step.during?.();
  await tick(workouts, step.edit);
  goTo(day, "11:00");
  const hurt: FinishAnswers["hurt"] = step.hurt ? [{ key: keys[0]!, area: step.hurt }] : "no";
  const result = await workouts.finish({ feel: "ok", hurt, repeat: [] }, dateOf(day));
  return { started, result, workouts };
}

const view = async (day: number, routine: Routine, asPlanned: string[] = []) => {
  goTo(day);
  return service().prepare(routine, dateOf(day), asPlanned);
};
const target = async (day: number, routine: Routine, key = BENCH): Promise<TargetView> =>
  (await view(day, routine)).targets[key]!;
const kgs = (t: { sets: TargetSet[] } | undefined) => t?.sets.map(({ kg }) => kg);
const heaviest = (t: { sets: TargetSet[] }) => Math.max(...t.sets.map(({ kg }) => kg));
const hasPlus = (t: { sets: TargetSet[] }) => t.sets.some(({ orMore }) => orMore);
const stateKg = async (routine: Routine, key = BENCH) => {
  if (routine.sport !== "lift") throw new Error("lift");
  const e = routine.exercises.find((one) => one.catalogId === key)!;
  return heaviest(await livePrograms(store).target(routine.id, e));
};

describe("the start", () => {
  it("writes the start and the routine in one write", async () => {
    await store.write([{ kind: "routine", id: "r1", value: t1 }]);
    const before = (await store.row("routine", "r1"))!.change;
    goTo(0, "08:00");
    await livePrograms(store).start("r1", BENCH, 100);
    expect((await store.row("routine", "r1"))!.change).toBe(before + 1);
    expect(await store.get("program", `r1:${BENCH}`)).toMatchObject({
      start: { kg: 85 },
      from: `${dateOf(0)}T08:00:00.000Z`,
    });
  });

  it("takes no best of five that is not a weight, and needs none for a small lift", async () => {
    await store.write([{ kind: "routine", id: "r1", value: t1 }]);
    for (const best of [0, -5, NaN, Infinity]) {
      await expect(livePrograms(store).start("r1", BENCH, best)).rejects.toThrow("best of five");
    }
    expect(await store.get("program", `r1:${BENCH}`)).toBeNull();
    const small = routineOf(lift(BENCH, { kind: "t3" }));
    await store.write([{ kind: "routine", id: "r1", value: small }]);
    await livePrograms(store).start("r1", BENCH, 0);
    expect(await store.get("program", `r1:${BENCH}`)).toMatchObject({ start: { kg: 0 } });
  });

  it("fails without a saved routine, and writes nothing", async () => {
    await expect(livePrograms(store).start("r1", BENCH, 100)).rejects.toThrow();
    expect(await store.get("program", `r1:${BENCH}`)).toBeNull();
  });
});

describe("without an injury", () => {
  it("comes from the program, with or more on the last set", async () => {
    await begin(t1, 100);
    const now = await target(1, t1);
    expect(now.from).toBe("program");
    expect(kgs(now)).toEqual([85, 85, 85, 85, 85]);
    expect(now.sets.map(({ orMore }) => !!orMore)).toEqual([false, false, false, false, true]);
  });

  it("reads the finished workouts once, however many program lifts there are", async () => {
    const three = routineOf(
      lift(BENCH, { kind: "t1" }),
      lift(SQUAT, { kind: "t2" }),
      lift(PRESS, { kind: "t3" }),
    );
    await begin(three, 100);
    const list = jest.spyOn(store, "list");
    await view(1, three);
    expect(list.mock.calls.filter(([kind]) => kind === "workout")).toHaveLength(1);
  });

  it("goes up after every rep, also in what finish shows, and by 5 kg for legs", async () => {
    const both = routineOf(lift(BENCH, { kind: "t1" }), lift(SQUAT, { kind: "t1" }));
    await begin(both, 100);
    const { result } = await train(1, both);
    expect(heaviest(result.targets[BENCH]!)).toBe(87.5);
    expect(heaviest(result.targets[SQUAT]!)).toBe(90);
    expect(result.targets[BENCH]!.why).toBe("You got every rep, so the weight goes up to 87.5 kg.");
    expect((await target(4, both)).why).toBe(
      "You got every rep, so the weight goes up to 87.5 kg.",
    );
  });

  it("gives finish the next week of 5/3/1", async () => {
    await begin(w531, 50);
    expect(kgs(await target(1, w531))!.slice(0, 3)).toEqual([35, 40, 45]);
    const { result } = await train(1, w531);
    expect(kgs(result.targets[BENCH])!.slice(0, 3)).toEqual([37.5, 42.5, 47.5]);
  });

  it("is the same from the store opened again, and goes back when a workout is deleted", async () => {
    await begin(t1, 100);
    await train(1, t1);
    const { result, workouts } = await train(4, t1);
    expect(await stateKg(t1)).toBe(90);
    store = await openStore(db);
    expect(await stateKg(t1)).toBe(90);
    await workouts.remove(result.sessionId);
    expect(await stateKg(t1)).toBe(87.5);
  });

  it("counts no workout from before the start or of another routine", async () => {
    await begin(t1, 100);
    await train(1, t1);
    await train(2, { ...t1, id: "other" } as Routine);
    expect(await stateKg(t1)).toBe(87.5);
    await begin(t1, 100, 3);
    expect(await stateKg(t1)).toBe(85);
  });

  it("goes up once for a workout with the lift in it twice", async () => {
    const twice = routineOf(lift(BENCH, { kind: "t1" }), lift(BENCH, { kind: "t1" }));
    await begin(twice, 100);
    await train(1, twice);
    expect(await stateKg(twice)).toBe(87.5);
  });
});

describe("with an injury", () => {
  it("shows 75 kg until the first time after it is healed, and then 85 kg", async () => {
    const both = routineOf(lift(BENCH, { kind: "t1" }), lift(PRESS, { kind: "t2" }));
    await begin(both, 100);
    await injure(1);
    const first = await view(2, both);
    expect(first.items.map(({ kind }) => kind)).toEqual(["light", "out"]);
    expect(first.targets[BENCH]!.from).toBe("day");
    expect(kgs(first.targets[BENCH])).toEqual([75, 75, 75, 75, 75]);
    expect(hasPlus(first.targets[BENCH]!)).toBe(false);
    await train(2, both);
    expect(heaviest(await target(5, both))).toBe(75);
    await train(5, both);
    await heal(7);
    const back = await target(8, both);
    expect(heaviest(back)).toBe(75);
    expect(hasPlus(back)).toBe(false);
    await train(8, both);
    expect(kgs(await target(11, both))).toEqual([85, 85, 85, 85, 85]);
  });

  it("stays at 85 kg when done as planned with every rep", async () => {
    await begin(t1, 100);
    await injure(1);
    const { started, result } = await train(2, t1, { asPlanned: true });
    expect(started.session.exercises[0]!.sets[0]!.kg).toBe(85);
    expect(heaviest(result.targets[BENCH]!)).toBeLessThanOrEqual(85);
    expect(await stateKg(t1)).toBe(85);
  });

  it("stays at 85 kg when it was marked during the workout", async () => {
    await begin(t1, 100);
    const { started } = await train(2, t1, { during: () => injure(2) });
    expect(started.session.exercises[0]!.sets[0]!.kg).toBe(85);
    expect(await stateKg(t1)).toBe(85);
  });
});

describe("after a pain", () => {
  it("comes back from 75 to 85 kg without or more, and the program stays at 85 kg", async () => {
    await begin(t1, 100);
    const first = await train(1, t1, { hurt: "shoulder" });
    const shown = [heaviest(first.result.targets[BENCH]!)];
    await better(2);
    for (const day of [4, 7, 10, 13, 16, 19]) {
      const now = await target(day, t1);
      expect(hasPlus(now)).toBe(false);
      expect(await stateKg(t1)).toBe(85);
      shown.push(heaviest(now));
      if (day < 19) await train(day, t1);
    }
    expect(shown).toEqual([75, 75, 75, 77.5, 80, 82.5, 85]);
  });

  it("takes the same part off every set of 5/3/1", async () => {
    await begin(w531, 50);
    await train(1, w531, { hurt: "shoulder" });
    await better(2);
    const now = await target(4, w531);
    expect(kgs(now)!.slice(0, 3)).toEqual([30, 35, 40]);
    expect(hasPlus(now)).toBe(false);
  });

  it("is below the weight that the person chose for a small lift", async () => {
    const small = routineOf(lift(BENCH, { kind: "t3" }));
    await begin(small, 100);
    await train(1, small, { hurt: "shoulder", edit: () => ({ kg: 30, reps: 15 }) });
    await better(2);
    const now = await target(4, small);
    expect(heaviest(now)).toBeGreaterThan(0);
    expect(heaviest(now)).toBeLessThan(30);
  });
});

/** A workout of the old routine, so that the lift was done at 85 kg before the program began. */
async function before() {
  const asked = [{ kg: 85, reps: 3, seconds: null }];
  const value: WorkoutRecord = {
    ...{ id: "before", date: dateOf(0), name: "Old", sport: "lift", routineId: "old" },
    ...{ startedAt: moment(0).at, finishedAt: moment(0).at, feel: "ok", pain: false },
    exercises: [
      {
        ...{ entryId: "e", key: BENCH, name: "Bench press", supersetGroup: null, pain: null },
        ...{ state: null, program: false, planned: 1, asked, full: asked },
        sets: asked.map((set) => ({
          ...{ ...set, warmup: false, meters: null, setType: null, restSeconds: null },
          ...{ rir: null, rpe: null, startedAt: null, completedAt: moment(0).at },
        })),
      },
    ],
  };
  await store.write([{ kind: "workout", id: value.id, value }]);
}

it("repeats the last sets of a program lift that has no start", async () => {
  await before();
  const now = await target(3, t1);
  expect(now.sets).toEqual([{ kg: 85, reps: 3, seconds: null }]);
});

it("comes back from a pain also when the routine has more sets than the program", async () => {
  const many = routineOf({ ...lift(BENCH, { kind: "t1" }), sets: 8 });
  await begin(many, 100);
  await train(1, many, { hurt: "shoulder" });
  await better(2);
  for (const day of [4, 7]) await train(day, many);
  expect(heaviest(await target(10, many))).toBe(77.5);
});

describe("after a long break", () => {
  it("is lighter without or more, and 85 kg when it is over", async () => {
    await before();
    await begin(t1, 100, 21);
    const now = await target(21, t1);
    expect(kgs(now)).toEqual([67.5, 67.5, 67.5, 67.5, 67.5]);
    expect(hasPlus(now)).toBe(false);
    expect(now.why).toBe("Lighter, because your last time was 3 weeks ago.");
    await train(21, t1);
    expect(kgs(await target(24, t1))).toEqual([85, 85, 85, 85, 85]);
  });

  it("says 5 weeks after 5 weeks", async () => {
    await before();
    await begin(t1, 100, 35);
    const now = await target(35, t1);
    expect(now.why).toBe("Lighter, because your last time was 5 weeks ago.");
    // Five weeks away is 70 % of 85 kg on the way back
    expect(heaviest(now)).toBe(57.5);
    expect(hasPlus(now)).toBe(false);
  });

  it("stays at 85 kg when done as planned", async () => {
    await before();
    await begin(t1, 100, 35);
    const { started } = await train(35, t1, { asPlanned: true });
    expect(started.session.exercises[0]!.sets[0]!.kg).toBe(85);
    expect(await stateKg(t1)).toBe(85);
    await train(38, t1);
    expect(await stateKg(t1)).toBe(87.5);
  });
});

it("gives no program lift a weight that hurt before the way back allows it", async () => {
  let seed = 7;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const below = (count: number): number => Math.floor(random() * count);
  const chance = (part: number): boolean => random() < part;
  const kinds: ProgramLift[] = [
    { kind: "t1" },
    { kind: "t2" },
    { kind: "t3" },
    { kind: "w531", back: "fsl" },
    { kind: "w531", back: "bbb" },
  ];
  const wrong: string[] = [];
  for (let run = 0; run < 60; run++) {
    db.close();
    db = createRawTestDb();
    store = await openStore(db);
    const e = lift(BENCH, kinds[run % kinds.length]!);
    const routine = routineOf(e);
    await begin(routine, 40 + below(21) * 5);
    let day = 1;
    /** The heaviest set of the last workout that hurt, and the good ones since. */
    let hurt: { kg: number; good: number } | null = null;
    for (let step = 0; step < 14; step++) {
      day += chance(0.1) ? 22 + below(40) : 1 + below(5);
      if (chance(0.08)) await injure(day);
      if (chance(0.2)) {
        await heal(day);
        await better(day);
      }
      const now = await view(day, routine, chance(0.2) ? [BENCH] : []);
      if (now.items[0]!.kind === "out") continue;
      const shown = now.targets[BENCH]!;
      const say = (what: string) => wrong.push(`run ${run} step ${step}: ${what}`);
      if (hurt && hurt.good < 2 && heaviest(shown) >= hurt.kg)
        say(`${heaviest(shown)} after a pain at ${hurt.kg}`);
      const before = JSON.stringify(await livePrograms(store).target("r1", e));
      const pain = chance(0.15);
      const short = !pain && chance(0.2);
      const { result, workouts } = await train(day, routine, {
        ...(pain && { hurt: "arm" as const }),
        edit: (set) => ({ kg: set.kg || 30, reps: (set.reps ?? 0) - (short ? 1 : 0) }),
      });
      if (chance(0.15)) {
        await workouts.remove(result.sessionId);
        const after = JSON.stringify(await livePrograms(store).target("r1", e));
        if (after !== before) say("not as before it was removed");
        continue;
      }
      const kg = heaviest(shown) || 30;
      // Under the empty bar there is nothing to go down to
      if (pain) hurt = kg > 20 ? { kg, good: 0 } : null;
      else if (hurt && !short) hurt.good += 1;
    }
  }
  expect(wrong).toEqual([]);
}, 120_000);
