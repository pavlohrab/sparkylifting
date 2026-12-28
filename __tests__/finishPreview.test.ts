/**
 * What `preview` says must be what `finish` then gives, and it must leave the store as it was.
 */
import { byId } from "../src/catalog/types";
import type { InjuryArea } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import type { LiveSet } from "../src/core/running";
import type { FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import { addLog } from "../src/log";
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
const CURL = "dumbbell-bicep-curl";
const SQUAT = "barbell-squat";
const PLANK = "plank";
const POOL = [BENCH, PRESS, CURL, SQUAT, PLANK].filter((id) => byId(id));
const AREAS: InjuryArea[] = ["shoulder", "arm", "knee", "back", "chest"];
const START = Date.parse("2026-01-05T10:00:00.000Z");

const lift = (id: string): RoutineExercise => routineExercise(byId(id)!);
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});
const dateOf = (day: number) => new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const goTo = (day: number) => jest.setSystemTime(new Date(`${dateOf(day)}T10:00:00.000Z`));

const silent = { set: async () => {}, exact: async () => true, openExactSettings: async () => {} };

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

async function fresh() {
  db?.close();
  db = createRawTestDb();
  store = await openStore(db);
}
const service = (on = store) => liveWorkout(on, liveBody(on, mockExercises()), silent);

beforeEach(async () => {
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate"] });
  await fresh();
});
afterEach(() => {
  jest.useRealTimers();
});

/** Ticks the sets that `which` picks, after `edit`. */
function tick(
  workouts: WorkoutServices,
  which: (set: LiveSet, index: number, key: string) => boolean = () => true,
  edit: (set: LiveSet, index: number, key: string) => Partial<LiveSet> = () => ({}),
) {
  const completedAt = new Date().toISOString();
  return workouts.change((r: Running) => ({
    ...r,
    session: {
      ...r.session,
      exercises: r.session.exercises.map((live) => ({
        ...live,
        sets: live.sets.map((set, index) =>
          set.completedAt === null && which(set, index, live.key)
            ? { ...set, ...edit(set, index, live.key), completedAt }
            : set,
        ),
      })),
    },
  }));
}

/** A seeded random number, so that a failure comes back. */
function random(seed: number) {
  let state = seed + 1;
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  return {
    int: (n: number) => Math.floor(next() * n),
    chance: (p: number) => next() < p,
    pick: <T>(list: T[]): T => list[Math.floor(next() * list.length)]!,
  };
}
type Random = ReturnType<typeof random>;

const START_KG: Record<string, number> = { [CURL]: 16, [PLANK]: 0 };

function past(r: Random, exercises: RoutineExercise[], day: number): WorkoutRecord {
  const at = `${dateOf(day)}T10:00:00.000Z`;
  return {
    ...{ id: `past ${day}`, date: dateOf(day), name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: at, finishedAt: at, feel: r.pick(["easy", "ok", "hard"] as const) },
    pain: false,
    exercises: exercises.map((e) => {
      const kg = (START_KG[e.catalogId!] ?? 50) + 2.5 * r.int(5);
      const seconds = e.timed ? 30 + 5 * r.int(3) : null;
      const asked = [1, 2, 3].map(() => ({ kg, reps: e.timed ? null : 8 + r.int(5), seconds }));
      return {
        ...{ entryId: `${day} ${e.catalogId}`, key: e.catalogId!, name: e.name },
        ...{ supersetGroup: null, state: null, program: false, planned: 3, asked, full: asked },
        pain: r.chance(0.12) ? { after: 3, bar: [] } : null,
        sets: asked.map((set) => ({
          ...{ ...set, warmup: false, meters: null, setType: null, restSeconds: null },
          ...{ rir: null, rpe: null, startedAt: null, completedAt: at },
        })),
      };
    }),
  };
}

const heaviest = (sets: { kg: number }[]) => Math.max(0, ...sets.map(({ kg }) => kg));
const workingSets = (workouts: WorkoutServices, key: string) =>
  workouts
    .running()!
    .session.exercises.filter((e) => e.key === key)
    .flatMap((e) => e.sets.filter((set) => !set.warmup));

