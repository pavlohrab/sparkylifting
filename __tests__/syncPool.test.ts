import { NO_BODY } from "../src/core/body";
import { READY, readyRoutine, waitText } from "../src/core/poolReady";
import type { PoolPart } from "../src/core/poolTypes";
import { poolExercise, toPoolSession } from "../src/core/poolSession";
import type { PoolRoutine, Routine } from "../src/core/routineTypes";
import type { DoneExercise, WorkoutRecord } from "../src/core/workoutTypes";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import {
  createPresetSessionRequestSchema,
  workoutPresetCreateRequestSchema,
} from "../src/sync/serverTypes";
import { fromPoolPreset, toPoolPreset } from "../src/sync/poolPreset";
import { syncOnce } from "../src/sync/syncOnce";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: async () => null }));

const ACCOUNT = "ann";
const TODAY = "2026-12-01";
const ENDED = "2026-12-01T11:00:00.000Z";

const open: ReturnType<typeof createRawTestDb>[] = [];
afterEach(() => open.splice(0).forEach((db) => db.close()));
async function phone(): Promise<LocalStore> {
  const db = createRawTestDb();
  open.push(db);
  return openStore(db);
}
type Server = ReturnType<typeof fakeServer>;
const sync = (store: LocalStore, server: Server) => syncOnce(store, server, ACCOUNT, TODAY);

const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const PARTS_SWUM: PoolPart[] = [
  { part: "easy", repeats: 1, meters: 200, restSeconds: 30 },
  { part: "kick", repeats: 4, meters: 25, restSeconds: 20 },
  { part: "egg", repeats: 3, seconds: 30, restSeconds: 15 },
  { part: "jump", repeats: 2, reps: 8, restSeconds: 45 },
];

/** A swim as a finish saves it. */
function swim(n: number, sport: "swim" | "polo", parts = PARTS_SWUM): WorkoutRecord {
  const done = parts.map((part) => ({ ...part, done: part.repeats, ok: true }));
  const entries = toPoolSession(done, sport, ENDED, 120);
  return {
    id: uuid(n),
    date: TODAY,
    startedAt: "2026-12-01T10:00:00.000Z",
    finishedAt: ENDED,
    name: "Evening",
    sport,
    routineId: null,
    feel: null,
    pain: false,
    exercises: parts.map((part, i): DoneExercise => {
      const { sourceId, name } = poolExercise(part.part, sport);
      return {
        entryId: uuid(n * 100 + i),
        key: sourceId,
        name,
        supersetGroup: null,
        pain: null,
        state: null as unknown as DoneExercise["state"],
        program: false,
        planned: part.repeats,
        asked: null,
        full: null,
        sets: entries[i]!.sets.map((set) => ({
          ...set,
          kg: 0,
          warmup: false,
          setType: null,
          rir: null,
          rpe: null,
        })),
      };
    }),
  };
}

const save = (store: LocalStore, w: WorkoutRecord) =>
  store.write([{ kind: "workout", id: w.id, value: w }]);

const doses = (w: WorkoutRecord) =>
  w.exercises.map((e) => [e.key, e.sets.map((s) => [s.meters, s.seconds, s.reps, s.restSeconds])]);

const only = async (store: LocalStore) => {
  const all = await store.list<WorkoutRecord>("workout");
  expect(all).toHaveLength(1);
  return all[0]!;
};

test("a swim is sent once, also after a lost answer, and comes back with its parts", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  const w = swim(1, "swim");
  await save(mine, w);
  const create = jest.spyOn(server, "createWorkout");
  server.loseNext("createWorkout");
  await expect(sync(mine, server)).rejects.toThrow();
  await sync(mine, server);
  await sync(mine, server);

  expect(() => createPresetSessionRequestSchema.parse(create.mock.calls[0]![0])).not.toThrow();
  expect(server.data.workouts).toHaveLength(1);
  expect(server.data.exercises).toHaveLength(4);
  for (const exercise of server.data.exercises) {
    expect(exercise).toMatchObject({
      category: "cardio",
      modality: "duration_distance",
      health_activity_type: "swimming_pool",
      primary_muscles: [],
      secondary_muscles: [],
    });
  }
  const other = await phone();
  await sync(other, server);
  const back = await only(other);
  expect(back.sport).toBe("swim");
  expect(doses(back)).toEqual(doses(w));
});

