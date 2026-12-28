import { animationUri } from "../src/catalog/media";
import { byId } from "../src/catalog/types";
import type { ServerExercise } from "../src/core/match";
import { type OwnExercise, type Routine, routineExercise } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { exerciseIds, pushExercises } from "../src/sync/exercises";
import type { SyncServer } from "../src/sync/syncTypes";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn() }));

const ACCOUNT = "ann";
const BENCH = "barbell-bench-press";
const SQUAT = "barbell-back-squat";

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  jest.mocked(animationUri).mockReset();
  jest.mocked(animationUri).mockImplementation(async (id) => `file:///${id}.webp`);
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

const own = (id: string, part: Partial<OwnExercise> = {}): OwnExercise => ({
  id,
  name: "Garden Lift",
  muscles: { main: ["front-delts", "side-delts"], helping: ["triceps"] },
  equipment: ["sandbag"],
  metric: "reps",
  ...part,
});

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

async function addRoutine(...exercises: (string | OwnExercise)[]) {
  const routine: Routine = {
    id: "r1",
    name: "Monday",
    folder: null,
    sport: "lift",
    exercises: exercises.map((e) => routineExercise(typeof e === "string" ? byId(e)! : e)),
  };
  const owns = exercises.filter((e) => typeof e !== "string");
  await store.write([
    { kind: "routine", id: routine.id, value: routine },
    ...owns.map((value) => ({ kind: "own-exercise" as const, id: value.id, value })),
  ]);
}

function addWorkout(...keys: string[]) {
  const workout: WorkoutRecord = {
    id: "w1",
    date: "2026-12-01",
    startedAt: "2026-12-01T10:00:00.000Z",
    finishedAt: "2026-12-01T11:00:00.000Z",
    name: "Monday",
    sport: "lift",
    routineId: null,
    feel: null,
    pain: false,
    exercises: keys.map((key) => ({
      entryId: `entry-${key}`,
      key,
      name: key,
      supersetGroup: null,
      pain: null,
      state: null,
      program: false,
      planned: 0,
      asked: null,
      full: null,
      sets: [],
    })),
  };
  return store.write([{ kind: "workout", id: workout.id, value: workout }]);
}

const linkOf = (key: string) => store.link(ACCOUNT, "own-exercise", key);
const push = (server: SyncServer) => pushExercises(store, server, ACCOUNT);
const count = (server: { requests: string[] }, name: keyof SyncServer) =>
  server.requests.filter((one) => one === name).length;

test("the server's own bench press is linked, and nothing is created or changed", async () => {
  await addRoutine(BENCH);
  const server = fakeServer({ exercises: [onServer("s1", "Bench Press (Barbell)")] });
  const before = structuredClone(server.data);
  await push(server);

  expect(server.requests).toEqual(["exercises"]);
  expect(server.data).toEqual(before);
  expect(await linkOf(BENCH)).toMatchObject({
    serverId: "s1",
    state: "linked",
    sentChange: 0,
    revision: null,
  });
});

test("a catalog exercise is created with its muscles, equipment, steps and animation", async () => {
  await addWorkout(BENCH);
  const server = fakeServer();
  const create = jest.spyOn(server, "createExercise");
  await push(server);

  expect(create.mock.calls).toEqual([
    [
      {
        name: "Barbell Bench Press",
        category: "strength",
        modality: "weight_reps",
        description: null,
        equipment: ["barbell", "bench"],
        primary_muscles: ["chest"],
        secondary_muscles: ["shoulders", "triceps"],
        instructions: byId(BENCH)!.steps,
        source_id: BENCH,
      },
      `file:///${BENCH}.webp`,
    ],
  ]);
  expect(await linkOf(BENCH)).toMatchObject({
    serverId: server.data.exercises[0]!.id,
    state: "linked",
    sentChange: 0,
    revision: null,
  });
});

test("an own exercise is created as strength, without steps or a picture", async () => {
  await addRoutine(own("own-1"));
  const server = fakeServer();
  const create = jest.spyOn(server, "createExercise");
  await push(server);

  expect(create.mock.calls).toEqual([
    [
      {
        name: "Garden Lift",
        category: "strength",
        modality: "reps_only",
        description: null,
        equipment: ["sandbag"],
        primary_muscles: ["shoulders"],
        secondary_muscles: ["triceps"],
        source_id: "own-1",
      },
      null,
    ],
  ]);
  expect(animationUri).not.toHaveBeenCalled();
});

