import { byId } from "../src/catalog/types";
import { type ProgramStart, startState } from "../src/core/programs";
import { type Routine, type RoutineExercise, routineExercise } from "../src/core/routineTypes";
import { addLog } from "../src/log";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { pushRoutines, removeRoutines } from "../src/sync/routines";
import type { WorkoutPreset } from "../src/sync/serverTypes";
import type { SyncServer } from "../src/sync/syncTypes";
import { allowMadeUpIds, fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

allowMadeUpIds();

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const ACCOUNT = "ann";
const BENCH = "barbell-bench-press";
const SQUAT = "barbell-back-squat";

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

const linkExercise = (key: string, serverId: string) =>
  store.write(
    [],
    [
      {
        account: ACCOUNT,
        kind: "own-exercise",
        id: key,
        link: { serverId, state: "linked", sentChange: 0, revision: null, original: null },
      },
    ],
  );

beforeEach(async () => {
  jest.mocked(addLog).mockReset();
  db = createRawTestDb();
  store = await openStore(db);
  await linkExercise(BENCH, "s-bench");
});
afterEach(() => db.close());

type LiftRoutine = Extract<Routine, { sport: "lift" }>;

const lift = (id: string, name: string, ...exercises: RoutineExercise[]): LiftRoutine => ({
  id,
  name,
  folder: null,
  sport: "lift",
  exercises: exercises.length ? exercises : [routineExercise(byId(BENCH)!)],
});

const save = (routine: Routine) =>
  store.write([{ kind: "routine", id: routine.id, value: routine }]);
const remove = (id: string) => store.write([{ kind: "routine", id, value: null }]);
const linkOf = (id: string) => store.link(ACCOUNT, "routine", id);
const push = (server: SyncServer) => pushRoutines(store, server, ACCOUNT);
const drop = (server: SyncServer) => removeRoutines(store, server, ACCOUNT);
const names = (server: { data: { presets: WorkoutPreset[] } }) =>
  server.data.presets.map((p) => p.name);
const count = (server: { requests: string[] }, name: keyof SyncServer) =>
  server.requests.filter((one) => one === name).length;

/** A preset that a person made on the web. */
const webPreset = (id: number, name: string): WorkoutPreset => ({
  id,
  user_id: "user",
  name,
  description: null,
  is_public: false,
  workout_format: "standard",
  exercises: [],
});

test("a new routine becomes one preset, and the link remembers the answer", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  await push(server);

  expect(server.requests).toEqual(["presets", "savePreset"]);
  expect(server.data.presets).toHaveLength(1);
  expect(server.data.presets[0]).toMatchObject({
    name: "Push",
    description: "SparkyLifting r1",
    exercises: [{ exercise_id: "s-bench" }],
  });
  expect(await linkOf("r1")).toEqual({
    serverId: String(server.data.presets[0]!.id),
    state: "linked",
    sentChange: 1,
    revision: null,
    original: server.data.presets[0],
  });
});

test("the link is `sending`, with what we send, before the request goes out", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  let during: unknown;
  await push({
    ...server,
    savePreset: async (id, body) => {
      during = await linkOf("r1");
      return server.savePreset(id, body);
    },
  });
  expect(during).toMatchObject({
    state: "sending",
    serverId: null,
    sentChange: 1,
    original: { name: "Push", description: "SparkyLifting r1" },
  });
});

test("a lost answer and then a second run make one preset", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  server.loseNext("savePreset");
  await expect(push(server)).rejects.toThrow("No answer");
  expect(await linkOf("r1")).toMatchObject({ state: "sending", serverId: null });
  await push(server);

  expect(names(server)).toEqual(["Push"]);
  expect(await linkOf("r1")).toMatchObject({
    state: "linked",
    serverId: String(server.data.presets[0]!.id),
  });
});

test("renamed before the second run, it is one preset with the new name", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  server.loseNext("savePreset");
  await expect(push(server)).rejects.toThrow("No answer");
  await save(lift("r1", "Push A"));
  await push(server);

  expect(names(server)).toEqual(["Push A"]);
  expect(await linkOf("r1")).toMatchObject({ state: "linked", sentChange: 2 });
});

test("two lost answers are looked up with one reading of the presets", async () => {
  await save(lift("r1", "Push"));
  await save(lift("r2", "Pull"));
  const server = fakeServer();
  for (let run = 0; run < 2; run++) {
    server.loseNext("savePreset");
    await expect(push(server)).rejects.toThrow("No answer");
  }
  server.requests.length = 0;
  await push(server);
  expect(count(server, "presets")).toBe(1);
  expect(names(server)).toEqual(["Push", "Pull"]);
});

test("two routines with the same name and exercises make two presets", async () => {
  await save(lift("r1", "Push"));
  await save(lift("r2", "Push"));
  const server = fakeServer();
  server.loseNext("savePreset");
  await expect(push(server)).rejects.toThrow("No answer");
  await push(server);

  expect(server.data.presets.map((p) => p.description)).toEqual([
    "SparkyLifting r1",
    "SparkyLifting r2",
  ]);
  expect((await linkOf("r1"))?.serverId).not.toBe((await linkOf("r2"))?.serverId);
});

