/** A swim counts for the muscles on the same scale as cardio. */
import { levelIn, overview } from "../src/core/overview";
import { loadsArea, PARTS, poolMinutes } from "../src/core/poolParts";
import type { PoolPart } from "../src/core/poolTypes";

const tenMinutes = (part: PoolPart["part"]): PoolPart => ({
  ...{ part, repeats: 10, seconds: 60, restSeconds: 30 },
});

test.each([
  ["easy", 3],
  ["scull", 3],
  ["steady", 6],
  ["four", 12],
  ["counter", 12],
  ["egg", 12],
  ["sprint", 20],
] as const)("ten minutes of %s are %s for a main muscle", (part, weighted) => {
  const main = PARTS[part].main[0]!;
  expect(poolMinutes([tenMinutes(part)], 120)[main]).toBeCloseTo(weighted);
});

test("a swim that felt hard counts its easy and steady parts one effort higher", () => {
  const of = (part: PoolPart["part"]) =>
    poolMinutes([{ ...tenMinutes(part), hard: true }], 120)[PARTS[part].main[0]!];
  expect(of("easy")).toBeCloseTo(6);
  expect(of("steady")).toBeCloseTo(12);
  expect(of("four")).toBeCloseTo(12);
  expect(of("sprint")).toBeCloseTo(20);
});

test("the builder keeps plain minutes", () => {
  expect(poolMinutes([tenMinutes("sprint")], 120, { plain: true }).lats).toBeCloseTo(10);
});

test("the muscles of a part follow the study", () => {
  expect(PARTS.easy.main).toEqual(["lats", "chest", "triceps"]);
  expect(PARTS.shoot.main).toEqual(["chest", "triceps", "quads"]);
  expect(PARTS.kick.helping).toEqual(["glutes", "hamstrings", "calves", "shins"]);
});

test("an injured muscle closes the same parts as before", () => {
  expect(loadsArea("steady", "chest")).toBe(true);
  expect(loadsArea("side", "abs")).toBe(true);
  expect(loadsArea("easy", "chest")).toBe(false);
});

test("rest is judged as before", () => {
  const minutes = poolMinutes([tenMinutes("egg")], 120, { rest: true });
  expect(minutes.quads).toBeCloseTo(30);
  expect(minutes.glutes).toBeCloseTo(12);
  expect(poolMinutes([tenMinutes("easy")], 120, { rest: true }).chest).toBeCloseTo(4);
});

test("pool and cardio are added up, and lifting never", () => {
  const { lats } = overview({ lats: 2 }, { lats: 8 }, { lats: 8 });
  expect(lats).toMatchObject({ lift: 1, pool: 1, cardio: 1 });
  expect(levelIn("all", lats)).toBe(2);
  expect(levelIn("cardio", lats)).toBe(1);
});
