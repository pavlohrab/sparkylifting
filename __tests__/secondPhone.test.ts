/** A new phone on a server that already has everything. */
import { musclesOf } from "../src/core/body";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import type { BodyServices } from "../src/services/bodyTypes";
import { liveBody } from "../src/services/liveBody";
import { toFeedback } from "../src/sync/workouts";
import { mockExercises } from "../src/services/mockExercises";
import type { LocalStore } from "../src/services/store/storeTypes";
import { fakeServer } from "./helpers/fakeServer";
import {
  BENCH,
  closeAll,
  CORE,
  day,
  lift,
  newPhone,
  PLANK,
  PRESS,
  setUp,
  sync,
  targetsOn,
  train,
  UPPER,
  workoutIds,
} from "./helpers/phone";

jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn(async () => null) }));

beforeEach(() => jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] }));
afterEach(() => {
  jest.useRealTimers();
  closeAll();
});

async function twoPhones(
  sessions: (old: Awaited<ReturnType<typeof newPhone>>) => Promise<void>,
  on = 9,
) {
  const old = await newPhone();
  await setUp(old);
  await sessions(old);
  const server = fakeServer();
  await sync(old, server, on);
  const phone = await newPhone();
  await sync(phone, server, on);
  return { old, phone, server };
}

const numbers = (targets: Awaited<ReturnType<typeof targetsOn>>, key: string) =>
  targets[key]!.sets.map(({ kg, reps, seconds }) => ({ kg, reps, seconds }));

test("gets the same workouts, plan, routines and next targets", async () => {
  const { old, phone } = await twoPhones(async (store) => {
    await train(store, 2, UPPER, {}, (_, key) => ({ kg: key === BENCH ? 40 : 25, reps: 12 }));
    await train(store, 3, CORE, {}, () => ({ seconds: 30 }));
    await train(store, 5, UPPER, { feel: "easy" });
    await train(store, 8, CORE);
  });

  expect(await workoutIds(phone)).toEqual(await workoutIds(old));
  expect(await workoutIds(phone)).toHaveLength(4);
  expect(await phone.get("plan", "current")).toEqual(await old.get("plan", "current"));
  expect(await phone.list("routine")).toEqual(expect.arrayContaining(await old.list("routine")));
  expect(await phone.list("routine")).toHaveLength(2);

  for (const [routine, keys] of [
    [UPPER, [BENCH, PRESS]],
    [CORE, [PLANK]],
  ] as const) {
    const before = await targetsOn(old, 9, routine);
    const after = await targetsOn(phone, 9, routine);
    for (const key of keys) expect(numbers(after, key)).toEqual(numbers(before, key));
  }
});

test("training on it once adds one workout to the server", async () => {
  const { phone, server } = await twoPhones(async (store) => {
    await train(store, 2, UPPER, {}, () => ({ kg: 40 }));
    await train(store, 3, CORE);
  });
  const routine = (await phone.list<typeof UPPER>("routine")).find((r) => r.id === UPPER.id)!;
  await train(phone, 9, routine);
  await sync(phone, server, 9);
  expect(server.data.workouts).toHaveLength(3);
  expect(server.data.presets).toHaveLength(2);
  expect(server.data.exercises).toHaveLength(3);
});

test("gets a pain of the last weeks, and the hurt lift is not heavier there", async () => {
  const { old, phone } = await twoPhones(async (store) => {
    await train(store, 2, UPPER, {}, () => ({ kg: 40, reps: 12 }));
    await train(store, 5, UPPER, { hurt: [{ key: BENCH, area: "shoulder" }] });
  });
  const hurtIn = async (store: typeof old) =>
    (await store.list<WorkoutRecord>("workout")).flatMap((w) =>
      w.exercises.flatMap((e) => (e.pain ? [e.key] : [])),
    );
  expect(await hurtIn(phone)).toEqual([BENCH]);

  const before = numbers(await targetsOn(old, 9, UPPER), BENCH);
  const after = numbers(await targetsOn(phone, 9, UPPER), BENCH);
  expect(before[0]!.kg).toBeLessThan(40);
  after.forEach((set, i) => expect(set.kg).toBeLessThanOrEqual(before[i]!.kg));
});

test("gets a pain that is older than four weeks, and is not heavier for it", async () => {
  const { old, phone } = await twoPhones(async (store) => {
    await train(store, 1, UPPER, {}, (_, key) => ({ kg: key === BENCH ? 40 : 30, reps: 12 }));
    await train(store, 2, UPPER, { hurt: [{ key: BENCH, area: "shoulder" }] });
    await train(store, 27, UPPER, {}, (_, key) => (key === BENCH ? { kg: 40 } : {}));
  }, 31);

  const kgOn = async (store: typeof old) =>
    numbers(await targetsOn(store, 31, UPPER), BENCH).map(({ kg }) => kg);
  expect(await kgOn(old)).toEqual([35, 35, 35]);
  expect(await kgOn(phone)).toEqual([35, 35, 35]);
});

