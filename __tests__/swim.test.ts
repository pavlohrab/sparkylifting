import { nextPool, steadyPace, type DonePart, type SwimResult } from "../src/core/swim";
import type { PoolPart } from "../src/core/poolTypes";

const easy: PoolPart = { part: "easy", repeats: 1, meters: 200, restSeconds: 0 };
const steady = (repeats: number, meters: number, restSeconds: number): PoolPart => ({
  part: "steady",
  repeats,
  meters,
  restSeconds,
});

const swum = (parts: PoolPart[]): DonePart[] =>
  parts.map((part) => ({ ...part, done: part.repeats, ok: true }));

const fine: SwimResult = {
  feel: "ok",
  hurt: null,
  metersDone: 800,
  longestIn30Days: 1600,
  level: 200,
};

const next = (parts: PoolPart[], result: Partial<SwimResult> = {}) =>
  nextPool(parts, swum(parts), { ...fine, ...result });

test("a 200 m in 3:40 and a 400 m in 7:36 give a steady pace of 1:58", () => {
  expect(steadyPace(220, 456)).toBe(118);
});

test("everything done gives one more repeat, then less rest, then repeats twice as long", () => {
  const more = next([easy, steady(6, 100, 20), easy]);
  expect(more.kind).toBe("up");
  expect(more.parts).toEqual([easy, steady(7, 100, 20), easy]);

  const less = next([easy, steady(10, 100, 20)]);
  expect(less.kind).toBe("up");
  expect(less.parts).toEqual([easy, steady(10, 100, 15)]);

  const longer = next([easy, steady(10, 100, 10)]);
  expect(longer.kind).toBe("up");
  expect(longer.parts).toEqual([easy, steady(5, 200, 30)]);

  const full = next([easy, steady(10, 100, 10)], { level: 400 });
  expect(full.kind).toBe("same");
  expect(full.parts).toEqual([easy, steady(10, 100, 10)]);
});

test("too hard, not finished, or far longer than the last 30 days changes nothing", () => {
  const parts = [easy, steady(6, 100, 20)];
  const unchanged = { kind: "same", parts };
  expect(next(parts, { feel: "hard" })).toMatchObject(unchanged);
  const short = [swum(parts)[0]!, { ...parts[1]!, done: 5, ok: true }];
  expect(nextPool(parts, short, fine)).toMatchObject(unchanged);
  expect(next(parts, { metersDone: 1200, longestIn30Days: 1000 })).toMatchObject(unchanged);
  // Both limits have to be passed: 10% and 50 m.
  expect(next(parts, { metersDone: 1100, longestIn30Days: 1000 }).kind).toBe("up");
  expect(next(parts, { metersDone: 450, longestIn30Days: 400 }).kind).toBe("up");
});

test("pain makes the hard parts shorter", () => {
  const result = next([easy, steady(6, 100, 20)], { hurt: "Shoulder" });
  expect(result.kind).toBe("less");
  expect(result.parts).toEqual([easy, steady(4, 100, 20)]);
});

test("pain does not say shorter when no part can get shorter", () => {
  const result = next([easy, steady(2, 100, 20)], { hurt: "Knee" });
  expect(result).toMatchObject({ kind: "same", parts: [easy, steady(2, 100, 20)] });
  expect(result.why).toBe("Your knee hurt, so we add nothing. Stop if it hurts again.");
});

test("the medley stays 100 m", () => {
  const parts: PoolPart[] = [
    { part: "medley", repeats: 4, meters: 100, restSeconds: 25 },
    { part: "strokes", repeats: 7, meters: 25, restSeconds: 15 },
  ];
  expect(next(parts)).toMatchObject({ kind: "same", parts });
});

test("the pace test is only for someone who swims 400 m", () => {
  const full: PoolPart[] = [{ part: "medley", repeats: 99, meters: 100, restSeconds: 10 }];
  const why = (level: SwimResult["level"]) => next(full, { level }).why;
  expect(why(100)).toBe("This routine is as long as it gets. Choose a harder one.");
  expect(why(400)).toBe(
    "This routine is as long as it gets. Choose a harder one, or do the pace test.",
  );
});
