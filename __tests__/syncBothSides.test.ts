import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { toServerExercise, type PresetSessionResponse } from "../src/sync/serverTypes";
import { NoAnswerError } from "../src/sync/http";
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
const push = (server: SyncServer) => pushWorkouts(store, server, ACCOUNT);
const stored = (server: ReturnType<typeof fakeServer>) =>
  server.data.workouts as PresetSessionResponse[];
type Server = ReturnType<typeof fakeServer>;
type ThereExercise = PresetSessionResponse["exercises"][number];
type ThereSet = ThereExercise["sets"][number];

const phone = async () => (await store.get<WorkoutRecord>("workout", uuid(200)))!;
const there = (server: Server) => stored(server)[0]!;
/** The sets as reps, for each exercise by its number. */
const shown = (list: { id: string; reps: (number | null)[] }[]) =>
  Object.fromEntries(list.map((e) => [Number(e.id.slice(-4)), e.reps]));
const onPhone = async () =>
  shown((await phone()).exercises.map((e) => ({ id: e.entryId, reps: e.sets.map((s) => s.reps) })));
const onServer = (server: Server) =>
  shown(there(server).exercises.map((e) => ({ id: e.id, reps: e.sets.map((s) => s.reps) })));

const sets = (...reps: number[]) => reps.map((n) => set({ reps: n, completedAt: at(n) }));
const two = (part: Partial<WorkoutRecord> = {}) =>
  workout({
    exercises: [exercise(1, BENCH, { sets: sets(10) }), exercise(2, PLANK, { sets: sets(20) })],
    ...part,
  });

/** A set as the web adds it, which checks nothing off. */
const webSet = (n: number, reps: number): ThereSet =>
  ({
    id: 900 + n,
    set_number: n,
    set_type: "normal",
    reps,
    weight: 40,
    duration: null,
    rest_time: null,
    rpe: null,
    completed_at: null,
  }) as ThereSet;

/** A change on the web, which counts the revision up. */
function onWeb(server: Server, change: (exercises: ThereExercise[]) => ThereExercise[]) {
  const w = there(server);
  w.exercises = change(w.exercises);
  w.revision = (w.revision ?? 0) + 1;
}
const webAdds = (server: Server, n: number, reps: number) =>
  onWeb(server, (all) =>
    all.map((e) =>
      e.id === uuid(100 + n) ? { ...e, sets: [...e.sets, webSet(e.sets.length + 1, reps)] } : e,
    ),
  );
const webExercise = (n: number, exerciseId: string, reps: number): ThereExercise => ({
  id: uuid(100 + n),
  exercise_id: exerciseId,
  duration_minutes: 0,
  superset_group: null,
  sets: [webSet(1, reps)],
  exercise_snapshot: null,
});

/** The phone corrects the sets of one exercise. */
async function correct(n: number, ...reps: number[]) {
  const w = await phone();
  await save({
    ...w,
    exercises: w.exercises.map((e) =>
      e.entryId === uuid(100 + n) ? { ...e, sets: sets(...reps) } : e,
    ),
  });
}
const without = async (n: number) => {
  const w = await phone();
  await save({ ...w, exercises: w.exercises.filter((e) => e.entryId !== uuid(100 + n)) });
};

async function sentOnce(w: WorkoutRecord = two()) {
  await save(w);
  const server = fakeServer();
  await push(server);
  return server;
}

/** Both have this, and there is nothing left to send. */
async function same(server: Server, expected: Record<number, number[]>) {
  expect(onServer(server)).toEqual(expected);
  expect(await onPhone()).toEqual(expected);
  server.requests.length = 0;
  await push(server);
  expect(server.requests).toEqual([]);
}