test("easy in a swim and in water polo are two exercises, and each comes back as it was", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  const easy = [PARTS_SWUM[0]!];
  await save(mine, swim(1, "swim", easy));
  await save(mine, swim(2, "polo", easy));
  await sync(mine, server);

  expect(server.data.exercises.map((e) => [e.source_id, e.health_activity_type])).toEqual([
    ["pool:easy", "swimming_pool"],
    ["pool:easy:polo", "water_polo"],
  ]);
  const other = await phone();
  await sync(other, server);
  const back = await other.list<WorkoutRecord>("workout");
  expect(back.map((w) => [w.sport, w.exercises[0]!.key]).sort()).toEqual([
    ["polo", "pool:easy:polo"],
    ["swim", "pool:easy"],
  ]);
});

test("a part never takes a gym exercise of the server with the same name", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  await server.createExercise(
    {
      name: poolExercise("jump", "swim").name,
      category: "strength",
      description: null,
      primary_muscles: ["quadriceps"],
      source_id: "theirs",
    },
    null,
  );
  await save(mine, swim(1, "swim", [PARTS_SWUM[3]!]));
  await sync(mine, server);

  const [sent] = server.data.workouts;
  const id = sent!.type === "preset" ? sent!.exercises[0]!.exercise_id : null;
  expect(server.data.exercises.find((e) => e.id === id)!.source_id).toBe("pool:jump");
});

test("a pain at a part and a pain without one reach the server and come back", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  const at = swim(1, "swim");
  at.exercises[1]!.pain = { after: 4, bar: [] };
  await save(mine, at);
  await save(mine, { ...swim(2, "polo"), pain: true });
  await sync(mine, server);

  const other = await phone();
  await sync(other, server);
  const back = await other.list<WorkoutRecord>("workout");
  const lengths = back.find((w) => w.sport === "swim")!;
  expect(lengths.exercises.map((e) => !!e.pain)).toEqual([false, true, false, false]);
  expect(back.find((w) => w.sport === "polo")!.pain).toBe(true);
});

test("a pain before anything was swum is not left on the phone", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  const w = swim(1, "swim");
  await save(mine, { ...w, pain: true, exercises: w.exercises.map((e) => ({ ...e, sets: [] })) });
  await sync(mine, server);

  const other = await phone();
  await sync(other, server);
  const back = await only(other);
  expect(back.sport).toBe("swim");
  expect(back.pain || back.exercises.some((e) => e.pain)).toBe(true);
});

test("an edit of a swim goes to the same workout", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  const w = swim(1, "swim");
  await save(mine, w);
  await sync(mine, server);
  const shorter = {
    ...w,
    exercises: w.exercises.map((e, i) => (i === 1 ? { ...e, sets: e.sets.slice(0, 2) } : e)),
  };
  await save(mine, shorter);
  await sync(mine, server);

  expect(server.data.workouts).toHaveLength(1);
  const other = await phone();
  await sync(other, server);
  expect(doses(await only(other))).toEqual(doses(shorter));
});

const routine: Routine = {
  id: uuid(900),
  name: "Polo evening",
  folder: null,
  sport: "polo",
  place: "alone",
  parts: [...PARTS_SWUM, PARTS_SWUM[0]!],
};

async function withRoutine(store: LocalStore, value: Routine = routine) {
  await store.write([
    { kind: "routine", id: routine.id, value },
    {
      kind: "plan",
      id: "current",
      value: {
        start: TODAY,
        order: [routine.id],
        daysPerWeek: 2,
        mode: "in-order",
        weekday: {},
      },
    },
  ]);
}

const stored = async (store: LocalStore) => (await store.list<Routine>("routine"))[0]!;

test("a pool routine goes with the plan and comes back with its parts and sport", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  await withRoutine(mine);
  const send = jest.spyOn(server, "savePreset");
  await sync(mine, server);
  await sync(mine, server);

  expect(() => workoutPresetCreateRequestSchema.parse(send.mock.calls[0]![1])).not.toThrow();
  expect(server.data.presets).toHaveLength(1);
  const [preset] = server.data.presets;
  expect(preset!.exercises.map((e) => [e.progression_mode, e.sets.length])).toEqual([
    ["manual", 1],
    ["manual", 4],
    ["manual", 3],
    ["manual", 2],
    ["manual", 1],
  ]);
  expect(preset!.exercises[0]!.sets[0]).toMatchObject({ distance: 0.2, rest_time: 30 });
  expect(server.data.plans[0]!.assignments![0]!.workout_preset_id).toBe(preset!.id);

  const other = await phone();
  await sync(other, server);
  const { place: _, ...sent } = routine;
  expect(await stored(other)).toMatchObject(sent);
  expect(await stored(other)).not.toHaveProperty("place");
});

