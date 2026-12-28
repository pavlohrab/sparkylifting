/** A pain that reaches the server after the workout did still reaches a second phone. */
import type { WorkoutRecord } from "../src/core/workoutTypes";
import type { LocalStore } from "../src/services/store/storeTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { ApiError } from "../src/sync/http";
import { pullWorkouts } from "../src/sync/pullWorkouts";
import { fakeServer } from "./helpers/fakeServer";
import {
  BENCH,
  closeAll,
  day,
  newPhone,
  setUp,
  sync,
  targetsOn,
  train,
  UPPER,
} from "./helpers/phone";

jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));

beforeEach(() => jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] }));
afterEach(() => {
  jest.useRealTimers();
  closeAll();
});

const HURT = { hurt: [{ key: BENCH, area: "shoulder" }] } as const;
const answers = () => ({ hurt: [...HURT.hurt] });

type Server = ReturnType<typeof fakeServer>;
const read = async (store: LocalStore, id: string) =>
  (await store.get<WorkoutRecord>("workout", id))!;
const benchOf = (w: WorkoutRecord) => w.exercises.find((e) => e.key === BENCH)!;
const benchKg = async (store: LocalStore, n: number) =>
  (await targetsOn(store, n, UPPER))[BENCH]!.sets.map(({ kg }) => kg);
const asked = (server: Server) => server.requests.filter((r) => r === "readFeedback").length;
const stateOf = async (store: LocalStore, account = "user") =>
  (await store.get<{ open?: { id: string }[] }>("setting", `pull:${account}`))!;
const openIds = async (store: LocalStore) => ((await stateOf(store)).open ?? []).map((o) => o.id);

/** Phone B reads between the create of phone A and its feedback. A sends the feedback only later. */
async function between(hurt = answers()) {
  const a = await newPhone();
  await setUp(a);
  await train(a, 2, UPPER, {}, () => ({ kg: 40, reps: 10 }));
  const server = fakeServer();
  await sync(a, server, 2);
  const b = await newPhone();
  await sync(b, server, 2);

  const id = await train(a, 5, UPPER, hurt, () => ({ kg: 40, reps: 10 }));
  server.loseNext("createWorkout");
  await expect(sync(a, server, 5)).rejects.toThrow("No answer");
  await sync(b, server, 5);
  expect(benchOf(await read(b, id)).pain).toBeNull();
  return { a, b, server, id };
}

test("the second phone gets the pain later and holds the weight down", async () => {
  const { a, b, server, id } = await between();
  const before = await read(b, id);
  await sync(a, server, 5);
  await sync(b, server, 6);

  const after = await read(b, id);
  expect(benchOf(after).pain).not.toBeNull();
  expect({ ...after, exercises: after.exercises.map((e) => ({ ...e, pain: null })) }).toEqual({
    ...before,
    feel: "ok",
  });
  const c = await newPhone();
  await sync(c, server, 6);
  const held = await benchKg(b, 8);
  expect(held).toEqual(await benchKg(c, 8));
  expect(Math.max(...held)).toBeLessThan(40);

  expect(await b.waiting("user", "workout")).toEqual([]);
  expect(await openIds(b)).toEqual([]);
  const sent = server.requests.length;
  await sync(b, server, 6);
  expect(server.requests.slice(sent).filter((r) => /update|^feedback|create/.test(r))).toEqual([]);
});

test("what was changed on the second phone stays, and the pain is added", async () => {
  const { a, b, server, id } = await between();
  const taken = await read(b, id);
  const corrected: WorkoutRecord = {
    ...taken,
    feel: "easy",
    exercises: taken.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((set) => ({ ...set, reps: 7 })),
    })),
  };
  await b.write([{ kind: "workout", id, value: corrected }]);
  await sync(a, server, 5);
  // Only the pull: the change still waits to be sent
  await pullWorkouts(b, server, "user", day(6));

  const after = await read(b, id);
  expect(after.feel).toBe("easy");
  expect(benchOf(after).sets.map((s) => s.reps)).toEqual(
    benchOf(corrected).sets.map((s) => s.reps),
  );
  expect(benchOf(after).pain).not.toBeNull();
  expect(await b.waiting("user", "workout")).toHaveLength(1);

  await sync(b, server, 6);
  expect(server.data.feedback[id]!.session!.difficulty).toBe("too_easy");
  expect(server.data.feedback[id]!.exercises!.some((e) => e.pain)).toBe(true);
  const there = server.data.workouts.find((w) => w.id === id)!;
  expect(there.type === "preset" && there.exercises[0]!.sets[0]!.reps).toBe(7);
});