/** What the person adds on the new phone. */
async function added(phone: LocalStore, what: (body: BodyServices) => Promise<unknown>) {
  const body = liveBody(phone, mockExercises());
  await what(body);
}
const at = (n: number) => ({ day: day(n), at: `${day(n)}T11:30:00.000Z` });
const base = async (store: LocalStore) => {
  await train(store, 1, UPPER, {}, (_, key) => ({ kg: key === BENCH ? 40 : 30, reps: 12 }));
};

test("after the pain was added on the new phone, the press is the old phone's", async () => {
  const { old, phone } = await twoPhones(async (store) => {
    await base(store);
    await train(store, 5, UPPER, { hurt: [{ key: BENCH, area: "shoulder" }] }, (_, key) =>
      key === PRESS ? { reps: 12 } : {},
    );
  });
  await added(phone, (body) => body.mark(musclesOf("shoulder"), "hurt", at(9)));

  const on = async (store: LocalStore) => numbers(await targetsOn(store, 9, UPPER), PRESS);
  expect(await on(phone)).toEqual(await on(old));
  // One step under the 30 kg of last time, because it loads the shoulder
  expect((await on(phone)).map(({ kg }) => kg)).toEqual([27.5, 27.5, 27.5]);
});

test("after the injury was added on the new phone, the bench is the old phone's", async () => {
  const injury = { area: "shoulder", side: "left", cleared: null, from: at(5) } as const;
  const { old, phone } = await twoPhones(async (store) => {
    await base(store);
    await liveBody(store, mockExercises()).addInjury(injury);
  });
  await added(phone, (body) => body.addInjury(injury));

  const before = numbers(await targetsOn(old, 9, UPPER), BENCH);
  expect(numbers(await targetsOn(phone, 9, UPPER), BENCH)).toEqual(before);
});

test("a pain elsewhere never brings the heavier weight of another routine", async () => {
  const exercises = [lift(BENCH), lift(PRESS)];
  const light = { ...UPPER, exercises };
  const heavy = { ...UPPER, id: "r3", name: "Heavy", exercises };
  const { phone } = await twoPhones(async (store) => {
    await store.write([
      { kind: "routine", id: heavy.id, value: heavy },
      {
        kind: "plan",
        id: "current",
        value: {
          ...{ start: day(1), order: [light.id, heavy.id], daysPerWeek: 2 },
          ...{ mode: "fixed", weekday: { [light.id]: 1, [heavy.id]: 4 } },
        },
      },
    ]);
    await train(store, 2, light, {}, () => ({ kg: 40 }));
    await train(store, 5, heavy, { hurt: [{ key: PRESS, area: "shoulder" }] }, () => ({ kg: 60 }));
  });
  const routines = await phone.list<typeof UPPER>("routine");
  const mine = routines.find((r) => r.name === light.name)!;
  const kg = numbers(await targetsOn(phone, 9, mine), BENCH).map((set) => set.kg);
  expect(kg).toEqual([40, 40, 40]);
});

describe("an exercise that was not yet done on the new phone", () => {
  const heavy = async (store: LocalStore) => {
    await train(store, 2, UPPER, { repeat: [BENCH] }, () => ({ kg: 40, reps: 12 }));
  };
  const bench = async (store: LocalStore, n: number) =>
    numbers(await targetsOn(store, n, UPPER), BENCH).map(({ kg }) => kg);
  const mine = async (phone: LocalStore) =>
    (await phone.list<typeof UPPER>("routine")).find((r) => r.id === UPPER.id)!;

  test("asks no more than was last done, also when the old phone held it back", async () => {
    const { old, phone } = await twoPhones(heavy);
    expect(await bench(old, 9)).toEqual([40, 40, 40]);
    expect(await bench(phone, 9)).toEqual([40, 40, 40]);
    expect((await targetsOn(phone, 9, UPPER))[BENCH]!.why).toBe(
      "Same weight as last time, until you have done it once on this phone.",
    );
  });

  test("goes up as usual after it was done once there", async () => {
    const { phone } = await twoPhones(heavy);
    await train(phone, 9, await mine(phone), {}, () => ({ reps: 12 }));
    expect(await bench(phone, 12)).toEqual([42.5, 42.5, 42.5]);
  });

  test("a lighter day there does not end it, and lowers nothing after it", async () => {
    const { phone } = await twoPhones(heavy);
    const body = liveBody(phone, mockExercises());
    await body.mark(musclesOf("shoulder"), "hurt", at(9));
    await train(phone, 9, await mine(phone), {}, () => ({ reps: 12 }));
    await body.unmark(musclesOf("shoulder"), at(12));
    const after = (await targetsOn(phone, 20, UPPER))[BENCH]!.full.map(({ kg }) => kg);
    expect(after).toEqual([40, 40, 40]);
  });
});

test("sends a pain that came before the first set of its exercise", () => {
  const pain = { after: 0, bar: [] };
  const record = { feel: null, pain: false, exercises: [{ pain, sets: [] }] };
  const sent = toFeedback(record as unknown as WorkoutRecord, ["entry"]);
  expect(sent?.exercises).toEqual([{ exercise_entry_id: "entry", difficulty: null, pain: true }]);
});
