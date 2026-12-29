/** Train and the page of a machine read the whole log, so a long one must not be read over and over. */
import type { Entry } from "../src/cardio/core";
import { standing } from "../src/cardio/core/rules/length";
import { liftDays } from "../src/core/painCap";
import type { WorkoutRecord } from "../src/core/workoutTypes";

const MANY = 1000;

test("the length on a machine reads 1,000 workouts a few times each", () => {
  let reads = 0;
  const log = Array.from({ length: MANY }, (_, i) => ({
    ...{ id: "tread-walk-20m", machine: "tread", planned: 1200, done: 1200, steps: [] },
    ...{ feel: "ok", hurt: null },
    get day() {
      reads++;
      return i * 2;
    },
  })) as unknown as Entry[];
  expect(standing("tread", log, MANY * 2).min).toBe(20);
  expect(reads).toBeLessThan(MANY * 50);
});

test("putting 1,000 lifts in order parses no days", () => {
  const all = Array.from({ length: MANY }, (_, i) => {
    const date = new Date(Date.UTC(2024, 0, 1 + ((i * 7) % MANY))).toISOString().slice(0, 10);
    const exercises = [{ key: "bench", pain: null, planned: 0, sets: [] }];
    return { id: `${i}`, date, startedAt: `${date}T10:00:00.000Z`, feel: null, exercises };
  }) as unknown as WorkoutRecord[];
  const parse = jest.spyOn(Date, "parse");
  const days = liftDays(all, "bench").map(({ date }) => date);
  const count = parse.mock.calls.length;
  parse.mockRestore();
  expect(days).toEqual([...days].sort());
  expect(count).toBeLessThan(MANY);
});
