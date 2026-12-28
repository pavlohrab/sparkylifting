import {
  fromPoolSession,
  poolExercise,
  toPoolSession,
  type PoolSet,
} from "../src/core/poolSession";
import type { PoolPart } from "../src/core/poolTypes";
import type { DonePart } from "../src/core/swim";

const ENDED = "2026-03-04T18:10:00.000Z";
const PACE = 120;

const swum = (part: PoolPart): DonePart => ({ ...part, done: part.repeats, ok: true });

const steady = swum({ part: "steady", repeats: 2, meters: 50, restSeconds: 30 });
const egg = swum({ part: "egg", repeats: 6, seconds: 30, restSeconds: 20 });
const jumps = swum({ part: "jump", repeats: 5, seconds: 20, reps: 4, restSeconds: 60 });
const easy = swum({ part: "easy", repeats: 1, meters: 200, restSeconds: 0 });

const session = (...parts: DonePart[]) => toPoolSession(parts, "polo", ENDED, PACE);
const times = (sets: PoolSet[]) =>
  sets.map((set) => [set.startedAt.slice(11, 19), set.completedAt.slice(11, 19)]);

test("2 × 50 m at 2:00 with 30 s of rest are two sets that end with the visit", () => {
  const [entry, ...others] = toPoolSession([steady], "swim", ENDED, PACE);
  expect(others).toEqual([]);
  expect(entry).toEqual({
    exercise: {
      sourceId: "pool:steady",
      name: "Steady freestyle",
      healthActivityType: "swimming_pool",
    },
    sets: [
      {
        meters: 50,
        seconds: null,
        reps: null,
        restSeconds: 30,
        startedAt: "2026-03-04T18:07:30.000Z",
        completedAt: "2026-03-04T18:08:30.000Z",
      },
      {
        meters: 50,
        seconds: null,
        reps: null,
        restSeconds: 30,
        startedAt: "2026-03-04T18:09:00.000Z",
        completedAt: "2026-03-04T18:10:00.000Z",
      },
    ],
  });
});

test("a slower stroke takes longer than the steady pace", () => {
  // Backstroke is 15 s per 100 m slower, so 100 m take 135 s
  const back = swum({ part: "back", repeats: 1, meters: 100, restSeconds: 0 });
  expect(times(session(back)[0]!.sets)).toEqual([["18:07:45", "18:10:00"]]);
});

test("in a visit with four parts no two sets overlap, and the rest is between them", () => {
  const sets = session(steady, egg, jumps, easy).flatMap((entry) => entry.sets);
  expect(sets).toHaveLength(14);
  expect(sets.at(-1)!.completedAt).toBe(ENDED);
  sets.forEach((set, i) => {
    const start = Date.parse(set.startedAt);
    expect(Date.parse(set.completedAt)).toBeGreaterThan(start);
    const before = sets[i - 1];
    if (before) {
      expect(start - Date.parse(before.completedAt)).toBe(before.restSeconds * 1000);
    }
  });
});

test("a part by time or by repeats has its seconds and no meters", () => {
  const [held, jumped] = session(egg, jumps);
  expect(held!.sets[0]).toMatchObject({ meters: null, seconds: 30, reps: null });
  expect(jumped!.sets[0]).toMatchObject({ meters: null, seconds: 20, reps: 4 });
});

test("only the repeats that were done are sets", () => {
  expect(session({ ...egg, done: 3 })[0]!.sets).toHaveLength(3);
  // The finish of a swim gives a part with repeats left as not ok
  expect(session({ ...egg, done: 3, ok: false })[0]!.sets).toHaveLength(3);
});

test("a part that isn't ticked gives nothing and takes no time", () => {
  const open = [
    { ...egg, ok: false },
    { ...egg, done: 0, ok: false },
  ];
  expect(session(...open)).toEqual([]);
  expect(session(steady, ...open)).toEqual(session(steady));
});

test("in water polo every exercise is its own, with water polo as its activity", () => {
  expect(poolExercise("easy", "polo")).toEqual({
    sourceId: "pool:easy:polo",
    name: "Easy freestyle",
    healthActivityType: "water_polo",
  });
  expect(poolExercise("easy", "swim")).toEqual({
    sourceId: "pool:easy",
    name: "Easy freestyle",
    healthActivityType: "swimming_pool",
  });
});

test.each(["swim", "polo"] as const)("a %s comes back with the same parts", (sport) => {
  // The easy part is there twice, at the start and at the end
  const parts = [easy, steady, egg, jumps, easy];
  expect(fromPoolSession(toPoolSession(parts, sport, ENDED, PACE))).toEqual(parts);
});

test("an exercise that isn't ours is left out", () => {
  const [entry] = session(steady);
  const named = (sourceId: string) => ({ ...entry!, exercise: { ...entry!.exercise, sourceId } });
  const unknown = ["", "steady", "pool:", "pool:nothing", "pool:toString", "pool:easy:gym", "a:b"];
  expect(fromPoolSession([...unknown.map(named), entry!])).toEqual([steady]);
});

test("sets that were changed on the server keep what each of them says", () => {
  const [entry] = session(steady);
  const [first, second] = entry!.sets;
  const none = { ...first!, meters: 0, seconds: 0, reps: 0 };
  // The time of a length isn't a part of its dose
  const sets = [{ ...first!, seconds: 61 }, second!, { ...second!, meters: 25 }, none];
  expect(fromPoolSession([{ ...entry!, sets }])).toEqual([
    steady,
    { part: "steady", repeats: 1, meters: 25, restSeconds: 30, done: 1, ok: true },
  ]);
  expect(fromPoolSession([{ ...entry!, sets: [] }])).toEqual([]);
});
