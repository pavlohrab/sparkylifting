import { byId } from "../src/catalog/types";
import type { ServerExercise } from "../src/core/match";
import { routineExercise } from "../src/core/routineTypes";
import type { OwnExercise, Routine } from "../src/core/routineTypes";
import type { Plan } from "../src/core/week";
import type { DoneExercise, WorkoutRecord } from "../src/core/workoutTypes";
import { liveRoutines } from "../src/services/liveRoutines";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { ApiError, NoAnswerError, request } from "../src/sync/http";
import { exerciseSessionResponseSchema } from "../src/sync/serverTypes";
import { syncOnce } from "../src/sync/syncOnce";
import type { SyncServer } from "../src/sync/syncTypes";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

let mockIds = 0;
jest.mock("expo-crypto", () => ({
  randomUUID: () => `20000000-0000-4000-8000-${String(++mockIds).padStart(12, "0")}`,
}));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));

const ACCOUNT = "ann";
const TODAY = "2026-12-28";
const BENCH = "barbell-bench-press";
const PLANK = "plank";
const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Server = ReturnType<typeof fakeServer>;
type Phone = { db: ReturnType<typeof createRawTestDb>; store: LocalStore };

const phones: Phone[] = [];
const closeAll = () => phones.splice(0).forEach(({ db }) => db.close());
async function newPhone(): Promise<Phone> {
  const db = createRawTestDb();
  const phone = { db, store: await openStore(db) };
  phones.push(phone);
  return phone;
}
beforeEach(() => {
  mockIds = 0;
});
afterEach(closeAll);

const run = (store: LocalStore, server: SyncServer) => syncOnce(store, server, ACCOUNT, TODAY);
/** Until the history is complete, as `liveSync` does. */
async function runAll(store: LocalStore, server: SyncServer) {
  while ((await run(store, server)).more);
}

const routine = (id: string, ...keys: string[]): Routine => ({
  id,
  name: `Routine ${id}`,
  folder: null,
  sport: "lift",
  exercises: keys.map((key) => {
    const own: OwnExercise = {
      id: key,
      name: "Odd Lift",
      muscles: null,
      equipment: [],
      metric: "reps",
    };
    return routineExercise(byId(key) ?? own);
  }),
});

const done = (n: number, key: string): DoneExercise => ({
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
  sets: [
    {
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
    },
  ],
});

const workout = (n: number, key = BENCH, routineId: string | null = null): WorkoutRecord => ({
  id: uuid(200 + n),
  date: `2026-12-${String(20 + n).padStart(2, "0")}`,
  startedAt: `2026-12-${String(20 + n).padStart(2, "0")}T10:00:00.000Z`,
  finishedAt: `2026-12-${String(20 + n).padStart(2, "0")}T11:00:00.000Z`,
  name: `Workout ${n}`,
  sport: "lift",
  routineId,
  feel: "ok",
  pain: false,
  exercises: [done(n, key)],
});

const put = (
  store: LocalStore,
  kind: "routine" | "workout" | "plan" | "own-exercise",
  id: string,
  value: unknown,
) => store.write([{ kind, id, value }]);
const putRoutine = (store: LocalStore, value: Routine) => put(store, "routine", value.id, value);
const putWorkout = (store: LocalStore, value: WorkoutRecord) =>
  put(store, "workout", value.id, value);
const plan = (...order: string[]): Plan => ({
  start: "2026-12-01",
  order,
  daysPerWeek: order.length,
  mode: "in-order",
  weekday: {},
});
const putPlan = (store: LocalStore, value: Plan) => put(store, "plan", "current", value);
const putOwn = (store: LocalStore, id: string, name: string) =>
  put(store, "own-exercise", id, {
    id,
    name,
    muscles: null,
    equipment: [],
    metric: "reps",
  } satisfies OwnExercise);

const garden: ServerExercise = {
  id: "00000000-0000-4000-8000-900000000001",
  name: "Garden Lift",
  source: "Hevy",
  source_id: null,
  category: "strength",
  modality: "reps_only",
  health_activity_type: null,
  equipment: [],
  primary_muscles: [],
  secondary_muscles: [],
  instructions: [],
};

/**
 * A phone and a server that were in step, and then a change on each side that gives every part of
 * a run something to do.
 */
