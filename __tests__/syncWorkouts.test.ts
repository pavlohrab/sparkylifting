import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createPresetSessionRequestSchema } from "../src/sync/serverTypes";
import type { PresetSessionResponse, WorkoutPreset } from "../src/sync/serverTypes";
import type { SyncServer } from "../src/sync/syncTypes";
import { pushWorkouts, toFeedback, toSession } from "../src/sync/workouts";
import { allowMadeUpIds, fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

allowMadeUpIds();

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const ACCOUNT = "ann";
const BENCH = "barbell-bench-press";
const PLANK = "plank";
const ASSISTED = "assisted-pull-up";
const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SERVER_ID: Record<string, string> = {
  [BENCH]: uuid(1),
  [PLANK]: uuid(2),
  [ASSISTED]: uuid(3),
};
const serverIdOf = (key: string) => SERVER_ID[key]!;

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

const at = (minutes: number) =>
  new Date(Date.UTC(2026, 11, 1, 10, 0, 0) + minutes * 60_000).toISOString();

const set = (part: Partial<DoneSet> = {}): DoneSet => ({
  kg: 40,
  reps: 10,
  seconds: null,
  warmup: false,
  meters: null,
  setType: null,
  restSeconds: null,
  rir: null,
  rpe: null,
  startedAt: null,
  completedAt: null,
  ...part,
});

const exercise = (n: number, key: string, part: Partial<DoneExercise> = {}): DoneExercise => ({
  entryId: uuid(100 + n),
  key,
  name: key,
  supersetGroup: null,
  pain: null,
  state: null as unknown as DoneExercise["state"],
  program: false,
  planned: 3,
  asked: [],
  full: null,
  sets: [set()],
  ...part,
});

const workout = (part: Partial<WorkoutRecord> = {}): WorkoutRecord => ({
  id: uuid(200),
  date: "2026-12-01",
  startedAt: at(0),
  finishedAt: at(60),
  name: "Monday",
  sport: "lift",
  routineId: null,
  feel: null,
  pain: false,
  exercises: [exercise(1, BENCH)],
  ...part,
});

const PAIN = { after: 1, bar: [] };

describe("toSession", () => {
  const whole = workout({
    exercises: [
      exercise(1, BENCH, {
        supersetGroup: 1,
        sets: [
          set({ kg: 20, warmup: true, completedAt: at(2) }),
          set({
            restSeconds: 90,
            rir: 2,
            rpe: 8,
            startedAt: at(3),
            completedAt: at(4),
          }),
          set({ reps: 9, completedAt: at(6) }),
          set({ reps: 9, completedAt: at(8) }),
          set({ kg: 30, reps: 8, setType: "drop", completedAt: at(10) }),
        ],
      }),
      exercise(2, PLANK, {
        sets: [set({ kg: 0, reps: null, seconds: 30, completedAt: at(25) })],
      }),
    ],
  });
  const sent = (part: object) => ({
    weight: 40,
    reps: 10,
    duration: null,
    distance: null,
    rest_time: null,
    rir: null,
    rpe: null,
    started_at: null,
    ...part,
  });

  test("gives the values of the table, which the server takes", () => {
    const body = toSession(whole, serverIdOf, "7");
    expect(body).toEqual({
      id: uuid(200),
      entry_date: "2026-12-01",
      name: "Monday",
      finished_at: at(60),
      source: "manual",
      workout_preset_id: 7,
      exercises: [
        {
          id: uuid(101),
          exercise_id: uuid(1),
          sort_order: 0,
          superset_group: 1,
          duration_minutes: 10,
          sets: [
            sent({ set_number: 1, set_type: "warmup", weight: 20, completed_at: at(2) }),
            sent({
              set_number: 2,
              set_type: "normal",
              rest_time: 90,
              rir: 2,
              rpe: 8,
              started_at: at(3),
              completed_at: at(4),
            }),
            sent({ set_number: 3, set_type: "normal", reps: 9, completed_at: at(6) }),
            sent({ set_number: 4, set_type: "normal", reps: 9, completed_at: at(8) }),
            sent({ set_number: 5, set_type: "drop", weight: 30, reps: 8, completed_at: at(10) }),
          ],
        },
        {
          id: uuid(102),
          exercise_id: uuid(2),
          sort_order: 1,
          superset_group: null,
          duration_minutes: 15,
          sets: [
            sent({
              set_number: 1,
              set_type: "normal",
              weight: null,
              reps: null,
              duration: 30,
              completed_at: at(25),
            }),
          ],
        },
      ],
    });
    expect(createPresetSessionRequestSchema.safeParse(body).success).toBe(true);
  });

  test("names no preset without one", () => {
    expect(toSession(whole, serverIdOf, null).workout_preset_id).toBeNull();
  });

  test("gives no weight for a bodyweight set, and km for meters", () => {
    const body = toSession(
      workout({
        exercises: [exercise(1, BENCH, { sets: [set({ kg: 0, reps: 12, meters: 1500 })] })],
      }),
      serverIdOf,
      null,
    );
    expect(body.exercises![0]!.sets![0]).toMatchObject({ weight: null, reps: 12, distance: 1.5 });
  });

  test("sends the help of an assisted machine as its weight", () => {
    const body = toSession(
      workout({ exercises: [exercise(1, ASSISTED, { sets: [set({ kg: 30 })] })] }),
      serverIdOf,
      null,
    );
    expect(body.exercises![0]!.sets![0]!.weight).toBe(30);
  });

  test("gives 0 minutes without a time, and never less than 0", () => {
    const body = toSession(
      workout({
        exercises: [
          exercise(1, BENCH, { sets: [set({ completedAt: at(20) })] }),
          exercise(2, PLANK, { sets: [set({ completedAt: at(15) })] }),
          exercise(3, ASSISTED, { sets: [set()] }),
          exercise(4, BENCH, { sets: [set({ completedAt: at(40) })] }),
        ],
      }),
      serverIdOf,
      null,
    );
    expect(body.exercises!.map((e) => e.duration_minutes)).toEqual([20, 0, 0, 0]);
  });

  test("sends a painful exercise without a set, so that the server keeps its pain", () => {
    const hurt = workout({
      exercises: [exercise(1, BENCH, { sets: [], pain: PAIN }), exercise(2, PLANK, { pain: PAIN })],
    });
    const body = toSession(hurt, serverIdOf, null);
    expect(body.exercises).toMatchObject([
      { exercise_id: uuid(1), sort_order: 0, sets: [] },
      { exercise_id: uuid(2), sort_order: 1 },
    ]);
    expect(toFeedback(hurt, [uuid(8), uuid(9)])).toEqual({
      session: null,
      exercises: [
        { exercise_entry_id: uuid(8), difficulty: null, pain: true },
        { exercise_entry_id: uuid(9), difficulty: null, pain: true },
      ],
    });
  });
});

describe("toFeedback", () => {
  test("is null without an answer and without a pain", () => {
    expect(toFeedback(workout(), [uuid(101)])).toBeNull();
  });

  test.each([
    ["easy", "too_easy"],
    ["ok", "just_right"],
    ["hard", "too_hard"],
  ] as const)("sends %s as %s", (feel, difficulty) => {
    expect(toFeedback(workout({ feel }), [uuid(101)])).toEqual({
      session: { difficulty, pain: false },
      exercises: [],
    });
  });

  test("sends a pain of the workout without a feel", () => {
    expect(toFeedback(workout({ pain: true }), [uuid(101)])).toEqual({
      session: { difficulty: null, pain: true },
      exercises: [],
    });
  });
});

async function linkExercises(...keys: string[]) {
  await store.write(
    [],
    keys.map((key) => ({
      account: ACCOUNT,
      kind: "own-exercise" as const,
      id: key,
      link: {
        serverId: serverIdOf(key),
        state: "linked" as const,
        sentChange: 0,
        revision: null,
        original: {},
      },
    })),
  );
}

const save = (w: WorkoutRecord) => store.write([{ kind: "workout", id: w.id, value: w }]);
const push = (server: SyncServer) => pushWorkouts(store, server, ACCOUNT);
const linkOf = (w: WorkoutRecord) => store.link(ACCOUNT, "workout", w.id);
const stored = (server: ReturnType<typeof fakeServer>) =>
  server.data.workouts as PresetSessionResponse[];
const count = (server: { requests: string[] }, name: keyof SyncServer) =>
  server.requests.filter((one) => one === name).length;

describe("pushWorkouts", () => {
  beforeEach(() => linkExercises(BENCH));

  test("sends three workouts, the oldest first, and links them", async () => {
    const third = workout({ id: uuid(201), date: "2026-12-03" });
    const second = workout({ id: uuid(202), startedAt: at(120) });
    const first = workout({ id: uuid(203), startedAt: at(0) });
    for (const w of [third, second, first]) await save(w);
    const server = fakeServer();

    expect(await push(server)).toEqual({ sent: 3 });
    expect(stored(server).map((w) => w.id)).toEqual([uuid(203), uuid(202), uuid(201)]);
    expect(await linkOf(first)).toEqual({
      serverId: first.id,
      state: "linked",
      sentChange: 1,
      revision: 1,
      original: expect.objectContaining({ source: "manual" }),
    });
    // Without an answer there is no feedback.
    expect(server.requests).toEqual(["createWorkout", "createWorkout", "createWorkout"]);

    server.requests.length = 0;
    expect(await push(server)).toEqual({ sent: 0 });
    expect(server.requests).toEqual([]);
  });

  test("the link is `sending`, with what the phone has, before the request goes out", async () => {
    await save(workout());
    const server = fakeServer();
    let during: unknown;
    const create = server.createWorkout;
    await push({
      ...server,
      createWorkout: async (body) => {
        during = await linkOf(workout());
        return create(body);
      },
    });
    expect(during).toEqual({
      serverId: uuid(200),
      state: "sending",
      sentChange: 1,
      revision: null,
      original: { source: "manual", base: expect.objectContaining({ name: "Monday" }) },
    });
  });

  test("a lost answer and a second run give one workout", async () => {
    await save(workout());
    const server = fakeServer();
    server.loseNext("createWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    expect((await linkOf(workout()))?.state).toBe("sending");

    expect(await push(server)).toEqual({ sent: 1 });
    expect(stored(server)).toHaveLength(1);
    expect(count(server, "updateWorkout")).toBe(0);
    expect((await linkOf(workout()))?.state).toBe("linked");
  });

  const change = async () =>
    save(workout({ exercises: [exercise(1, BENCH, { sets: [set({ reps: 9 })] })] }));

  test("a set changed while the create runs is on the server after the second run", async () => {
    await save(workout());
    const server = fakeServer();
    const create = server.createWorkout;
    server.loseNext("createWorkout");
    await expect(
      push({
        ...server,
        createWorkout: async (body) => {
          await change();
          return create(body);
        },
      }),
    ).rejects.toThrow("No answer");

    expect(await push(server)).toEqual({ sent: 1 });
    expect(stored(server)).toHaveLength(1);
    expect(stored(server)[0]!.exercises[0]!.sets.map((s) => s.reps)).toEqual([9]);
    expect(await linkOf(workout())).toMatchObject({
      state: "linked",
      sentChange: 2,
      revision: 2,
    });
  });

  test("a set changed while an answered create runs still waits", async () => {
    await save(workout());
    const server = fakeServer();
    const create = server.createWorkout;
    await push({
      ...server,
      createWorkout: async (body) => {
        await change();
        return create(body);
      },
    });
    expect(await store.waiting(ACCOUNT, "workout")).toMatchObject([
      { change: 2, link: { state: "linked", sentChange: 1 } },
    ]);
  });

  test("a lost answer of the update gives one update and one workout", async () => {
    await save(workout());
    const server = fakeServer();
    server.loseNext("createWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    await change();
    server.loseNext("updateWorkout");
    await expect(push(server)).rejects.toThrow("No answer");

    expect(await push(server)).toEqual({ sent: 1 });
    expect(count(server, "updateWorkout")).toBe(1);
    expect(stored(server)).toHaveLength(1);
    expect(stored(server)[0]!.exercises[0]!.sets.map((s) => s.reps)).toEqual([9]);
    expect((await linkOf(workout()))?.revision).toBe(2);
  });

  test("an update has the name, the day, the end, the exercises and the revision", async () => {
    await save(workout());
    const server = fakeServer();
    server.loseNext("createWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    const renamed = workout({ name: "Legs", date: "2026-12-02", finishedAt: at(90) });
    await save(renamed);
    const update = jest.spyOn(server, "updateWorkout");
    await push(server);
    expect(update.mock.calls).toEqual([
      [
        uuid(200),
        {
          name: "Legs",
          entry_date: "2026-12-02",
          finished_at: at(90),
          exercises: toSession(renamed, serverIdOf, null).exercises,
          revision: 1,
        },
      ],
    ]);
  });

  const values = { rir: 2, rpe: 8, restSeconds: 90, meters: 40 };
  const valued = (part: Partial<DoneSet> = {}, supersetGroup: number | null = 1) =>
    workout({
      exercises: [exercise(1, BENCH, { supersetGroup, sets: [set({ ...values, ...part })] })],
    });
  const changedBeforeRetry = async (next: WorkoutRecord) => {
    await save(valued());
    const server = fakeServer();
    server.loseNext("createWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    await save(next);
    await push(server);
    return server;
  };

  test.each([
    ["the RIR", valued({ rir: 1 })],
    ["the RPE", valued({ rpe: 9 })],
    ["the rest time", valued({ restSeconds: 120 })],
    ["4 meters", valued({ meters: 44 })],
    ["the superset", valued({}, null)],
  ])("a change of only %s before the retry reaches the server", async (_, next) => {
    const server = await changedBeforeRetry(next);
    const there = stored(server)[0]!.exercises[0]!;
    const sent = toSession(next, serverIdOf, null).exercises![0]!;
    expect(there.superset_group).toBe(sent.superset_group);
    expect(there.sets[0]).toMatchObject(sent.sets![0]!);
  });

  test("no update when nothing changed before the retry", async () => {
    const server = await changedBeforeRetry(valued());
    expect(count(server, "updateWorkout")).toBe(0);
  });

  const hard = () => workout({ feel: "hard", exercises: [exercise(1, BENCH, { pain: PAIN })] });
  const HARD = {
    session: { difficulty: "too_hard", pain: false },
    exercises: [{ exercise_entry_id: uuid(101), difficulty: null, pain: true }],
  };

  test("stopped before the feedback, the next run sends it, and there is one workout", async () => {
    await save(hard());
    const server = fakeServer();
    await expect(
      push({ ...server, feedback: () => Promise.reject(new Error("No answer")) }),
    ).rejects.toThrow("No answer");
    expect((await linkOf(hard()))?.state).toBe("sending");

    expect(await push(server)).toEqual({ sent: 1 });
    expect(server.data.feedback[uuid(200)]).toEqual(HARD);
    expect(stored(server)).toHaveLength(1);
    expect((await linkOf(hard()))?.state).toBe("linked");
  });

  test("the app stops at any write, and the next run makes no second workout", async () => {
    for (const stopAt of [1, 2]) {
      for (const isWritten of [false, true]) {
        const file = createRawTestDb();
        store = await openStore(file);
        await linkExercises(BENCH);
        await save(hard());
        const server = fakeServer();
        let writes = 0;
        const stopping: LocalStore = {
          ...store,
          write: async (...what) => {
            const stops = ++writes === stopAt;
            const done = !stops || isWritten ? await store.write(...what) : false;
            if (stops) throw new Error("Stopped");
            return done;
          },
        };
        await expect(pushWorkouts(stopping, server, ACCOUNT)).rejects.toThrow("Stopped");
        await push(server);
        expect(stored(server)).toHaveLength(1);
        expect(server.data.feedback[uuid(200)]).toEqual(HARD);
        expect((await linkOf(hard()))?.state).toBe("linked");
        file.close();
      }
    }
  });

  const preset: WorkoutPreset = {
    id: 7,
    user_id: "user",
    name: "Monday",
    description: null,
    is_public: false,
    workout_format: "standard",
    exercises: [],
  };
  const linkRoutine = (state: "linked" | "sending") =>
    store.write(
      [],
      [
        {
          account: ACCOUNT,
          kind: "routine",
          id: "r1",
          link: { serverId: "7", state, sentChange: 1, revision: null, original: null },
        },
      ],
    );

  test.each([
    ["linked", 7],
    ["sending", null],
  ] as const)("a routine that is %s gives the preset %s", async (state, id) => {
    await linkRoutine(state);
    await save(workout({ routineId: "r1" }));
    const server = fakeServer({ presets: [preset] });
    await push(server);
    expect(stored(server)[0]!.workout_preset_id).toBe(id);
  });

  test("a preset that is gone is left out", async () => {
    await linkRoutine("linked");
    await save(workout({ routineId: "r1" }));
    const server = fakeServer();
    expect(await push(server)).toEqual({ sent: 1 });
    expect(count(server, "createWorkout")).toBe(2);
    expect(stored(server)).toHaveLength(1);
    expect(stored(server)[0]!.workout_preset_id).toBeNull();
  });

  test("a 409 keeps it on the phone, and it isn't sent again", async () => {
    await save(workout());
    const server = fakeServer();
    server.failNext("createWorkout", 409);
    expect(await push(server)).toEqual({ sent: 0 });
    expect(await linkOf(workout())).toMatchObject({
      state: "kept",
      serverId: null,
      sentChange: 1,
      revision: null,
    });
    expect(await store.get("workout", uuid(200))).toEqual(workout());

    server.requests.length = 0;
    await push(server);
    expect(server.requests).toEqual([]);
  });

  test("one with an exercise that the server lacks waits, and the next one is sent", async () => {
    const waits = workout({
      id: uuid(201),
      exercises: [exercise(1, BENCH), exercise(2, PLANK)],
    });
    const next = workout({ id: uuid(202), date: "2026-12-02" });
    await save(waits);
    await save(next);
    const server = fakeServer();
    expect(await push(server)).toEqual({ sent: 1 });
    expect(stored(server).map((w) => w.id)).toEqual([uuid(202)]);
    expect(await linkOf(waits)).toBeNull();
  });

  test("an exercise that only hurt needs no server id", async () => {
    await save(workout({ exercises: [exercise(1, BENCH), exercise(2, PLANK, { sets: [] })] }));
    const server = fakeServer();
    expect(await push(server)).toEqual({ sent: 1 });
    expect(stored(server)[0]!.exercises).toHaveLength(1);
  });

  test("a workout without any set, and one of the pool, aren't sent", async () => {
    await save(workout({ id: uuid(201), exercises: [exercise(1, BENCH, { sets: [] })] }));
    await save(workout({ id: uuid(202), sport: "swim" }));
    const server = fakeServer();
    expect(await push(server)).toEqual({ sent: 0 });
    expect(server.requests).toEqual([]);
  });

  test("a tombstone that was never sent and a linked one without a change send nothing", async () => {
    await save(workout());
    const server = fakeServer();
    await push(server);
    await save(workout({ id: uuid(201) }));
    await store.write([{ kind: "workout", id: uuid(201), value: null }]);
    server.requests.length = 0;
    expect(await push(server)).toEqual({ sent: 0 });
    expect(server.requests).toEqual([]);
  });

  test("a workout whose delete was taken back is sent again", async () => {
    await save(workout());
    const deleting = {
      serverId: uuid(200),
      state: "deleting" as const,
      sentChange: 1,
      revision: 1,
      original: null,
    };
    await store.write([], [{ account: ACCOUNT, kind: "workout", id: uuid(200), link: deleting }]);
    const server = fakeServer();
    expect(await push(server)).toEqual({ sent: 1 });
    expect(stored(server)).toHaveLength(1);
  });

  test.each([400, 500])("after a %i for one workout the next one is sent", async (status) => {
    const first = workout({ id: uuid(201) });
    const next = workout({ id: uuid(202), date: "2026-12-02" });
    await save(first);
    await save(next);
    const server = fakeServer();
    server.failNext("createWorkout", status);
    expect(await push(server)).toEqual({ sent: 1 });
    expect(stored(server).map((w) => w.id)).toEqual([uuid(202)]);
    expect((await linkOf(first))?.state).toBe("sending");
    expect((await linkOf(next))?.state).toBe("linked");
  });

  test.each([401, 429])("a %i ends the run", async (status) => {
    const first = workout({ id: uuid(201) });
    const next = workout({ id: uuid(202), date: "2026-12-02" });
    await save(first);
    await save(next);
    const server = fakeServer();
    server.failNext("createWorkout", status);
    await expect(push(server)).rejects.toMatchObject({ statusCode: status });
    expect(server.requests).toEqual(["createWorkout"]);
    expect((await linkOf(first))?.state).toBe("sending");
    expect(await linkOf(next)).toBeNull();
  });
});
