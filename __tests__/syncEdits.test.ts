import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { openStore } from "../src/services/store/openStore";
import type { Link, LocalStore } from "../src/services/store/storeTypes";
import { pushExercises } from "../src/sync/exercises";
import { fromSession } from "../src/sync/fromSession";
import { ApiError } from "../src/sync/http";
import type { PresetSessionResponse } from "../src/sync/serverTypes";
import type { SyncServer } from "../src/sync/syncTypes";
import { pushWorkouts } from "../src/sync/workouts";
import { allowMadeUpIds, fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

allowMadeUpIds();

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));

const ACCOUNT = "ann";
const BENCH = "barbell-bench-press";
const PLANK = "plank";
const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
  await linkExercise(BENCH, uuid(1));
  await linkExercise(PLANK, uuid(2));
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

const reps = (n: number) =>
  workout({ exercises: [exercise(1, BENCH, { sets: [set({ reps: n })] })] });

const linkExercise = (key: string, serverId: string) =>
  store.write(
    [],
    [
      {
        account: ACCOUNT,
        kind: "own-exercise",
        id: key,
        link: { serverId, state: "linked", sentChange: 0, revision: null, original: {} },
      },
    ],
  );

const save = (w: WorkoutRecord) => store.write([{ kind: "workout", id: w.id, value: w }]);
const remove = () => store.write([{ kind: "workout", id: uuid(200), value: null }]);
const push = (server: SyncServer) => pushWorkouts(store, server, ACCOUNT);
const linkOf = () => store.link(ACCOUNT, "workout", uuid(200));
const setLink = async (part: Partial<Link>) =>
  store.write(
    [],
    [{ account: ACCOUNT, kind: "workout", id: uuid(200), link: { ...(await linkOf())!, ...part } }],
  );
const stored = (server: ReturnType<typeof fakeServer>) =>
  server.data.workouts as PresetSessionResponse[];
const repsThere = (server: ReturnType<typeof fakeServer>) =>
  stored(server).map((w) => w.exercises.flatMap((e) => e.sets.map((s) => s.reps)));
const phoneReps = async () =>
  (await store.get<WorkoutRecord>("workout", uuid(200)))!.exercises[0]!.sets.map((s) => s.reps);

/** The workout is on the server and linked, and the list of requests is empty. */
async function sentOnce(w: WorkoutRecord = workout()) {
  await save(w);
  const server = fakeServer();
  await push(server);
  server.requests.length = 0;
  return server;
}

/** A second run says nothing. */
async function quiet(server: ReturnType<typeof fakeServer>) {
  server.requests.length = 0;
  await push(server);
  expect(server.requests).toEqual([]);
}