test("each metric has its modality, and unknown muscles are empty", async () => {
  await addRoutine(
    own("a", { name: "A Lift", metric: "weight", muscles: null }),
    own("b", { name: "B Lift", metric: "duration" }),
    own("c", { name: "C Lift", metric: "distance" }),
    "dumbbell-farmers-walk",
  );
  const server = fakeServer();
  await push(server);
  expect(server.data.exercises.map((e) => [e.source_id, e.modality])).toEqual([
    ["a", "weight_reps"],
    ["b", "duration"],
    ["c", "duration_distance"],
    // It has a weight and no reps, and we count it in seconds.
    ["dumbbell-farmers-walk", "weight_duration"],
  ]);
  expect(server.data.exercises[0]).toMatchObject({ primary_muscles: [], secondary_muscles: [] });
});

test("a lost answer finds what the server made", async () => {
  await addRoutine(BENCH);
  const server = fakeServer();
  server.loseNext("createExercise");
  await push(server);
  await push(server);
  expect(server.data.exercises).toHaveLength(1);
  expect(server.requests).toEqual(["exercises", "createExercise", "exercises"]);
  expect((await linkOf(BENCH))?.state).toBe("linked");
});

test("a lost answer and then no connection make one exercise after a second run", async () => {
  await addRoutine(BENCH);
  const server = fakeServer();
  server.loseNext("createExercise");
  const read = server.exercises;
  let reads = 0;
  const broken: SyncServer = {
    ...server,
    exercises: async () => {
      if (++reads === 2) throw new Error("No answer");
      return read();
    },
  };
  await expect(push(broken)).rejects.toThrow("No answer");
  expect(await linkOf(BENCH)).toMatchObject({ state: "sending", serverId: null });

  await push(server);
  expect(server.data.exercises).toHaveLength(1);
  expect(count(server, "createExercise")).toBe(1);
  expect(await linkOf(BENCH)).toMatchObject({
    state: "linked",
    serverId: server.data.exercises[0]!.id,
  });
});

test("a request that never arrived goes up, and the next run creates it", async () => {
  await addRoutine(BENCH);
  const server = fakeServer();
  const offline: SyncServer = {
    ...server,
    createExercise: () => Promise.reject(new Error("No answer")),
  };
  await expect(push(offline)).rejects.toThrow("No answer");
  expect(count(server, "exercises")).toBe(2);
  expect((await linkOf(BENCH))?.state).toBe("sending");
  await push(server);
  expect(server.data.exercises).toHaveLength(1);
  expect((await linkOf(BENCH))?.state).toBe("linked");
});

test("the app stops at any write, and the next run makes no second exercise", async () => {
  for (const stopAt of [1, 2]) {
    for (const isWritten of [false, true]) {
      const file = createRawTestDb();
      store = await openStore(file);
      await addRoutine(BENCH);
      const server = fakeServer();
      let writes = 0;
      const stopping: LocalStore = {
        ...store,
        write: async (...change) => {
          const stops = ++writes === stopAt;
          const done = !stops || isWritten ? await store.write(...change) : false;
          if (stops) throw new Error("Stopped");
          return done;
        },
      };
      await expect(pushExercises(stopping, server, ACCOUNT)).rejects.toThrow("Stopped");
      await push(server);
      expect(server.data.exercises).toHaveLength(1);
      expect(count(server, "createExercise")).toBe(1);
      expect((await linkOf(BENCH))?.state).toBe("linked");
      file.close();
    }
  }
});

test("the link is `sending`, with what we send, before the request goes out", async () => {
  await addRoutine(BENCH);
  const server = fakeServer();
  let during: unknown;
  const create = server.createExercise;
  await push({
    ...server,
    createExercise: async (...sent) => {
      during = await linkOf(BENCH);
      return create(...sent);
    },
  });
  expect(during).toMatchObject({
    state: "sending",
    serverId: null,
    sentChange: 0,
    revision: null,
    original: { source_id: BENCH },
  });
});