async function scene() {
  mockIds = 0;
  const { store, db } = await newPhone();
  const server = fakeServer();
  await putRoutine(store, routine("a", BENCH));
  await putRoutine(store, routine("c", PLANK));
  await putPlan(store, plan("a", "c"));
  await putWorkout(store, workout(1));
  await putWorkout(store, workout(2));
  await runAll(store, server);

  await liveRoutines(store).remove("c");
  await putOwn(store, "own-1", "Odd Lift");
  await putRoutine(store, routine("b", "own-1"));
  await putPlan(store, plan("a", "b"));
  await putWorkout(store, workout(3, "own-1", "b"));
  await putWorkout(store, { ...workout(1), name: "Renamed here" });
  await store.write([{ kind: "workout", id: uuid(202), value: null }]);

  server.data.presets[0]!.name = "Renamed on the web";
  server.data.exercises.push(garden);
  server.data.workouts.push(
    exerciseSessionResponseSchema.parse({
      type: "preset",
      id: uuid(900),
      entry_date: "2026-12-27",
      workout_preset_id: null,
      name: "From the web",
      description: null,
      notes: null,
      source: "manual",
      status: "completed",
      revision: 3,
      total_duration_minutes: 10,
      exercises: [
        {
          id: uuid(901),
          exercise_id: garden.id,
          duration_minutes: 10,
          superset_group: null,
          sets: [
            {
              id: 900,
              set_number: 1,
              set_type: "normal",
              reps: 5,
              weight: 60,
              duration: null,
              distance: null,
              rest_time: null,
              rpe: null,
              completed_at: null,
            },
          ],
          exercise_snapshot: { name: garden.name, category: garden.category },
        },
      ],
    }),
  );
  server.requests.length = 0;
  return { store, db, server };
}

/** A second phone that has nothing, on the server of the scene after its run. */
async function newcomer() {
  const { store, server } = await scene();
  await runAll(store, server);
  server.requests.length = 0;
  mockIds = 0;
  return { ...(await newPhone()), server };
}

/**
 * Without the numbers that the server gives to a set or a day and the revision of a workout, which
 * a second save of the same changes.
 */
function serverOf({ data }: Server) {
  return JSON.parse(
    JSON.stringify(data, (_, value: unknown) => {
      if (value === null || typeof value !== "object") return value;
      if ("revision" in value) return { ...value, revision: undefined };
      if (!("set_number" in value || "day_of_week" in value)) return value;
      return { ...value, id: undefined };
    }),
  ) as unknown;
}

async function phoneOf(store: LocalStore) {
  const rows = (await store.rows()).map(({ kind, id, value }) => ({ kind, id, value }));
  const links = (await store.links()).map(({ kind, id, link }) => ({
    kind,
    id,
    serverId: link!.serverId,
    state: link!.state,
  }));
  return { rows, links };
}

/**
 * The server of an app that stops at request number `at`, after the server did the work or before.
 * No later request gets out, as some parts ask again when an answer is missing.
 */
function stoppingAt(server: SyncServer, at: number, isDone: boolean): SyncServer {
  let count = 0;
  const wrapped = Object.entries(server).map(([name, call]) => [
    name,
    async (...args: unknown[]) => {
      count += 1;
      if (count > at || (count === at && !isDone)) throw new NoAnswerError("Stopped");
      const answer = await (call as (...a: unknown[]) => Promise<unknown>)(...args);
      if (count === at) throw new NoAnswerError("Stopped");
      return answer;
    },
  ]);
  return Object.fromEntries(wrapped) as SyncServer;
}

const WRITES = [
  "createExercise",
  "savePreset",
  "removePreset",
  "savePlan",
  "removePlan",
  "createWorkout",
  "updateWorkout",
  "deleteWorkout",
  "deleteEntry",
  "feedback",
];
const writesIn = (server: Server) => server.requests.filter((r) => WRITES.includes(r));

test("sends everything first and then reads", async () => {
  const { store, server } = await scene();
  expect(await run(store, server)).toEqual({ more: false });
  const first = (name: string) => server.requests.indexOf(name);
  const order = [
    "createExercise",
    "savePreset",
    "savePlan",
    "createWorkout",
    "removePreset",
    "history",
  ];
  expect(order.map(first)).toEqual(order.map(first).sort((a, b) => a - b));
  expect(order.map(first)).not.toContain(-1);
  // The reads of the plan come between, and nothing is sent after them
  const afterRemove = server.requests.slice(first("removePreset") + 1);
  expect(afterRemove.filter((r) => WRITES.includes(r))).toEqual([]);
  expect(afterRemove.indexOf("presets")).toBeLessThan(afterRemove.indexOf("history"));
});

test("a routine that was deleted leaves the plan on the server before its preset goes", async () => {
  const { store, server } = await scene();
  const gone = server.data.presets.find((p) => p.name === "Routine c")!.id;
  let planned: unknown[] = [];
  await run(store, {
    ...server,
    removePreset: (id) => {
      planned = server.data.plans.flatMap((p) => p.assignments!.map((a) => a.workout_preset_id));
      return server.removePreset(id);
    },
  });
  expect(planned).toHaveLength(2);
  expect(planned).not.toContain(gone);
  expect(server.data.presets.map((p) => p.id)).not.toContain(gone);
});

test("brings in what was made and changed elsewhere", async () => {
  const { store, server } = await scene();
  await runAll(store, server);
  expect(await store.get("workout", uuid(900))).toMatchObject({ name: "From the web" });
  expect(await store.get("routine", "a")).toMatchObject({ name: "Renamed on the web" });
});

test("says that there is more until the history is complete", async () => {
  const { store, server } = await scene();
  expect(await run(store, server)).toEqual({ more: false });
  const phone = await newPhone();
  expect(await run(phone.store, server)).toEqual({ more: true });
});

test("the second and the third run send nothing", async () => {
  const { store, server } = await scene();
  await runAll(store, server);
  for (let i = 0; i < 2; i += 1) {
    server.requests.length = 0;
    await run(store, server);
    expect(writesIn(server)).toEqual([]);
  }
});