describe("changed on the phone and on the web", () => {
  test("a set added on the web stays beside a correction of another exercise", async () => {
    const server = await sentOnce();
    webAdds(server, 2, 21);
    await correct(1, 12);
    await push(server);
    await same(server, { 101: [12], 102: [20, 21] });
  });

  test("when both changed the same exercise, the phone wins", async () => {
    const server = await sentOnce();
    webAdds(server, 1, 11);
    await correct(1, 12);
    await push(server);
    await same(server, { 101: [12], 102: [20] });
  });

  test("an exercise that is new on the web stays, also one the phone doesn't know", async () => {
    const server = await sentOnce();
    server.data.exercises.push(
      toServerExercise({
        id: uuid(9),
        name: "Sled drag",
        source: "manual",
        source_id: null,
      } as never),
    );
    onWeb(server, (all) => [
      ...all,
      { ...webExercise(3, uuid(9), 5), exercise_snapshot: { name: "Sled drag" } as never },
    ]);
    await correct(1, 12);
    await push(server);
    await same(server, { 101: [12], 102: [20], 103: [5] });
    expect((await phone()).exercises[2]!.name).toBe("Sled drag");
  });

  test("one removed on the web and not changed on the phone is gone", async () => {
    const server = await sentOnce();
    onWeb(server, (all) => all.slice(0, 1));
    await correct(1, 12);
    await push(server);
    await same(server, { 101: [12] });
  });

  test("one removed on the phone and not changed on the web is gone", async () => {
    const server = await sentOnce();
    webAdds(server, 1, 11);
    await without(2);
    await push(server);
    await same(server, { 101: [10, 11] });
  });

  test("one removed on one side and changed on the other stays", async () => {
    const server = await sentOnce();
    webAdds(server, 2, 21);
    await without(2);
    onWeb(server, (all) => all.filter((e) => e.id !== uuid(101)));
    await correct(1, 12);
    await push(server);
    await same(server, { 101: [12], 102: [20, 21] });
  });

  test("a name changed on the web stays", async () => {
    const server = await sentOnce();
    there(server).name = "Web name";
    onWeb(server, (all) => all);
    await correct(1, 12);
    await push(server);
    expect(there(server).name).toBe("Web name");
    expect((await phone()).name).toBe("Web name");
  });

  test("a pain said on the web comes to the phone and stays on the server", async () => {
    const server = await sentOnce();
    server.data.feedback[uuid(200)] = {
      session: null,
      exercises: [{ exercise_entry_id: uuid(102), difficulty: null, pain: true }],
    };
    await correct(1, 12);
    await push(server);
    expect((await phone()).exercises[1]!.pain).not.toBeNull();
    expect(server.data.feedback[uuid(200)]!.exercises).toEqual([
      expect.objectContaining({ exercise_entry_id: uuid(102), pain: true }),
    ]);
  });

  test.each(["updateWorkout", "feedback"] as const)(
    "a lost answer of %s and a correction back keep the web's set",
    async (lost) => {
      const server = await sentOnce();
      webAdds(server, 2, 21);
      await correct(1, 12);
      server.loseNext(lost);
      await expect(push(server)).rejects.toThrow("No answer");
      await correct(1, 10);
      await push(server);
      await same(server, { 101: [10], 102: [20, 21] });
    },
  );

  test("a correction made while the workout is read is not written over", async () => {
    const server = await sentOnce();
    webAdds(server, 2, 21);
    await correct(1, 12);
    const read = server.getWorkout;
    await push({
      ...server,
      getWorkout: async (id) => {
        await correct(1, 13);
        return read(id);
      },
    });
    await push(server);
    await same(server, { 101: [13], 102: [20, 21] });
  });

  test("a create with a lost answer, then a set on the web, then a correction", async () => {
    await save(two());
    const server = fakeServer();
    server.loseNext("createWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    webAdds(server, 2, 21);
    await correct(1, 12);
    await push(server);
    await same(server, { 101: [12], 102: [20, 21] });
  });
});

describe("a pain without any set left", () => {
  const hurt = { after: 1, bar: [] };

  test("the exercise stays on the server with its pain and without sets", async () => {
    const server = await sentOnce(two());
    const w = await phone();
    await save({
      ...w,
      exercises: [w.exercises[0]!, { ...w.exercises[1]!, pain: hurt, sets: [] }],
    });
    await push(server);
    expect(onServer(server)).toEqual({ 101: [10], 102: [] });
    expect(server.data.feedback[uuid(200)]!.exercises).toEqual([
      expect.objectContaining({ exercise_entry_id: uuid(102), pain: true }),
    ]);
  });

  test("it stays through a feedback that failed and a change on the web", async () => {
    const server = await sentOnce(two());
    const w = await phone();
    await save({
      ...w,
      exercises: [w.exercises[0]!, { ...w.exercises[1]!, pain: hurt, sets: [] }],
    });
    server.failNext("feedback", 500);
    await push(server);
    webAdds(server, 1, 11);
    await push(server);
    expect((await phone()).exercises[1]!.pain).toEqual(hurt);
    expect(server.data.feedback[uuid(200)]!.exercises).toHaveLength(1);
  });
});

describe("after answers that never came", () => {
  test("an exercise removed on the phone does not come back from an earlier create", async () => {
    await save(two());
    const server = fakeServer();
    const offline = async () => Promise.reject(new NoAnswerError("No answer"));
    await expect(push({ ...server, createWorkout: offline })).rejects.toThrow("No answer");
    const w = await phone();
    await save({ ...w, exercises: [...w.exercises, exercise(3, BENCH, { sets: sets(30) })] });
    server.loseNext("createWorkout");
    await expect(push(server)).rejects.toThrow("No answer");
    await without(3);
    await push(server);
    await same(server, { 101: [10], 102: [20] });
  });

  test("a set removed on the web stays removed after an older send", async () => {
    const server = await sentOnce();
    const lose = async (reps: number) => {
      await correct(2, reps);
      server.loseNext("updateWorkout");
      await expect(push(server)).rejects.toThrow("No answer");
    };
    await lose(22);
    webAdds(server, 1, 11);
    await lose(23);
    onWeb(server, (all) =>
      all.map((e) => (e.id === uuid(101) ? { ...e, sets: e.sets.slice(0, 1) } : e)),
    );
    await push(server);
    await same(server, { 101: [10], 102: [23] });
  });
});

describe("nothing left of the workout after both sides", () => {
  test.each(["updateWorkout", "createWorkout"] as const)(
    "a later set from the web is kept, after %s",
    async (first) => {
      await save(two());
      const server = fakeServer();
      if (first === "createWorkout") {
        server.loseNext("createWorkout");
        await expect(push(server)).rejects.toThrow("No answer");
      } else await push(server);
      await without(2);
      onWeb(server, (all) => all.filter((e) => e.id !== uuid(101)));
      await push(server);
      onWeb(server, (all) => [...all, webExercise(3, uuid(1), 30)]);
      await push(server);
      await push(server);
      expect(stored(server)).toHaveLength(1);
      await same(server, { 103: [30] });
    },
  );
});

test("a link from before this version keeps the web's set after its next send", async () => {
  const server = await sentOnce();
  const link = (await store.link(ACCOUNT, "workout", uuid(200)))!;
  const old = { ...link, original: { source: "manual" } };
  await store.write([], [{ account: ACCOUNT, kind: "workout", id: uuid(200), link: old }]);
  await correct(1, 12);
  await push(server);
  webAdds(server, 2, 21);
  await correct(1, 13);
  await push(server);
  await same(server, { 101: [13], 102: [20, 21] });
});

test("a weight corrected on the web corrects the repeat", async () => {
  const server = await sentOnce();
  const held = (kg: number) => ({ sets: [{ kg, reps: 10, seconds: null }], reason: "repeat" });
  await store.write([
    { kind: "hold", id: BENCH, value: held(40) },
    {
      kind: "snapshot",
      id: uuid(200),
      value: {
        sessionId: uuid(200),
        finishedAt: at(60),
        holds: { [BENCH]: null },
        marks: { opened: [], closed: [] },
        choice: null,
        parts: null,
      },
    },
  ]);
  onWeb(server, (all) =>
    all.map((e) => (e.id === uuid(101) ? { ...e, sets: [{ ...e.sets[0]!, weight: 30 }] } : e)),
  );
  await correct(2, 22);
  await push(server);
  expect(await store.get("hold", BENCH)).toEqual(held(30));
});

test("random changes on both sides and cut syncs lose nothing", async () => {
  for (let seed = 1; seed <= 25; seed += 1) {
    let state = seed * 7919;
    const random = (n: number) => (state = (state * 48271) % 2147483647) % n;
    await store.write([], [{ account: ACCOUNT, kind: "workout", id: uuid(200), link: null }]);
    const expected: Record<number, number[]> = { 101: [1], 102: [2], 103: [3] };
    const exerciseOf = (n: number, reps: number) => exercise(n, BENCH, { sets: sets(reps) });
    await save(workout({ exercises: [exerciseOf(1, 1), exerciseOf(2, 2), exerciseOf(3, 3)] }));
    const server = fakeServer();
    await push(server);
    let next = 100;
    let added = 3;
    for (let round = 0; round < 6; round += 1) {
      // Each side has its own exercises until both are the same again. The first is never removed.
      const side = new Map(Object.keys(expected).map((id) => [Number(id) - 100, random(2)]));
      side.set(1, 0);
      for (let step = 0; step < 2 + random(3); step += 1) {
        const web = step === 0 ? 0 : random(2);
        const own = [...side].filter(([n, s]) => s === web && expected[100 + n]).map(([n]) => n);
        const what = random(4);
        if (what === 0 || !own.length) {
          const n = ++added;
          side.set(n, web);
          expected[100 + n] = [++next];
          if (web) onWeb(server, (all) => [...all, webExercise(n, uuid(1), next)]);
          else {
            const w = await phone();
            await save({ ...w, exercises: [...w.exercises, exerciseOf(n, next)] });
          }
          continue;
        }
        const n = own[random(own.length)]!;
        const before = expected[100 + n]!;
        const after = what === 1 ? [...before, ++next] : what === 2 ? [++next] : before.slice(1);
        if (!after.length && n === 1) continue;
        if (after.length) expected[100 + n] = after;
        else delete expected[100 + n];
        if (web) {
          onWeb(server, (all) =>
            all.flatMap((e) =>
              e.id !== uuid(100 + n)
                ? [e]
                : after.length
                  ? [{ ...e, sets: after.map((reps, i) => webSet(i + 1, reps)) }]
                  : [],
            ),
          );
        } else if (after.length) await correct(n, ...after);
        else await without(n);
      }
      // A phone that changed nothing sends nothing
      await correct(1, ...(expected[101] = [++next]));
      const calls = ["getWorkout", "readFeedback", "updateWorkout", "feedback"] as const;
      for (let cut = random(3); cut > 0; cut -= 1) {
        const call = calls[random(calls.length)]!;
        if (random(2)) server.loseNext(call);
        else server.failNext(call, 500);
        await push(server).catch(() => undefined);
      }
      // What is still armed goes with these
      await push(server).catch(() => undefined);
      await push(server).catch(() => undefined);
      await push(server);
      expect({ seed, round, server: onServer(server) }).toEqual({ seed, round, server: expected });
      expect({ seed, round, phone: await onPhone() }).toEqual({ seed, round, phone: expected });
    }
  }
}, 60_000);