test("a change on the web comes to the phone, and the place stays", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  await withRoutine(mine);
  await sync(mine, server);
  const sets = server.data.presets[0]!.exercises[1]!.sets;
  sets.splice(2);
  await sync(mine, server);

  const parts = routine.parts.map((p, i) => (i === 1 ? { ...p, repeats: 2 } : p));
  expect(await stored(mine)).toEqual({ ...routine, parts });
});

test("an edit of a pool routine changes its preset", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  await withRoutine(mine);
  await sync(mine, server);
  await mine.write([
    { kind: "routine", id: routine.id, value: { ...routine, parts: PARTS_SWUM.slice(0, 2) } },
  ]);
  await sync(mine, server);

  expect(server.data.presets).toHaveLength(1);
  expect(server.data.presets[0]!.exercises.map((e) => e.sets.length)).toEqual([1, 4]);
});

const SORE_ARM = {
  ...NO_BODY,
  injuries: [{ id: "i1", area: "shoulder", side: "right" }],
} as unknown as typeof NO_BODY;

test("a routine that waits for a healed arm still waits on a new phone", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  const speed = READY.find((ready) => ready.waits)!;
  await withRoutine(mine, readyRoutine(speed, 100, routine.id, "Water polo"));
  await sync(mine, server);
  // Renamed and saved again on the web, and sent again from here
  server.data.presets[0]!.name = "Fridays";
  await sync(mine, server);
  await mine.write([
    { kind: "routine", id: routine.id, value: { ...(await stored(mine)), name: "Fast" } },
  ]);
  await sync(mine, server);

  const lines = server.data.presets[0]!.description!.split("\n");
  expect(lines).toEqual([
    'Not while "Sprints" loads an injured shoulder or arm.',
    "Goal: speed.",
    `SparkyLifting ${routine.id}`,
  ]);
  const other = await phone();
  await sync(other, server);
  const back = (await stored(other)) as PoolRoutine;
  expect(waitText(back, SORE_ARM, null)).not.toBe("");
});

test("a throwing step whose repeats were changed on the web is no step anymore", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  const throws: PoolPart = {
    part: "easythrow",
    repeats: 2,
    reps: 5,
    restSeconds: 60,
    step: true,
  };
  await withRoutine(mine, { ...routine, parts: [PARTS_SWUM[0]!, throws] });
  await sync(mine, server);
  const sets = server.data.presets[0]!.exercises[1]!.sets;
  sets.forEach((set) => (set.reps = 20));
  await sync(mine, server);

  const changed = (await stored(mine)) as PoolRoutine;
  expect(changed.parts[1]).toMatchObject({ reps: 20 });
  expect(changed.parts[1]).not.toHaveProperty("step");
});

type WorkoutPresetOf = Parameters<typeof fromPoolPreset>[0];

test("the goal and the target of a speed routine go through a preset and back", () => {
  const target = { seconds: 27, part: "fast" as const, meters: 25, intensity: 100, pool: 25 };
  const fast = { part: "fast" as const, repeats: 2, meters: 25, intensity: 100 as const };
  const routine = {
    ...{ id: "g1", name: "Sprints", folder: null, sport: "swim" as const },
    ...{ goal: "speed" as const, parts: [{ ...fast, restSeconds: 60, target }] },
  };
  const sent = toPoolPreset(
    routine,
    (key) => key,
    null,
    (id) => id,
  );
  const preset = { ...sent, id: 1, user_id: "u" } as unknown as WorkoutPresetOf;
  const back = fromPoolPreset(preset, (id) => id, "g1", routine);
  expect(back).toMatchObject({ goal: "speed", parts: [{ target }] });
  const without = { ...preset, description: null };
  expect(fromPoolPreset(without, (id) => id, "g1", routine)).not.toHaveProperty("goal");
});