test("a 409 finds it by its `source_id`", async () => {
  await addRoutine(BENCH);
  const server = fakeServer({
    exercises: [onServer("s1", "My Bench", { source: "sparkylifting", source_id: BENCH })],
  });
  const read = server.exercises;
  let reads = 0;
  // Another phone made it after our first look.
  await push({ ...server, exercises: async () => (++reads === 1 ? [] : read()) });
  expect(await linkOf(BENCH)).toMatchObject({ state: "linked", serverId: "s1" });
  expect(server.data.exercises).toHaveLength(1);
});

test("one that is hidden on the server stays here, and the others still go", async () => {
  await addRoutine(BENCH, SQUAT);
  // A hidden exercise isn't in the list, and its `source_id` is still in use.
  const hidden = { source: "sparkylifting", source_id: BENCH };
  const server = fakeServer({ exercises: [onServer("s1", "Barbell Bench Press", hidden)] });
  const read = server.exercises;
  const hiding: SyncServer = {
    ...server,
    exercises: async () => (await read()).filter((e) => e.id !== "s1"),
  };
  await push(hiding);
  expect(await linkOf(BENCH)).toMatchObject({ state: "kept", serverId: null });
  expect((await linkOf(SQUAT))?.state).toBe("linked");
  expect(server.data.exercises.map((e) => e.source_id)).toEqual([BENCH, SQUAT]);

  server.requests.length = 0;
  await push(hiding);
  expect(server.requests).toEqual([]);
});

test("after a 409 without a list the link stays `sending`", async () => {
  await addRoutine(BENCH);
  const server = fakeServer();
  server.failNext("createExercise", 409);
  let reads = 0;
  const broken: SyncServer = {
    ...server,
    exercises: () => (++reads === 1 ? server.exercises() : Promise.reject(new Error("No answer"))),
  };
  await expect(push(broken)).rejects.toThrow("No answer");
  expect((await linkOf(BENCH))?.state).toBe("sending");
});

test.each([400, 413])("after a %i it goes once more without the picture", async (status) => {
  await addRoutine(BENCH);
  const server = fakeServer();
  const create = jest.spyOn(server, "createExercise");
  server.failNext("createExercise", status);
  await push(server);
  expect(create.mock.calls.map(([, picture]) => picture)).toEqual([`file:///${BENCH}.webp`, null]);
  expect((await linkOf(BENCH))?.state).toBe("linked");
});

test("refused without the picture too, it stays here, and the others still go", async () => {
  await addRoutine(BENCH, SQUAT);
  const server = fakeServer();
  const create = server.createExercise;
  const tried: string[] = [];
  const refusing: SyncServer = {
    ...server,
    createExercise: (p, picture) => {
      tried.push(p.source_id);
      if (p.source_id === BENCH) server.failNext("createExercise", 400);
      return create(p, picture);
    },
  };
  await push(refusing);
  expect(tried).toEqual([BENCH, BENCH, SQUAT]);
  expect(await linkOf(BENCH)).toMatchObject({ state: "kept", serverId: null });
  expect((await linkOf(SQUAT))?.state).toBe("linked");

  server.requests.length = 0;
  await push(server);
  expect(server.requests).toEqual([]);
});

test.each([401, 429, 500])("a %i ends the run, and the link stays `sending`", async (status) => {
  await addRoutine(BENCH, SQUAT);
  const server = fakeServer();
  server.failNext("createExercise", status);
  await expect(push(server)).rejects.toMatchObject({ statusCode: status });
  expect(server.requests).toEqual(["exercises", "createExercise"]);
  expect((await linkOf(BENCH))?.state).toBe("sending");
  expect(await linkOf(SQUAT)).toBeNull();
});

test("an animation that can't be read leaves out the picture", async () => {
  await addRoutine(BENCH);
  jest.mocked(animationUri).mockRejectedValue(new Error("No file"));
  const server = fakeServer();
  const create = jest.spyOn(server, "createExercise");
  await push(server);
  expect(create.mock.calls.map(([, picture]) => picture)).toEqual([null]);
  expect((await linkOf(BENCH))?.state).toBe("linked");
});

test("an exercise that nothing uses isn't sent", async () => {
  await store.write([{ kind: "own-exercise", id: "own-1", value: own("own-1") }]);
  const server = fakeServer();
  await push(server);
  expect(server.requests).toEqual([]);
});