describe("deletes", () => {
  test("a create with a lost answer and then a delete sends one delete", async () => {
    await save(workout());
    const server = fakeServer();
    server.loseNext("createWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    await remove();
    server.requests.length = 0;

    await push(server);
    expect(server.requests).toEqual(["deleteWorkout"]);
    expect(stored(server)).toHaveLength(0);
    expect(await linkOf()).toBeNull();
    expect(await store.row("workout", uuid(200))).toMatchObject({ deleted: true });
    await quiet(server);
  });

  test("the link is `deleting` before the delete goes out", async () => {
    const server = await sentOnce();
    await remove();
    let during: unknown;
    const del = server.deleteWorkout;
    await push({
      ...server,
      deleteWorkout: async (id) => {
        during = await linkOf();
        return del(id);
      },
    });
    expect(during).toMatchObject({ state: "deleting", serverId: uuid(200) });
  });

  test("a delete and then Undo creates it again with the same id", async () => {
    const server = await sentOnce();
    await remove();
    await push(server);
    expect(stored(server)).toHaveLength(0);
    await save(workout());
    await push(server);
    expect(stored(server).map((w) => w.id)).toEqual([uuid(200)]);
    expect(await linkOf()).toMatchObject({ state: "linked", serverId: uuid(200) });
    await quiet(server);
  });

  test("a delete with a lost answer and then Undo gives one workout", async () => {
    const server = await sentOnce();
    await remove();
    server.loseNext("deleteWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    await save(workout());
    await push(server);
    expect(stored(server).map((w) => w.id)).toEqual([uuid(200)]);
    expect((await linkOf())?.state).toBe("linked");
  });

  test("a delete that never arrived and then Undo gives one workout", async () => {
    const server = await sentOnce();
    await remove();
    server.failNext("deleteWorkout", 500);
    await push(server);
    expect((await linkOf())?.state).toBe("deleting");
    await save(reps(12));
    await push(server);
    expect(repsThere(server)).toEqual([[12]]);
    expect((await linkOf())?.state).toBe("linked");
  });

  test("a delete with a lost answer is done at the 404 of the next run", async () => {
    const server = await sentOnce();
    await remove();
    server.loseNext("deleteWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    await push(server);
    expect(await linkOf()).toBeNull();
    await quiet(server);
  });

  test("a 401 ends the run, and the delete waits", async () => {
    const server = await sentOnce();
    await remove();
    server.failNext("deleteWorkout", 401);
    await expect(push(server)).rejects.toBeInstanceOf(ApiError);
    await push(server);
    expect(stored(server)).toHaveLength(0);
  });

  test("a workout that was never sent and is deleted makes no request", async () => {
    await save(workout());
    await remove();
    await quiet(fakeServer());
  });

  test("a `kept` one with a server id is deleted there", async () => {
    const server = await sentOnce();
    await setLink({ state: "kept" });
    await remove();
    await push(server);
    expect(stored(server)).toHaveLength(0);
    expect(await linkOf()).toBeNull();
  });

  test("one that lost all its sets while `sending` is deleted on the server", async () => {
    await save(workout());
    const server = fakeServer();
    server.loseNext("createWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    await save(workout({ exercises: [exercise(1, BENCH, { sets: [] })] }));
    await push(server);
    expect(stored(server)).toHaveLength(0);
    expect(await linkOf()).toBeNull();
    await quiet(server);
  });

  const single = () => ({
    type: "individual" as const,
    id: uuid(200),
  });
  async function imported() {
    await save(workout({ exercises: [exercise(100, BENCH)] }));
    const server = fakeServer();
    server.data.workouts.push(single() as (typeof server.data.workouts)[number]);
    await store.write(
      [],
      [
        {
          account: ACCOUNT,
          kind: "workout",
          id: uuid(200),
          link: {
            serverId: uuid(200),
            state: "linked",
            sentChange: 1,
            revision: null,
            original: { entry: true },
          },
        },
      ],
    );
    return server;
  }

  test("`{ entry: true }` is deleted with deleteEntry", async () => {
    const server = await imported();
    await remove();
    await push(server);
    expect(server.requests).toEqual(["deleteEntry"]);
    expect(server.data.workouts).toHaveLength(0);
    expect(await linkOf()).toBeNull();
  });

  test("an edit of `{ entry: true }` isn't sent, and a delete still uses deleteEntry", async () => {
    const server = await imported();
    await save(reps(12));
    await push(server);
    expect(server.requests).toEqual([]);
    expect(await linkOf()).toMatchObject({ state: "kept", sentChange: 2 });
    await remove();
    await push(server);
    expect(server.requests).toEqual(["deleteEntry"]);
  });

  test("an entry whose delete never arrived, and then Undo, is there once", async () => {
    const server = await imported();
    await remove();
    server.failNext("deleteEntry", 500);
    await push(server);
    await save(workout());
    await push(server);
    expect(server.data.workouts).toHaveLength(1);
    expect(server.data.workouts[0]).toMatchObject({ type: "preset", id: uuid(200) });
  });
});

describe("edits", () => {
  test("an edit has our fields and ids and the saved revision", async () => {
    const server = await sentOnce();
    const next = workout({
      name: "Legs",
      date: "2026-12-02",
      finishedAt: at(90),
      exercises: [exercise(1, BENCH, { sets: [set({ reps: 12 })] }), exercise(2, PLANK)],
    });
    await save(next);
    const update = jest.spyOn(server, "updateWorkout");
    await push(server);
    expect(update.mock.calls).toEqual([
      [
        uuid(200),
        {
          name: "Legs",
          entry_date: "2026-12-02",
          finished_at: at(90),
          revision: 1,
          exercises: [
            expect.objectContaining({ id: uuid(101), exercise_id: uuid(1) }),
            expect.objectContaining({ id: uuid(102), exercise_id: uuid(2) }),
          ],
        },
      ],
    ]);
    expect(repsThere(server)).toEqual([[12, 10]]);
    expect(await linkOf()).toEqual({
      serverId: uuid(200),
      state: "linked",
      sentChange: 2,
      revision: 2,
      original: expect.objectContaining({ source: "manual" }),
    });
    await quiet(server);
  });

  test("a set changed while the create runs is sent by the next run", async () => {
    await save(workout());
    const server = fakeServer();
    const create = server.createWorkout;
    await push({
      ...server,
      createWorkout: async (body) => {
        await save(reps(9));
        return create(body);
      },
    });
    await push(server);
    expect(repsThere(server)).toEqual([[9]]);
  });

  test("an edit with a lost answer arrives, and there is one workout", async () => {
    const server = await sentOnce();
    await save(reps(12));
    server.loseNext("updateWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    await push(server);
    expect(repsThere(server)).toEqual([[12]]);
    expect(await linkOf()).toMatchObject({ state: "linked", sentChange: 2, revision: 3 });
    await quiet(server);
  });

  test("a Hevy workout that gets a 409 becomes `kept`, and the phone keeps 12", async () => {
    const server = await sentOnce();
    stored(server)[0]!.source = "hevy";
    await setLink({ original: { source: "hevy" } });
    await save(reps(12));
    await push(server);
    expect(server.requests).toEqual(["updateWorkout"]);
    expect(await linkOf()).toMatchObject({ state: "kept", serverId: uuid(200), sentChange: 2 });
    expect(await phoneReps()).toEqual([12]);
    expect(repsThere(server)).toEqual([[10]]);
    await quiet(server);
  });

  test("a 409 for the revision reads the workout and sends our sets once", async () => {
    const server = await sentOnce();
    stored(server)[0]!.revision = 5;
    // A link from before it kept what both sides had
    await setLink({ original: { source: "manual" } });
    await save(reps(12));
    await push(server);
    expect(server.requests).toEqual(["updateWorkout", "getWorkout", "updateWorkout", "feedback"]);
    expect(repsThere(server)).toEqual([[12]]);
    expect(await linkOf()).toMatchObject({ state: "linked", revision: 6 });
  });

  test("a 404 on an edit gives `kept`", async () => {
    const server = await sentOnce();
    server.data.workouts.length = 0;
    await save(reps(12));
    await push(server);
    expect(await linkOf()).toMatchObject({ state: "kept", sentChange: 2 });
    expect(stored(server)).toHaveLength(0);
    await quiet(server);
  });

  test("a feel and a pain that are taken off are gone on the server", async () => {
    const hurt = exercise(1, BENCH, { pain: { after: 1, bar: [] } });
    const server = await sentOnce(workout({ feel: "hard", exercises: [hurt] }));
    await save(workout());
    await push(server);
    expect(server.data.feedback[uuid(200)]).toEqual({ session: null, exercises: [] });
  });

  test("an edit whose feedback fails is sent again", async () => {
    const server = await sentOnce();
    await save(workout({ feel: "hard" }));
    server.failNext("feedback", 500);
    await push(server);
    await push(server);
    expect(server.data.feedback[uuid(200)]?.session?.difficulty).toBe("too_hard");
    expect(stored(server)).toHaveLength(1);
  });

  test("an edit with an exercise that has no server id waits", async () => {
    const server = await sentOnce();
    await save(workout({ exercises: [exercise(1, BENCH), exercise(2, "assisted-pull-up")] }));
    await quiet(server);
    expect((await linkOf())?.state).toBe("linked");
  });

  test("an edit with an exercise that was gone before it came stays on the phone", async () => {
    const server = await sentOnce();
    await save(workout({ exercises: [exercise(1, BENCH), exercise(2, "gone:old press")] }));
    await quiet(server);
    expect((await linkOf())?.state).toBe("kept");
  });

  test("an edit that took every set sends nothing and keeps the workout there", async () => {
    const server = await sentOnce();
    await save(workout({ exercises: [exercise(1, BENCH, { sets: [] })] }));
    await quiet(server);
    expect(stored(server)).toHaveLength(1);
  });

  test("a Hevy workout that is deleted, not arrived, and Undone becomes `kept`", async () => {
    const server = await sentOnce();
    stored(server)[0]!.source = "hevy";
    await setLink({ original: { source: "hevy" } });
    await remove();
    server.failNext("deleteWorkout", 500);
    await push(server);
    await save(reps(12));
    await push(server);
    expect(await linkOf()).toMatchObject({ state: "kept", serverId: uuid(200) });
    expect(repsThere(server)).toEqual([[10]]);
    await quiet(server);
  });
});

describe("an exercise that was deleted on the server", () => {
  /** As SparkyFitness: a 404 for an exercise that it doesn't have. */
  function strict(): ReturnType<typeof fakeServer> {
    const server = fakeServer();
    const check = (exercises: { exercise_id?: string | null }[] | undefined) => {
      const known = new Set(server.data.exercises.map((e) => e.id));
      if (exercises?.some((e) => !known.has(e.exercise_id!))) {
        throw new ApiError(404, '{"error":"Exercise not found."}');
      }
    };
    const { createWorkout, updateWorkout } = server;
    server.createWorkout = async (body) => {
      check(body.exercises);
      return createWorkout(body);
    };
    server.updateWorkout = async (id, body) => {
      check(body.exercises);
      return updateWorkout(id, body);
    };
    return server;
  }
  const sync = async (server: SyncServer) => {
    await pushExercises(store, server, ACCOUNT);
    await push(server);
  };

  test("a new workout reaches the server with the next run", async () => {
    await save(workout());
    const server = strict();
    await sync(server);
    expect(await store.link(ACCOUNT, "own-exercise", BENCH)).toBeNull();
    await sync(server);
    expect(repsThere(server)).toEqual([[10]]);
    expect(stored(server)[0]!.exercises[0]!.exercise_id).toBe(server.data.exercises[0]!.id);
    expect((await linkOf())?.state).toBe("linked");
  });

  test("an edit reaches the server with the next run", async () => {
    await store.write([], [{ account: ACCOUNT, kind: "own-exercise", id: BENCH, link: null }]);
    const server = strict();
    await save(workout());
    await sync(server);
    server.data.exercises.length = 0;
    await save(reps(12));
    await sync(server);
    expect((await linkOf())?.state).toBe("linked");
    await sync(server);
    expect(repsThere(server)).toEqual([[12]]);
    expect(await linkOf()).toMatchObject({ state: "linked", sentChange: 2 });
  });
});

describe("a workout that this app didn't make", () => {
  const theirs = (n: number, part: Partial<DoneExercise> = {}) =>
    exercise(n, BENCH, { asked: null, ...part });
  const done = (n: number, minute: number) => set({ reps: n, completedAt: at(minute) });
  const serverSet = (n: number, reps: number, part: object = {}) => ({
    id: 500 + n,
    set_number: n,
    set_type: "normal",
    reps,
    weight: 40,
    duration: null,
    distance: null,
    rest_time: null,
    rpe: null,
    rir: null,
    completed_at: null as string | null,
    ...part,
  });
  const entry = (n: number, sets: object[], part: object = {}) => ({
    id: uuid(100 + n),
    exercise_id: uuid(1),
    duration_minutes: 7,
    superset_group: null,
    exercise_snapshot: null,
    sets,
    ...part,
  });
  const record = () => workout({ exercises: [theirs(1, { sets: [done(10, 2), done(8, 4)] })] });

  /** As after an import: the server has a note, an open set and an open exercise more. */
  async function imported(state: "linked" | "deleting" = "linked") {
    await save(record());
    const server = fakeServer();
    server.data.workouts.push({
      type: "preset",
      id: uuid(200),
      entry_date: "2026-12-01",
      workout_preset_id: null,
      name: "Monday",
      description: null,
      notes: null,
      source: "manual",
      status: "partial",
      finished_at: at(60),
      revision: 4,
      total_duration_minutes: 14,
      exercises: [
        entry(
          1,
          [
            serverSet(1, 10, { completed_at: at(2), notes: "slow", is_pr: true }),
            serverSet(2, 8, { completed_at: at(4) }),
            serverSet(3, 6),
          ],
          { notes: "elbow in", calories_burned: 55 },
        ),
        entry(2, [serverSet(1, 5)], { notes: "later" }),
      ],
    } as unknown as (typeof server.data.workouts)[number]);
    server.data.feedback[uuid(200)] = {
      session: { difficulty: null, pain: false },
      exercises: [
        { exercise_entry_id: uuid(101), difficulty: "too_hard", pain: false },
        { exercise_entry_id: uuid(102), difficulty: null, pain: true, pain_note: "wrist" },
      ],
    };
    await store.write(
      [],
      [
        {
          account: ACCOUNT,
          kind: "workout",
          id: uuid(200),
          link: {
            serverId: uuid(200),
            state,
            sentChange: 0,
            revision: 4,
            original: { source: "manual" },
          },
        },
      ],
    );
    return server;
  }
  const change = (sets: DoneSet[]) => save(workout({ exercises: [theirs(1, { sets })] }));
  const there = (server: ReturnType<typeof fakeServer>) =>
    stored(server)[0]!.exercises as unknown as {
      id: string;
      notes?: string;
      duration_minutes: number;
      calories_burned?: number;
      sets: { reps: number; notes?: string; is_pr?: boolean }[];
    }[];

  test("an edit keeps the notes, the open sets and the open exercises", async () => {
    const server = await imported();
    await change([done(12, 2), done(8, 4)]);
    await push(server);
    expect(there(server).map((e) => e.sets.map((s) => s.reps))).toEqual([[12, 8, 6], [5]]);
    expect(there(server).map((e) => e.notes)).toEqual(["elbow in", "later"]);
    expect(there(server)[0]).toMatchObject({ duration_minutes: 7, calories_burned: 55 });
    expect(there(server)[0]!.sets[0]).toMatchObject({ notes: "slow", is_pr: true });
    expect(server.data.feedback[uuid(200)]!.exercises).toEqual([
      { exercise_entry_id: uuid(101), difficulty: "too_hard", pain: false },
      { exercise_entry_id: uuid(102), difficulty: null, pain: true, pain_note: "wrist" },
    ]);
    expect((await linkOf())?.state).toBe("linked");
    await quiet(server);
  });

  test("a set that was removed on the phone stays removed", async () => {
    const server = await imported();
    await change([done(8, 4)]);
    await push(server);
    await change([done(9, 4)]);
    await push(server);
    expect(there(server).map((e) => e.sets.map((s) => s.reps))).toEqual([[9, 6], [5]]);
  });

  test("an exercise that was removed on the phone stays removed", async () => {
    const server = await imported();
    await save(workout({ exercises: [exercise(3, PLANK, { asked: null, sets: [done(1, 9)] })] }));
    await push(server);
    expect(there(server).map((e) => e.id)).toEqual([uuid(103), uuid(102)]);
  });

  test("an edit whose answer was lost doubles nothing", async () => {
    const server = await imported();
    await change([done(12, 2), done(8, 4)]);
    server.loseNext("updateWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    await push(server);
    expect(there(server).map((e) => e.sets.map((s) => s.reps))).toEqual([[12, 8, 6], [5]]);
  });

  test("a delete that never arrived and then Undo keeps them too", async () => {
    const server = await imported("deleting");
    await change([done(12, 2), done(8, 4)]);
    await push(server);
    expect(there(server).map((e) => e.sets.map((s) => s.reps))).toEqual([[12, 8, 6], [5]]);
    expect(there(server).map((e) => e.notes)).toEqual(["elbow in", "later"]);
    expect(server.data.feedback[uuid(200)]!.exercises).toHaveLength(2);
  });

  test("one with only a pain, deleted and Undone, is not deleted by the next run", async () => {
    const server = await imported("deleting");
    await save(workout({ exercises: [theirs(2, { sets: [], pain: { after: 0, bar: [] } })] }));
    await push(server);
    expect(stored(server)).toHaveLength(1);
  });
});

test("a workout comes back from the server with the same sets", async () => {
  const sets = [
    set({ kg: 20, warmup: true, completedAt: at(2) }),
    set({ restSeconds: 90, rir: 2, rpe: 8, startedAt: at(3), completedAt: at(4) }),
    set({ kg: 30, reps: 8, setType: "drop", completedAt: at(10) }),
    set({ kg: 0, reps: null, seconds: 30, meters: 40, completedAt: at(12) }),
  ];
  const server = await sentOnce(workout({ exercises: [exercise(1, BENCH, { sets })] }));
  const back = fromSession(
    stored(server)[0]!,
    null,
    () => BENCH,
    () => null,
  ) as WorkoutRecord;
  expect(back.exercises[0]!.sets).toEqual(
    sets.map((s) => ({
      ...s,
      setType: s.setType ?? expect.stringMatching(s.warmup ? /^warmup$/ : /^normal$/),
    })),
  );
});