/** One workout with a past, and the answers at its end. */
async function oneCase(seed: number) {
  const r = random(seed);
  await fresh();
  goTo(20);
  const picked = POOL.filter(() => r.chance(0.55)).slice(0, 3);
  const exercises = (picked.length > 0 ? picked : [BENCH]).map(lift);
  const routine = routineOf(...exercises);
  const days = [6, 11, 17].filter(() => r.chance(0.6));
  await store.write([
    { kind: "routine", id: routine.id, value: routine },
    ...days.map((day) => {
      const value = past(r, exercises, day);
      return { kind: "workout" as const, id: value.id, value };
    }),
  ]);
  if (r.chance(0.3)) {
    const value = {
      ...{ id: "i", area: r.pick(AREAS), side: "left", cleared: null, to: null },
      from: { day: dateOf(19), at: `${dateOf(19)}T10:00:00.000Z` },
    };
    await store.write([{ kind: "injury", id: value.id, value }]);
  }
  const workouts = service();
  const started = await workouts.start(
    routine,
    dateOf(20),
    r.chance(0.2) ? exercises.map((e) => e.catalogId!) : [],
  );
  if (started.state !== "started") return null;

  // The weight that hurt, by key
  const bar = new Map<string, number>();
  const keys = () => workouts.running()!.session.exercises.map((e) => e.key);
  const step = r.pick([-5, 0, 0, 2.5, 5]);
  const edit = (set: LiveSet) => (set.kg > 0 ? { kg: set.kg + step } : {});
  if (r.chance(0.35)) {
    await tick(workouts, (_, index) => index < r.int(2), edit);
    const key = r.pick(keys());
    const sets = workingSets(workouts, key);
    const done = sets.filter((set) => set.completedAt !== null);
    bar.set(key, heaviest(done.length > 0 ? done : sets));
    await workouts.hurts(key, r.pick(AREAS), dateOf(20));
  }
  const all = r.chance(0.6);
  await tick(workouts, () => all || r.chance(0.6), edit);

  const hurt: { key: string | null; area: InjuryArea }[] = [];
  for (const key of keys()) {
    if (!r.chance(0.2)) continue;
    hurt.push({ key, area: r.pick(AREAS) });
    if (bar.has(key)) continue;
    const sets = workingSets(workouts, key);
    const done = sets.filter((set) => set.completedAt !== null);
    bar.set(key, heaviest(done.length > 0 ? done : sets));
  }
  if (r.chance(0.1)) hurt.push({ key: null, area: r.pick(AREAS) });
  const answers: FinishAnswers = {
    feel: r.pick([null, "easy", "ok", "hard"]),
    hurt: hurt.length > 0 ? hurt : r.pick([null, "no"]),
    repeat: keys().filter(() => r.chance(0.3)),
  };
  return { workouts, answers, bar, exercises };
}

it("says what finish gives, writes nothing, and is never as heavy as what hurt", async () => {
  const counts = { cases: 0, hurt: 0, heavy: [] as string[] };
  for (let seed = 0; seed < 300; seed += 1) {
    const one = await oneCase(seed);
    if (!one) continue;
    const { workouts, answers, bar, exercises } = one;
    const before = await store.rows();
    const running = structuredClone(workouts.running());
    const preview = await workouts.preview(answers, dateOf(20));
    expect({ seed, rows: await store.rows() }).toEqual({ seed, rows: before });
    expect(workouts.running()).toEqual(running);
    const { targets } = await workouts.finish(answers, dateOf(20));
    expect({ seed, targets: preview }).toEqual({ seed, targets });
    expect(Object.keys(targets).length).toBeGreaterThan(0);
    for (const [key, weight] of bar) {
      const hasWeight = exercises.some((e) => e.catalogId === key && e.stepKg > 0 && !e.timed);
      if (!hasWeight || weight <= 20) continue;
      counts.hurt += 1;
      const next = heaviest(preview[key]?.sets ?? []);
      if (next >= weight) counts.heavy.push(`${seed} ${key} ${next} ${weight}`);
    }
    counts.cases += 1;
  }
  expect(counts.heavy).toEqual([]);
  expect(counts.cases).toBeGreaterThan(200);
  expect(counts.hurt).toBeGreaterThan(50);
}, 90_000);

async function benchWorkout(on = store) {
  const routine = routineOf(lift(BENCH));
  await on.write([{ kind: "routine", id: routine.id, value: routine }]);
  const workouts = service(on);
  await workouts.start(routine, dateOf(0), []);
  await tick(workouts, undefined, () => ({ kg: 50 }));
  return workouts;
}
const OK: FinishAnswers = { feel: "ok", hurt: "no", repeat: [] };

it("knows the mark of a pain that couldn't be saved", async () => {
  const workouts = await benchWorkout();
  const write = jest.spyOn(store, "write").mockRejectedValueOnce(new Error("disk full"));
  await workouts.hurts(BENCH, "shoulder", dateOf(0));
  write.mockRestore();
  const before = await store.rows();
  const preview = await workouts.preview(OK, dateOf(0));
  expect(await store.rows()).toEqual(before);
  expect(preview).toEqual((await workouts.finish(OK, dateOf(0))).targets);
  expect(heaviest(preview[BENCH]!.sets)).toBeLessThan(50);
});

it("doesn’t wait for a write that is going on, and has what it writes", async () => {
  const workouts = await benchWorkout();
  const real = store.write.bind(store);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  jest.spyOn(store, "write").mockImplementationOnce(async (...args) => {
    await held;
    return real(...args);
  });
  const saving = workouts.change((r) => ({
    ...r,
    session: {
      ...r.session,
      exercises: r.session.exercises.map((e) => ({
        ...e,
        sets: e.sets.map((set) => ({ ...set, kg: 70 })),
      })),
    },
  }));
  const preview = await workouts.preview(OK, dateOf(0));
  expect(heaviest(preview[BENCH]!.sets)).toBe(70);
  release();
  await saving;
});

it("gives nothing and logs a line when it can’t be worked out", async () => {
  const workouts = await benchWorkout();
  jest.spyOn(store, "row").mockRejectedValue(new Error("disk full"));
  await expect(workouts.preview(OK, dateOf(0))).resolves.toEqual({});
  expect(addLog).toHaveBeenCalledWith(expect.stringContaining("next time"), "ERROR");
  jest.restoreAllMocks();
});

it("finds a workout that this service hasn’t read yet", async () => {
  await benchWorkout();
  const other = service();
  const preview = await other.preview(OK, dateOf(0));
  expect(Object.keys(preview)).toEqual([BENCH]);
  expect(preview).toEqual((await other.finish(OK, dateOf(0))).targets);
});