test("a target stays with a part whose intensity is the usual one of its stroke", () => {
  const target = { seconds: 20, part: "sprint" as const, meters: 25, intensity: 100, pool: 25 };
  const parts = [{ part: "sprint" as const, repeats: 2, meters: 25, restSeconds: 60, target }];
  const routine = {
    ...{ id: "g2", name: "Sprints", folder: null, sport: "polo" as const, parts },
    goal: "speed" as const,
  };
  const same = (key: string) => key;
  const sent = toPoolPreset(routine, same, null, same);
  const preset = { ...sent, id: 1, user_id: "u" } as unknown as WorkoutPresetOf;
  expect(fromPoolPreset(preset, same, "g2", routine)!.parts[0]).toMatchObject({ target });
});

const timed = (w: WorkoutRecord, seconds: number | undefined): WorkoutRecord => ({
  ...w,
  exercises: w.exercises.map(({ seconds: _, ...e }, i) =>
    i === 1 && seconds ? { ...e, seconds } : e,
  ),
});
const entryThere = (server: Server) => {
  const [sent] = server.data.workouts;
  return (sent!.type === "preset" ? sent!.exercises[1]! : null) as unknown as {
    notes?: string | null;
    duration_minutes: number;
  };
};

test("the time of a part comes to another phone, and text of the person beside it stays", async () => {
  const [mine, other, server] = [await phone(), await phone(), fakeServer()];
  await save(mine, timed(swim(1, "swim"), 330));
  server.loseNext("createWorkout");
  await expect(sync(mine, server)).rejects.toThrow();
  await sync(mine, server);
  expect(entryThere(server)).toMatchObject({ duration_minutes: 5.5 });
  await sync(other, server);
  const there = async () => (await only(other)).exercises.map((e) => e.seconds);
  expect(await there()).toEqual([undefined, 330, undefined, undefined]);

  // Written on the web, before and after ours
  entryThere(server).notes = `Cold $& water. ${entryThere(server).notes} Felt good.`;
  await save(other, timed(await only(other), 360));
  await sync(other, server);
  expect(entryThere(server)).toMatchObject({
    notes: "Cold $& water. Time of all sets 6:00 Felt good.",
    duration_minutes: 6,
  });

  await save(mine, { ...(await only(mine)), feel: "hard" });
  await sync(mine, server);
  expect((await only(mine)).exercises[1]!.seconds).toBe(360);

  await save(mine, timed(await only(mine), undefined));
  await sync(mine, server);
  expect(entryThere(server).notes).toBe("Cold $& water. Felt good.");
  expect((await only(mine)).exercises[1]!.seconds).toBeUndefined();
});

test("a time that is said after the first sync goes under what was written on the web", async () => {
  const [mine, server] = [await phone(), fakeServer()];
  const w = swim(1, "swim");
  await save(mine, w);
  await sync(mine, server);
  entryThere(server).notes = "With fins";
  await save(mine, timed(w, 300));
  await sync(mine, server);
  expect(entryThere(server).notes).toBe("With fins\nTime of all sets 5:00");
  expect((await only(mine)).exercises[1]!.seconds).toBe(300);
});

test("the time of the last one comes to another phone, and an edit there keeps a newer one", async () => {
  const [mine, other, server] = [await phone(), await phone(), fakeServer()];
  const w = swim(1, "swim");
  const withLast = (last: number): WorkoutRecord => ({
    ...w,
    exercises: w.exercises.map((e, i) => (i === 1 ? { ...e, last } : e)),
  });
  const hasOn = async (store: LocalStore, last: number) => {
    const there = (await only(store)).exercises[1]!;
    expect(there).toMatchObject({ last });
    expect(there).not.toHaveProperty("seconds");
    expect(there.sets.at(-1)!.seconds).toBeNull();
  };
  await save(mine, withLast(27));
  await sync(mine, server);
  await sync(other, server);
  await hasOn(other, 27);

  await save(mine, withLast(26));
  await sync(mine, server);
  await save(other, { ...(await only(other)), feel: "hard" });
  await sync(other, server);
  await hasOn(other, 26);
  expect(entryThere(server).notes ?? "").not.toContain("Time of all sets");
  const [sent] = server.data.workouts;
  const { sets } = (sent as Extract<typeof sent, { type: "preset" }>)!.exercises[1]!;
  expect(sets.at(-1)).toMatchObject({ duration: 26 });
});