test("a preset with the same name that was there before is never linked to ours", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer({ presets: [webPreset(7, "Push")] });
  const offline: SyncServer = {
    ...server,
    savePreset: () => Promise.reject(new Error("No answer")),
  };
  await expect(push(offline)).rejects.toThrow("No answer");
  await push(server);

  expect(server.data.presets).toHaveLength(2);
  expect(server.data.presets[0]).toEqual(webPreset(7, "Push"));
  expect((await linkOf("r1"))?.serverId).not.toBe("7");
});

test("a lost answer finds our preset and not the copy that somebody made of it", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  server.loseNext("savePreset");
  await expect(push(server)).rejects.toThrow("No answer");
  const copy = { ...structuredClone(server.data.presets[0]!), id: 50, name: "Push copy" };
  server.data.presets.unshift(copy);
  await push(server);

  expect((await linkOf("r1"))?.serverId).toBe("1");
  expect(server.data.presets[0]).toEqual(copy);
});

test("an edit changes the preset that is linked", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer({ presets: [webPreset(7, "Push")] });
  await push(server);
  await save(lift("r1", "Push A"));
  await push(server);

  expect(names(server)).toEqual(["Push", "Push A"]);
  expect(await linkOf("r1")).toMatchObject({ state: "linked", serverId: "8", sentChange: 2 });
});

test("an edit keeps what somebody added on the web after our last answer", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  await push(server);
  server.data.presets[0]!.exercises[0]!.sets.unshift({
    id: 99,
    set_number: 1,
    set_type: "warmup",
    reps: 5,
    weight: 20,
  });
  server.data.presets[0]!.exercises[0]!.equipment_brand = "Acme";
  await save(lift("r1", "Push A"));
  await push(server);

  const [exercise] = server.data.presets[0]!.exercises;
  expect(exercise!.equipment_brand).toBe("Acme");
  expect(exercise!.sets).toHaveLength(4);
  expect(exercise!.sets[0]).toMatchObject({ set_type: "warmup", weight: 20 });
});

test("an edit of a preset that is gone keeps the routine here", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  await push(server);
  server.data.presets.length = 0;
  await save(lift("r1", "Push A"));
  await push(server);

  expect(server.data.presets).toEqual([]);
  expect(await linkOf("r1")).toMatchObject({ state: "kept", serverId: "1" });
  expect(await store.get("routine", "r1")).toMatchObject({ name: "Push A" });

  server.requests.length = 0;
  await push(server);
  expect(server.requests).toEqual([]);
});

test("an exercise without a server id holds back only its own routine", async () => {
  await save(lift("r1", "Legs", routineExercise(byId(BENCH)!), routineExercise(byId(SQUAT)!)));
  await save(lift("r2", "Push"));
  const server = fakeServer();
  await push(server);
  expect(names(server)).toEqual(["Push"]);
  expect(await linkOf("r1")).toBeNull();

  await linkExercise(SQUAT, "s-squat");
  await push(server);
  expect(names(server)).toEqual(["Push", "Legs"]);
});

test("a pool routine isn't sent", async () => {
  await save({ id: "r1", name: "Swim", folder: null, sport: "swim", parts: [] });
  const server = fakeServer();
  await push(server);
  expect(server.requests).toEqual([]);
});

test("the start of a program lift goes with its routine", async () => {
  const bench = { ...routineExercise(byId(BENCH)!), program: { kind: "t1" as const } };
  await save(lift("r1", "Heavy", bench));
  const start: ProgramStart = {
    start: { ...startState({ kind: "t1" }, 100), kg: 60 },
    from: "2026-12-01T10:00:00.000Z",
  };
  const other: ProgramStart = { ...start, start: { ...start.start, kg: 90 } };
  await store.write([
    { kind: "program", id: `r1:${BENCH}`, value: start },
    { kind: "program", id: `r2:${BENCH}`, value: other },
  ]);
  const server = fakeServer();
  await push(server);

  expect(server.data.presets[0]!.exercises[0]!.sets[0]!.notes).toBe(
    "GZCLP heavy lift, starts at 60 kg since 2026-12-01T10:00:00.000Z",
  );
});

test("an edit during the request waits for the next run", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  await push({
    ...server,
    savePreset: async (id, body) => {
      await save(lift("r1", "Push A"));
      return server.savePreset(id, body);
    },
  });
  expect(names(server)).toEqual(["Push"]);
  expect((await linkOf("r1"))?.sentChange).toBe(1);

  await push(server);
  expect(names(server)).toEqual(["Push A"]);
});

test("a second run without a change makes no request", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  await push(server);
  server.requests.length = 0;
  await push(server);
  await drop(server);
  expect(server.requests).toEqual([]);
});

test("a 400 for one routine goes to the log, and the next one is sent", async () => {
  await save(lift("r1", "Push"));
  await save(lift("r2", "Pull"));
  const server = fakeServer();
  server.failNext("savePreset", 400);
  await push(server);

  expect(names(server)).toEqual(["Pull"]);
  expect(await linkOf("r1")).toMatchObject({ state: "sending" });
  expect(addLog).toHaveBeenCalledWith(expect.stringContaining("r1"), "WARNING");
});