test.each(["first the pull", "first the send"])(
  "an exercise that was removed on the second phone keeps the pain (%s)",
  async (order) => {
    const { a, b, server, id } = await between();
    const taken = await read(b, id);
    const rest = taken.exercises.filter((e) => e.key !== BENCH);
    await b.write([{ kind: "workout", id, value: { ...taken, exercises: rest } }]);
    await sync(a, server, 5);
    if (order === "first the pull") await pullWorkouts(b, server, "user", day(6));
    await sync(b, server, 6);

    const pain = benchOf(await read(b, id)).pain!;
    expect(benchOf(await read(b, id)).sets).toEqual([]);
    expect(pain.after).toBe(0);
    expect(pain.bar.map((s) => s.kg)).toContain(40);
    expect(server.data.feedback[id]!.exercises!.some((e) => e.pain)).toBe(true);
    expect(Math.max(...(await benchKg(b, 8)))).toBeLessThan(40);
  },
);

test("a workout with nothing but the pain comes in when the pain does", async () => {
  const server = fakeServer();
  const a = await newPhone();
  await setUp(a);
  await train(a, 2, UPPER, {}, () => ({ kg: 40, reps: 10 }));
  await sync(a, server, 2);
  const b = await newPhone();
  await sync(b, server, 2);
  const id = "10000000-0000-4000-8000-000000000999";
  const first = server.data.workouts[0]!;
  if (first.type !== "preset") throw new Error("Not a workout");
  server.data.workouts.push({
    ...first,
    id,
    entry_date: day(5),
    exercises: [{ ...first.exercises[0]!, id: "e-pain", sets: [] }],
  });
  await sync(b, server, 5);
  expect(await b.row("workout", id)).toBeNull();
  server.data.feedback[id] = {
    session: null,
    exercises: [{ exercise_entry_id: "e-pain", difficulty: null, pain: true }],
  };
  await sync(b, server, 6);
  expect((await read(b, id)).exercises[0]!.pain).not.toBeNull();
  expect(await openIds(b)).toEqual([]);
});

/** `count` workouts without feedback on the server, taken by a phone on day `n`. */
async function without(count: number, n = 5) {
  const a = await newPhone();
  await setUp(a);
  const server = fakeServer();
  await train(a, 2, UPPER, {}, () => ({ kg: 40, reps: 10 }));
  await sync(a, server, 2);
  const first = server.data.workouts[0]!;
  if (first.type !== "preset") throw new Error("Not a workout");
  server.data.feedback = {};
  server.data.workouts = Array.from({ length: count }, (_, i) => ({
    ...first,
    id: `w${i}`,
    entry_date: `2025-12-${String(31 - i).padStart(2, "0")}`,
    exercises: first.exercises.map((e) => ({ ...e, id: `${e.id}-${i}` })),
  }));
  const b = await newPhone();
  await sync(b, server, n);
  server.requests.length = 0;
  const pass = (on: number, s: Server = server, account = "user") =>
    pullWorkouts(b, s, account, day(on));
  return { b, server, pass };
}

test("a pass asks for ten, the newest first", async () => {
  const { server, pass } = await without(12);
  const ids: string[] = [];
  const readFeedback = (id: string) => (ids.push(id), server.readFeedback(id));
  await pass(6, { ...server, readFeedback });
  expect(ids).toEqual(["w0", "w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8", "w9"]);
});

test("it asks for three days after the workout came in", async () => {
  const { b, server, pass } = await without(1);
  await pass(8);
  expect(asked(server)).toBe(1);
  await pass(9);
  expect(asked(server)).toBe(1);
  expect(await openIds(b)).toEqual([]);
});

test("a workout that is older than 28 days isn't asked for again", async () => {
  // 31 December is 28 days before 28 January, 30 December is 29
  const { b } = await without(2, 28);
  expect(await openIds(b)).toEqual(["w0"]);
});

