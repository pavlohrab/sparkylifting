import { levelIn, overview } from "../src/core/overview";
import { workedInMinutes } from "../src/core/saved";

test.each([
  [0, 0],
  [0.5, 1],
  [4.5, 1],
  [5, 2],
  [9.5, 2],
  [10, 3],
])("%s sets is level %s", (sets, level) => {
  expect(overview({ chest: sets }, {}).chest).toEqual({ lift: level, pool: 0 });
});

test.each([
  [0.2, 0],
  [0.3, 1],
  [11.9, 1],
  [12, 2],
  [29.9, 2],
  [30, 3],
])("%s minutes in the pool is level %s", (minutes, level) => {
  expect(overview({}, { lats: minutes }).lats).toEqual({ lift: 0, pool: level });
});

test("Everything shows the higher one and never adds them", () => {
  const { chest, lats, abs } = overview({ chest: 6, lats: 1 }, { chest: 15, lats: 40 });
  expect(levelIn("all", chest)).toBe(2);
  expect(levelIn("all", lats)).toBe(3);
  expect(levelIn("lift", lats)).toBe(1);
  expect(levelIn("pool", lats)).toBe(3);
  expect(levelIn("all", abs)).toBe(0);
});

test("Finish shows no muscle that Progress calls Nothing", () => {
  expect(workedInMinutes({ calves: 0.6, quads: 0.27 })).toEqual({ calves: "main" });
});
