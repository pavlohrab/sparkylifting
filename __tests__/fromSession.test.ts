import type { ServerExercise } from "../src/core/match";
import type { OwnExercise } from "../src/core/routineTypes";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { bringExercises, exerciseIds, pushExercises } from "../src/sync/exercises";
import { fromSession } from "../src/sync/fromSession";
import { exerciseSessionResponseSchema } from "../src/sync/serverTypes";
import type {
  ExerciseSessionResponse,
  WorkoutSessionFeedbackResponse,
} from "../src/sync/serverTypes";
import { allowMadeUpIds, fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

allowMadeUpIds();

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const ACCOUNT = "ann";
const BENCH = "barbell-bench-press";

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

const onServer = (id: string, name: string, part: Partial<ServerExercise> = {}) => ({
  id,
  name,
  source: "Hevy",
  source_id: null,
  category: null,
  modality: null,
  health_activity_type: null,
  equipment: [],
  primary_muscles: [],
  secondary_muscles: [],
  instructions: [],
  ...part,
});

const bring = (...server: ServerExercise[]) => bringExercises(store, ACCOUNT, server);
const keyOf = async (serverId: string) => (await exerciseIds(store, ACCOUNT)).keyOf(serverId);
const owns = () => store.list<OwnExercise>("own-exercise");
const own = (id: string, name: string): OwnExercise => ({
  id,
  name,
  muscles: null,
  equipment: [],
  metric: "reps",
});

describe("bringExercises", () => {
  test("Hevy's bench press gets the key of ours, without a row", async () => {
    await bring(onServer("s1", "Bench Press (Barbell)"));
    expect(await keyOf("s1")).toBe(BENCH);
    expect(await owns()).toEqual([]);
    expect((await exerciseIds(store, ACCOUNT)).serverIdOf(BENCH)).toBe("s1");
  });

  test("an unknown one becomes one own exercise, also after a second call", async () => {
    const theirs = onServer("s2", "Garden Lift", { modality: "reps_only" });
    await bring(theirs);
    const key = await keyOf("s2");
    await bring(theirs);
    expect(await owns()).toEqual([
      { id: key, name: "Garden Lift", muscles: null, equipment: [], metric: "reps" },
    ]);
    expect(await keyOf("s2")).toBe(key);
  });

  test("the same one twice in one call is one", async () => {
    const theirs = onServer("s2", "Garden Lift");
    await bring(theirs, theirs);
    expect(await owns()).toHaveLength(1);
  });

  test("two of the server that are one of ours have one key", async () => {
    await bring(onServer("s1", "Bench Press (Barbell)"));
    await bring(onServer("s3", "Barbell Bench Press"));
    await bring(onServer("s3", "Barbell Bench Press"));
    expect([await keyOf("s1"), await keyOf("s3")]).toEqual([BENCH, BENCH]);
    expect((await exerciseIds(store, ACCOUNT)).serverIdOf(BENCH)).toBe("s1");
    expect(await owns()).toEqual([]);
    expect((await store.links()).map((l) => l.link?.serverId).sort()).toEqual(["s1", "s3"]);
  });

  test("two unknown ones with one name are one own exercise", async () => {
    await bring(onServer("s2", "Garden Lift"), onServer("s4", "Garden Lift"));
    expect(await owns()).toHaveLength(1);
    expect(await keyOf("s4")).toBe(await keyOf("s2"));
  });

  test("an own exercise of the phone isn't made a second time", async () => {
    await store.write([{ kind: "own-exercise", id: "o1", value: own("o1", "Garden Lift") }]);
    await bring(onServer("s2", "Garden Lift"));
    expect(await keyOf("s2")).toBe("o1");
    expect(await owns()).toHaveLength(1);
  });

  test("one that we made for an own exercise is that one, also with a catalog name", async () => {
    await store.write([{ kind: "own-exercise", id: "o1", value: own("o1", "Bench Press") }]);
    await bring(
      onServer("s5", "Barbell Bench Press", { source: "sparkylifting", source_id: "o1" }),
    );
    expect(await keyOf("s5")).toBe("o1");
  });

  test("a lost answer of a create is found again, and nothing is sent twice", async () => {
    await store.write([{ kind: "own-exercise", id: "o1", value: own("o1", "Garden Lift") }]);
    await store.write(
      [],
      [
        {
          account: ACCOUNT,
          kind: "own-exercise",
          id: "o1",
          link: { serverId: null, state: "sending", sentChange: 0, revision: null, original: null },
        },
      ],
    );
    await bring(onServer("s6", "Garden Lift", { source: "sparkylifting", source_id: "o1" }));
    expect(await keyOf("s6")).toBe("o1");
    expect(await owns()).toHaveLength(1);
    const server = fakeServer();
    await pushExercises(store, server, ACCOUNT);
    expect(server.requests).toEqual([]);
  });

  test("a link that can't be read isn't written over, and its exercise isn't made again", async () => {
    await bring(onServer("s2", "Garden Lift"));
    db.exec("UPDATE store_links SET original = 'no json'");
    await bring(onServer("s2", "Garden Lift"));
    expect(await owns()).toHaveLength(1);
    expect(await store.unreadable(["own-exercise"])).toHaveLength(1);
  });
});

// Three working sets of 60 kg, made-up times
const set = (n: number, part: Record<string, unknown> = {}) => ({
  id: n,
  set_number: n,
  set_type: null,
  reps: 8,
  weight: 60,
  duration: null,
  rest_time: 120,
  rpe: null,
  completed_at: `2026-12-01T10:0${n}:00.000Z`,
  ...part,
});

const entry = (part: Record<string, unknown> = {}) => ({
  id: "e1",
  exercise_id: "s1",
  duration_minutes: 10,
  superset_group: null,
  sets: [set(1), set(2), set(3)],
  exercise_snapshot: { name: "Bench Press (Barbell)" },
  ...part,
});

const workout = (part: Record<string, unknown> = {}): ExerciseSessionResponse =>
  exerciseSessionResponseSchema.parse({
    type: "preset",
    id: "w1",
    entry_date: "2026-12-01",
    workout_preset_id: 7,
    name: "Monday",
    description: null,
    notes: null,
    source: "sparky",
    created_at: "2026-12-01T09:00:00.000Z",
    status: "completed",
    finished_at: "2026-12-01T11:00:00.000Z",
    total_duration_minutes: 45,
    exercises: [entry()],
    ...part,
  });

const single = (part: Record<string, unknown> = {}): ExerciseSessionResponse =>
  exerciseSessionResponseSchema.parse({
    type: "individual",
    ...entry(),
    id: "i1",
    name: "Bench Press (Barbell)",
    entry_date: "2026-12-01",
    source: "Hevy",
    ...part,
  });

const felt = (
  session: WorkoutSessionFeedbackResponse["session"],
  exercises: WorkoutSessionFeedbackResponse["exercises"] = [],
): WorkoutSessionFeedbackResponse => ({
  exercise_preset_entry_id: "w1",
  session,
  exercises,
});

const KEYS: Record<string, string> = { s1: BENCH };
const read = (s: ExerciseSessionResponse, f: WorkoutSessionFeedbackResponse | null = null) =>
  fromSession(
    s,
    f,
    (id) => KEYS[id] ?? null,
    (id) => (id === "7" ? "r1" : null),
  );
const done = (s: ExerciseSessionResponse, f: WorkoutSessionFeedbackResponse | null = null) => {
  const record = read(s, f);
  if (record === null || record === "later") throw new Error(`No workout: ${record}`);
  return record;
};

const doneSet = (n: number) => ({
  kg: 60,
  reps: 8,
  seconds: null,
  meters: null,
  warmup: false,
  setType: null,
  restSeconds: 120,
  rir: null,
  rpe: null,
  startedAt: null,
  completedAt: `2026-12-01T10:0${n}:00.000Z`,
});

describe("fromSession", () => {
  test("a finished workout comes in whole", () => {
    expect(read(workout())).toEqual({
      id: "w1",
      date: "2026-12-01",
      startedAt: "2026-12-01T10:01:00.000Z",
      finishedAt: "2026-12-01T11:00:00.000Z",
      name: "Monday",
      sport: "lift",
      routineId: "r1",
      feel: null,
      pain: false,
      exercises: [
        {
          entryId: "e1",
          key: BENCH,
          name: "Bench Press (Barbell)",
          supersetGroup: null,
          pain: null,
          state: null,
          program: false,
          planned: 3,
          asked: null,
          full: null,
          sets: [doneSet(1), doneSet(2), doneSet(3)],
        },
      ],
    });
  });

  test.each(["planned", "in_progress"])("%s comes later", (status) => {
    expect(read(workout({ status, finished_at: null }))).toBe("later");
  });

  test("an import without finished_at but completed comes in, with all its sets", () => {
    const sets = [set(1, { completed_at: null }), set(2, { completed_at: null })];
    const record = done(workout({ finished_at: null, exercises: [entry({ sets })] }));
    expect(record.exercises[0]!.sets).toHaveLength(2);
    // 09:00 and 45 minutes
    expect(record).toMatchObject({
      startedAt: "2026-12-01T09:00:00.000Z",
      finishedAt: "2026-12-01T09:45:00.000Z",
    });
  });

  test("without finished_at the last set ends it", () => {
    expect(done(workout({ finished_at: null })).finishedAt).toBe("2026-12-01T10:03:00.000Z");
  });

  test("without any time both are noon of the day", () => {
    const sets = [set(1, { completed_at: null })];
    const record = done(
      workout({ created_at: null, finished_at: null, exercises: [entry({ sets })] }),
    );
    const noon = new Date(2026, 11, 1, 12).toISOString();
    expect([record.startedAt, record.finishedAt]).toEqual([noon, noon]);
  });

  test("a set that wasn't done in a partly done workout stays out", () => {
    const sets = [set(1), set(2), set(3, { completed_at: null, weight: 100 })];
    const skipped = entry({ id: "e2", sets: [set(4, { completed_at: null })] });
    const record = done(workout({ status: "partial", exercises: [entry({ sets }), skipped] }));
    expect(record.exercises.map((e) => [e.entryId, e.sets.length, e.planned])).toEqual([
      ["e1", 2, 2],
    ]);
  });

  test("an individual entry with 3 sets is a workout with one exercise", () => {
    const record = done(single());
    expect(record).toMatchObject({ id: "i1", name: "Bench Press (Barbell)", routineId: null });
    expect(record.exercises.map((e) => [e.entryId, e.key, e.sets.length])).toEqual([
      ["i1", BENCH, 3],
    ]);
  });

  test("without any set there is nothing to show", () => {
    expect(read(single({ sets: [] }))).toBeNull();
    expect(read(workout({ exercises: [entry({ sets: [] })] }))).toBeNull();
    expect(read(workout({ exercises: [] }))).toBeNull();
  });

  const pain = { exercise_entry_id: "e1", difficulty: null, pain: true };

  test("too_hard and pain are hard and a pain after 3 sets", () => {
    const record = done(workout(), felt({ difficulty: "too_hard", pain: false }, [pain]));
    expect(record.feel).toBe("hard");
    expect(record.exercises[0]!.pain).toEqual({ after: 3, bar: [] });
    expect(record.pain).toBe(false);
  });

  test.each([
    ["too_easy", "easy"],
    ["just_right", "ok"],
  ] as const)("%s is %s", (difficulty, feel) => {
    expect(done(workout(), felt({ difficulty, pain: false })).feel).toBe(feel);
  });

  test("too hard for one exercise is hard when the workout has no answer", () => {
    const hard = { exercise_entry_id: "e1", difficulty: "too_hard" as const, pain: false };
    expect(done(workout(), felt(null, [hard])).feel).toBe("hard");
  });

  test("warm-ups don't count for the pain, and drop sets do, as at a finish here", () => {
    const sets = [
      set(1, { set_type: "Warm-up", weight: 20 }),
      set(2),
      set(3),
      set(4, { set_type: "Drop Set", weight: 40 }),
    ];
    const record = done(workout({ exercises: [entry({ sets })] }), felt(null, [pain]));
    expect(record.exercises[0]!.pain).toEqual({ after: 3, bar: [] });
    expect(record.exercises[0]!.sets.map((s) => [s.warmup, s.setType, s.kg])).toEqual([
      [true, "Warm-up", 20],
      [false, null, 60],
      [false, null, 60],
      [false, "Drop Set", 40],
    ]);
  });

  test("an exercise that hurt before a set was done stays", () => {
    const hurt = entry({ id: "e2", sets: [] });
    const record = done(
      workout({ exercises: [entry(), hurt] }),
      felt(null, [{ exercise_entry_id: "e2", difficulty: null, pain: true }]),
    );
    expect(record.exercises[1]).toMatchObject({ pain: { after: 0, bar: [] }, sets: [] });
  });

  const hurtE2 = { exercise_entry_id: "e2", difficulty: null, pain: true };

  test("hurt before a set was checked off, the sets that were asked for come with the pain", () => {
    const open = { completed_at: null };
    const sets = [set(4, { ...open, set_type: "Warm-up", weight: 20 }), set(5, open), set(6, open)];
    const record = done(
      workout({ exercises: [entry(), entry({ id: "e2", sets })] }),
      felt(null, [hurtE2]),
    );
    const asked = { kg: 60, reps: 8, seconds: null };
    expect(record.exercises[1]).toMatchObject({
      pain: { after: 0, bar: [asked, asked] },
      sets: [],
    });
  });

  test("a pain in a workout without any set isn't lost", () => {
    const hurt = entry({ id: "e2", sets: [] });
    const record = done(workout({ exercises: [hurt] }), felt(null, [hurtE2]));
    expect(record.exercises.map((e) => [e.entryId, e.pain])).toEqual([
      ["e2", { after: 0, bar: [] }],
    ]);
  });

  test("a pain of a workout without any set keeps its exercises", () => {
    const hurt = felt({ difficulty: null, pain: true });
    const record = done(workout({ exercises: [entry({ sets: [] })] }), hurt);
    expect(record).toMatchObject({ pain: true, exercises: [{ pain: null, sets: [] }] });
  });

  test("with a pain of the workout, an exercise without sets stays", () => {
    const skipped = entry({ id: "e2", sets: [] });
    const hurt = felt({ difficulty: null, pain: true });
    const record = done(workout({ exercises: [entry(), skipped] }), hurt);
    expect(record.exercises.map((e) => [e.entryId, e.sets.length])).toEqual([
      ["e1", 3],
      ["e2", 0],
    ]);
  });

  test("pain of the workout, or of an entry that isn't there, isn't lost", () => {
    expect(done(workout(), felt({ difficulty: null, pain: true })).pain).toBe(true);
    const gone = { exercise_entry_id: "e9", difficulty: null, pain: true };
    expect(done(workout(), felt(null, [gone])).pain).toBe(true);
    // The pain of an exercise names it, so the workout has none without a name
    expect(done(workout(), felt({ difficulty: null, pain: true }, [pain])).pain).toBe(false);
  });

  test("a deleted exercise keeps its name", () => {
    for (const exercise_id of [null, "s9"]) {
      const exercises = [entry({ exercise_id, exercise_snapshot: { name: "Garden Lift" } })];
      expect(done(workout({ exercises })).exercises[0]).toMatchObject({
        key: "gone:garden lift",
        name: "Garden Lift",
      });
    }
  });

  test("1.5 km is 1500 meters, no weight is 0 kg and the seconds stay", () => {
    const sets = [set(1, { weight: null, reps: null, distance: 1.5, duration: 600 })];
    const [first] = done(workout({ exercises: [entry({ sets })] })).exercises[0]!.sets;
    expect(first).toMatchObject({ kg: 0, reps: null, meters: 1500, seconds: 600 });
  });

  test("a workout of the fake server comes back with the same sets", async () => {
    const server = fakeServer();
    await server.createWorkout({
      entry_date: "2026-12-01",
      name: "Monday",
      finished_at: "2026-12-01T11:00:00.000Z",
      exercises: [
        {
          exercise_id: "s1",
          sets: [
            { set_number: 1, weight: 62.5, reps: 5, completed_at: "2026-12-01T10:01:00.000Z" },
            { set_number: 2, weight: 60, reps: 6, completed_at: "2026-12-01T10:04:00.000Z" },
          ],
        },
      ],
    });
    const [session] = (await server.history(1)).sessions;
    const record = done(exerciseSessionResponseSchema.parse(session));
    expect(record.exercises[0]!.sets.map((s) => [s.kg, s.reps, s.completedAt])).toEqual([
      [62.5, 5, "2026-12-01T10:01:00.000Z"],
      [60, 6, "2026-12-01T10:04:00.000Z"],
    ]);
  });
});