test.each([
  ["a phone with changes", scene],
  ["a new phone", newcomer],
])(
  "a stop at any request of %s gives the same as no stop",
  async (_name, make) => {
    const clean = await make();
    await runAll(clean.store, clean.server);
    const server = serverOf(clean.server);
    const phone = await phoneOf(clean.store);
    const count = clean.server.requests.length;
    expect(count).toBeGreaterThan(3);

    for (let at = 1; at <= count; at += 1) {
      for (const isDone of [false, true]) {
        const stopped = await make();
        const at_ = `request ${at} ${isDone ? "done" : "not sent"}`;
        await expect(runAll(stopped.store, stoppingAt(stopped.server, at, isDone))).rejects.toThrow(
          "Stopped",
        );
        await runAll(stopped.store, stopped.server);
        expect([at_, serverOf(stopped.server)]).toEqual([at_, server]);
        expect([at_, await phoneOf(stopped.store)]).toEqual([at_, phone]);
        closeAll();
      }
    }
  },
  60_000,
);
test("two phones: a delete on one stays on that one", async () => {
  const a = await newPhone();
  const b = await newPhone();
  const server = fakeServer();
  for (const n of [1, 2, 3]) await putWorkout(a.store, workout(n));
  await runAll(a.store, server);
  await runAll(b.store, server);
  expect(await b.store.list("workout")).toHaveLength(3);

  await b.store.write([{ kind: "workout", id: uuid(201), value: null }]);
  await runAll(b.store, server);
  await runAll(a.store, server);
  await runAll(b.store, server);
  expect(server.data.workouts).toHaveLength(2);
  expect(await a.store.list("workout")).toHaveLength(3);
  expect(await b.store.list("workout")).toHaveLength(2);
});

describe("a part that fails", () => {
  test.each([
    [401, "exercises"],
    [403, "createExercise"],
    [403, "createWorkout"],
    [429, "savePreset"],
  ] as const)("%i from %s stops the run and goes up", async (status, method) => {
    const { store, server } = await scene();
    server.failNext(method, status);
    await expect(run(store, server)).rejects.toMatchObject({ statusCode: status });
    expect(server.requests.at(-1)).toBe(method);
  });

  test("no answer stops the run", async () => {
    const { store, server } = await scene();
    server.loseNext("savePreset");
    await expect(run(store, server)).rejects.toThrow("No answer");
    expect(server.requests.at(-1)).toBe("savePreset");
  });

  test("a request without an answer is told from other errors", async () => {
    const fetched = jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("offline"));
    const server = { address: "https://example.invalid", key: "" };
    await expect(request("/api", { server })).rejects.toBeInstanceOf(NoAnswerError);
    fetched.mockRestore();
  });

  test("an answer that can't be read doesn't keep the workouts from being sent", async () => {
    const { store, server } = await scene();
    const unread = new SyntaxError("Not what we expect");
    // An edited routine is compared with its preset, so the routines fail
    await putRoutine(store, routine("a", BENCH, PLANK));
    const broken = { ...server, presets: () => Promise.reject(unread) };
    await expect(run(store, broken)).rejects.toBe(unread);
    expect(server.data.workouts.map((w) => w.id)).toContain(uuid(203));
    expect(server.requests).toContain("history");
    expect(server.requests).not.toContain("removePreset");
  });

  test("exercises: the rest still runs, without what needs the new one", async () => {
    const { store, server } = await scene();
    server.failNext("createExercise", 500);
    await expect(run(store, server)).rejects.toBeInstanceOf(ApiError);
    // Routine b and workout 3 have the exercise that has no id yet
    expect(server.data.presets.map((p) => p.name)).not.toContain("Routine b");
    expect(server.data.workouts.map((w) => w.id)).not.toContain(uuid(203));
    // The plan of the server is still the old one, so the preset of c stays
    expect(server.requests).not.toContain("removePreset");
    expect(server.requests).toContain("updateWorkout");
    expect(server.requests).toContain("history");

    server.requests.length = 0;
    await run(store, server);
    expect(server.requests.indexOf("savePlan")).toBeLessThan(
      server.requests.indexOf("removePreset"),
    );
  });

  test.each(["savePreset", "savePlan"] as const)(
    "%s: no preset is removed and the plan isn't read",
    async (method) => {
      const { store, server } = await scene();
      server.failNext(method, 500);
      await expect(run(store, server)).rejects.toMatchObject({ statusCode: 500 });
      expect(server.requests).not.toContain("removePreset");
      expect(server.requests.at(-1)).not.toBe("presets");
      expect(await store.get("routine", "a")).toMatchObject({ name: "Routine a" });
      expect(server.requests).toContain("createWorkout");
      expect(server.requests).toContain("history");
    },
  );

  test("the first of two errors goes up", async () => {
    const { store, server } = await scene();
    server.failNext("createExercise", 500);
    server.failNext("history", 502);
    await expect(run(store, server)).rejects.toMatchObject({ statusCode: 500 });
  });
});