test.each([401, 429, 500])("a %i ends the run", async (status) => {
  await save(lift("r1", "Push"));
  await save(lift("r2", "Pull"));
  const server = fakeServer();
  server.failNext("savePreset", status);
  await expect(push(server)).rejects.toMatchObject({ statusCode: status });
  expect(server.requests).toEqual(["presets", "savePreset"]);
  expect(await linkOf("r2")).toBeNull();
});

test.each([1, 2])("the app stops at write %i, and there is one preset", async (stopAt) => {
  for (const isWritten of [false, true]) {
    const id = `r-${isWritten}`;
    await save(lift(id, "Push"));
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
    await expect(pushRoutines(stopping, server, ACCOUNT)).rejects.toThrow("Stopped");
    await push(server);
    expect(names(server)).toEqual(["Push"]);
    expect((await linkOf(id))?.state).toBe("linked");
    await remove(id);
  }
});

test("a deleted routine is removed there once", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer({ presets: [webPreset(7, "Push")] });
  await push(server);
  await remove("r1");
  await push(server);
  expect(server.data.presets).toHaveLength(2);
  await drop(server);

  expect(server.data.presets).toEqual([webPreset(7, "Push")]);
  expect(await linkOf("r1")).toBeNull();
  server.requests.length = 0;
  await drop(server);
  expect(server.requests).toEqual([]);
});

test("the link is `deleting` before the delete goes out", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  await push(server);
  await remove("r1");
  let during: unknown;
  await drop({
    ...server,
    removePreset: async (id) => {
      during = await linkOf("r1");
      return server.removePreset(id);
    },
  });
  expect(during).toMatchObject({ state: "deleting", serverId: "1" });
});

test("Undo while another preset is removed keeps the preset of that routine", async () => {
  await save(lift("r1", "Push"));
  await save(lift("r2", "Pull"));
  const server = fakeServer();
  await push(server);
  await remove("r1");
  await remove("r2");
  await drop({
    ...server,
    removePreset: async (id) => {
      await save(lift("r2", "Pull"));
      return server.removePreset(id);
    },
  });

  expect(names(server)).toEqual(["Pull"]);
  expect(await linkOf("r2")).toMatchObject({ state: "linked", serverId: "2" });
});

test("a lost answer and then a delete leave no preset", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer({ presets: [webPreset(7, "Push")] });
  server.loseNext("savePreset");
  await expect(push(server)).rejects.toThrow("No answer");
  await remove("r1");
  await push(server);
  await drop(server);

  expect(server.data.presets).toEqual([webPreset(7, "Push")]);
  expect(await linkOf("r1")).toBeNull();
});

test("a request that never arrived and then a delete remove nothing", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer({ presets: [webPreset(7, "Push")] });
  const offline: SyncServer = {
    ...server,
    savePreset: () => Promise.reject(new Error("No answer")),
  };
  await expect(push(offline)).rejects.toThrow("No answer");
  await remove("r1");
  await drop(server);

  expect(count(server, "removePreset")).toBe(0);
  expect(server.data.presets).toEqual([webPreset(7, "Push")]);
  expect(await linkOf("r1")).toBeNull();
});

test("a delete of a preset that is gone clears the link", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  await push(server);
  server.data.presets.length = 0;
  await remove("r1");
  await drop(server);
  expect(await linkOf("r1")).toBeNull();
});

test("a delete that was sent and then Undo make one preset with a new `serverId`", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  await push(server);
  await remove("r1");
  server.loseNext("removePreset");
  await expect(drop(server)).rejects.toThrow("No answer");
  expect((await linkOf("r1"))?.state).toBe("deleting");
  await save(lift("r1", "Push"));
  await push(server);

  expect(names(server)).toEqual(["Push"]);
  expect(await linkOf("r1")).toMatchObject({ state: "linked", serverId: "2" });
});

test("a delete that never arrived and then Undo keep the one preset", async () => {
  await save(lift("r1", "Push"));
  const server = fakeServer();
  await push(server);
  await remove("r1");
  server.failNext("removePreset", 500);
  await expect(drop(server)).rejects.toMatchObject({ statusCode: 500 });
  await save(lift("r1", "Push A"));
  await push(server);

  expect(names(server)).toEqual(["Push A"]);
  expect(await linkOf("r1")).toMatchObject({ state: "linked", serverId: "1" });
});

test("a 400 for one delete keeps its link, and the next one is removed", async () => {
  await save(lift("r1", "Push"));
  await save(lift("r2", "Pull"));
  const server = fakeServer();
  await push(server);
  await remove("r1");
  await remove("r2");
  server.failNext("removePreset", 400);
  await drop(server);

  expect(names(server)).toEqual(["Push"]);
  expect((await linkOf("r1"))?.state).toBe("deleting");
  expect(await linkOf("r2")).toBeNull();
});