test("a refused request leaves it for the next pass and stops nothing else", async () => {
  const { b, server, pass } = await without(2);
  server.data.feedback["w1"] = { session: { difficulty: "too_hard", pain: true } };
  const readFeedback = async (id: string) => {
    if (id === "w0") throw new ApiError(500, "");
    return server.readFeedback(id);
  };
  await pass(6, { ...server, readFeedback });
  expect((await read(b, "w1")).pain).toBe(true);
  expect(await openIds(b)).toEqual(["w0"]);
  server.loseNext("readFeedback");
  await expect(pass(6)).rejects.toThrow("No answer");
  expect(await openIds(b)).toEqual(["w0"]);
});

test("a deleted workout leaves the list without a request", async () => {
  const { b, server, pass } = await without(1);
  await b.write([{ kind: "workout", id: "w0", value: null }]);
  await pass(6);
  expect(asked(server)).toBe(0);
  expect(await openIds(b)).toEqual([]);
});

test("another account asks nothing of the first one's list", async () => {
  const { server, pass } = await without(1);
  const other = fakeServer();
  await pass(6, other, "other");
  expect(asked(other)).toBe(0);
  expect(asked(server)).toBe(0);
});

test("a pull that is cut off after the workout still asks for it later", async () => {
  const { server } = await without(1);
  const c = await newPhone();
  await expect(
    pullWorkouts(
      c,
      {
        ...server,
        history: async (page) => {
          const answer = await server.history(1);
          if (page === 2) throw new ApiError(500, "");
          return { ...answer, pagination: { ...answer.pagination, hasMore: true } };
        },
      },
      "user",
      day(6),
    ),
  ).rejects.toThrow(ApiError);
  expect(await openIds(c)).toEqual(["w0"]);
});

test.each(["in time", "late"])(
  "a pain before the first set holds the weight down on the second phone (%s)",
  async (when) => {
    const a = await newPhone();
    await setUp(a);
    await train(a, 2, UPPER, {}, () => ({ kg: 40, reps: 10 }));
    const server = fakeServer();
    await sync(a, server, 2);
    const b = await newPhone();
    await sync(b, server, 2);

    const workouts = liveWorkout(a, liveBody(a, mockExercises()), {
      set: async () => {},
      exact: async () => true,
      openExactSettings: async () => {},
    });
    const hurtBeforeAny = async (n: number) => {
      jest.setSystemTime(new Date(`${day(n)}T10:00:00.000Z`));
      await workouts.start(UPPER, day(n), []);
      await workouts.hurts(BENCH, "shoulder", day(n));
      await workouts.finish({ feel: "ok", hurt: "no", repeat: [] }, day(n));
    };
    await hurtBeforeAny(4);
    await sync(a, server, 4);
    await sync(b, server, 4);
    await hurtBeforeAny(5);
    if (when === "late") {
      server.loseNext("createWorkout");
      await expect(sync(a, server, 5)).rejects.toThrow("No answer");
      await sync(b, server, 5);
    }
    await sync(a, server, 5);
    await sync(b, server, 6);

    expect(Math.max(...(await benchKg(a, 8)))).toBeLessThan(40);
    expect(await benchKg(b, 8)).toEqual(await benchKg(a, 8));
  },
);

test("what both have gets the feel and the pain too, also what may have arrived", async () => {
  const { a, b, server, id } = await between();
  type Seen = { feel: string | null; exercises: WorkoutRecord["exercises"] };
  type Original = { base: Seen; sent?: Seen[] };
  const link = async () => (await b.findLink("user", "workout", id))!.link!;
  const before = await link();
  const original = before.original as Original;
  const seeded = { ...original, sent: [original.base] };
  await b.write(
    [],
    [{ account: "user", kind: "workout", id, link: { ...before, original: seeded } }],
  );
  await sync(a, server, 5);
  await sync(b, server, 6);

  const after = (await link()).original as Original;
  for (const one of [after.base, ...after.sent!]) {
    expect(one.feel).toBe("ok");
    expect(one.exercises.find((e) => e.key === BENCH)!.pain).not.toBeNull();
  }
});