test("a key that we know nothing about is left out", async () => {
  await addWorkout("pool:nothing", "gone:old press");
  const server = fakeServer();
  await push(server);
  expect(server.requests).toEqual([]);
});

test("with only `Squat` on the server, our `Back Squat` is created", async () => {
  await addRoutine(SQUAT);
  const server = fakeServer({ exercises: [onServer("s1", "Squat")] });
  await push(server);
  expect(server.data.exercises.map((e) => e.source_id)).toEqual([null, SQUAT]);
});

test("one exercise of the server is linked to one key only", async () => {
  await addRoutine(own("own-1"), own("own-2"));
  const server = fakeServer({
    exercises: [onServer("s1", "Garden Lift", { equipment: ["sandbag"] })],
  });
  await push(server);
  expect((await linkOf("own-1"))?.serverId).toBe("s1");
  expect(server.data.exercises.map((e) => e.source_id)).toEqual([null, "own-2"]);
  expect((await linkOf("own-2"))?.serverId).toBe(server.data.exercises[1]!.id);
});

test("an exercise that we made for another key isn't taken by its name", async () => {
  await addRoutine(own("own-1"), own("own-2"));
  const made = { source: "sparkylifting", source_id: "own-2", equipment: ["sandbag"] };
  const server = fakeServer({ exercises: [onServer("s2", "Garden Lift", made)] });
  await push(server);
  expect((await linkOf("own-2"))?.serverId).toBe("s2");
  expect((await linkOf("own-1"))?.serverId).not.toBe("s2");
  expect(server.data.exercises).toHaveLength(2);
});

test("one that we made, and that another key already has, isn't linked twice", async () => {
  // The first was linked by its name before the second was on this phone.
  const made = { source: "sparkylifting", source_id: "own-2", equipment: ["sandbag"] };
  const server = fakeServer({ exercises: [onServer("s2", "Garden Lift", made)] });
  await addRoutine(own("own-1"));
  await push(server);
  await addRoutine(own("own-1"), own("own-2"));
  await push(server);
  expect((await linkOf("own-1"))?.serverId).toBe("s2");
  expect(await linkOf("own-2")).toMatchObject({ state: "kept", serverId: null });
  expect(server.data.exercises).toHaveLength(1);
});

test("an exercise whose link can't be read isn't sent again", async () => {
  await addRoutine(BENCH);
  await push(fakeServer());
  await db.run("UPDATE store_links SET original = ?", ["{"]);
  const server = fakeServer();
  await push(server);
  expect(server.requests).toEqual([]);
});

test("a second run after everything is linked makes no request", async () => {
  await addRoutine(BENCH, own("own-1"));
  await addWorkout(BENCH, SQUAT);
  const server = fakeServer();
  await push(server);
  expect(count(server, "createExercise")).toBe(3);
  server.requests.length = 0;
  await push(server);
  expect(server.requests).toEqual([]);
});

test("another account gets its own links", async () => {
  await addRoutine(BENCH);
  await push(fakeServer());
  const other = fakeServer({ exercises: [onServer("t1", "Bench Press (Barbell)")] });
  await pushExercises(store, other, "ben");
  expect((await exerciseIds(store, "ben")).serverIdOf(BENCH)).toBe("t1");
  expect((await exerciseIds(store, ACCOUNT)).keyOf("t1")).toBeNull();
});

test("`keyOf` gives our key for the server's id, and `serverIdOf` the other way", async () => {
  await addRoutine(BENCH);
  await push(fakeServer({ exercises: [onServer("s1", "Bench Press (Barbell)")] }));
  const link = { serverId: null, state: "kept", sentChange: 0, revision: null, original: null };
  await store.write(
    [],
    [{ account: ACCOUNT, kind: "own-exercise", id: SQUAT, link: { ...link, state: "kept" } }],
  );
  const ids = await exerciseIds(store, ACCOUNT);
  expect(ids.keyOf("s1")).toBe(BENCH);
  expect(ids.serverIdOf(BENCH)).toBe("s1");
  expect(ids.keyOf("s2")).toBeNull();
  expect(ids.serverIdOf(SQUAT)).toBeNull();
});
