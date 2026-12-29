/** The rules and the examples of r4-speed-rules.md. */
import { PARTS } from "../src/core/poolParts";
import type { PoolPart } from "../src/core/poolTypes";
import { type DonePart, nextPool } from "../src/core/swim";
import { isLastTime, speedRest, targetText, withSpeedRest } from "../src/core/swimSpeed";

const fast = (more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS.fast.usual,
  meters: 25,
  intensity: 100,
  restSeconds: 60,
  ...more,
});
const aim = (seconds: number, over?: true) => ({
  target: { seconds, part: "fast" as const, meters: 25, intensity: 100, pool: 25 },
  ...(over && {}),
});
const all = (parts: PoolPart[], last?: number): DonePart[] =>
  parts.map((part) => ({ ...part, done: part.repeats, ok: true, ...(last && { last }) }));
const about = {
  ...{ feel: null, hurt: null, metersDone: 0, longestIn30Days: 0 },
  ...{ level: 100 as const, goal: "speed" as const, poolMeters: 25, speedSwims: 0 },
};
const next = (part: PoolPart, last?: number, more = {}) =>
  nextPool([part], all([part], last), { ...about, ...more });

test("all done without a time gets one more repeat", () => {
  const got = next(fast({ repeats: 8 }));
  expect(got.parts[0]!.repeats).toBe(9);
  expect(got.why).toBe("You did all 8, so next time you swim 9 × 25 m. Rest 60 seconds.");
});

test("the first time of the last one is the target", () => {
  const got = next(fast({ repeats: 9 }), 27);
  expect(got.parts[0]).toMatchObject({ repeats: 9, target: { seconds: 27 } });
  expect(got.why).toBe("Your last one took 27 seconds. Aim for that or less next time.");
});

test("a full part with the target met gets fewer and faster", () => {
  const got = next(fast({ repeats: 10, ...aim(27) }), 27);
  expect(got.parts[0]).toMatchObject({ repeats: 8, target: { seconds: 26 } });
  expect(got.why).toBe(
    "You swam the last of 10 in 27 seconds. Next time, swim 8 × 25 m and aim for 26 seconds.",
  );
});

test("the second swim in a row over the target makes it a second longer", () => {
  const first = next(fast({ repeats: 8, ...aim(26) }), 28);
  expect(first.parts[0]).toMatchObject({ repeats: 8, target: { seconds: 26, over: true } });
  const second = next(first.parts[0]!, 28);
  expect(second.parts[0]).toMatchObject({ repeats: 8, target: { seconds: 27 } });
  expect(second.parts[0]!.target).not.toHaveProperty("over");
  expect(second.why).toBe("26 seconds is still too fast, so next time you aim for 27.");
});

test("two seconds under the target sets a new one", () => {
  const got = next(fast({ repeats: 8, ...aim(27) }), 24);
  expect(got.parts[0]).toMatchObject({ repeats: 8, target: { seconds: 25 } });
});

test("a part that was not finished gets more rest, up to twice", () => {
  const part = fast({ meters: 50, repeats: 4, restSeconds: 120 });
  const got = nextPool([part], [{ ...part, done: 3, ok: false }], about);
  expect(got.parts[0]).toMatchObject({ repeats: 4, restSeconds: 135 });
  expect(got.why).toBe(
    "You did 3 of 4, so next time you rest 15 seconds longer. Everything else stays the same.",
  );
  const long = { ...part, restSeconds: 240 };
  const same = nextPool([long], [{ ...long, done: 3, ok: false }], about);
  expect(same.parts[0]!.restSeconds).toBe(240);
});

test("too hard, or a third speed swim in a week, changes nothing", () => {
  for (const more of [{ feel: "hard" as const }, { speedSwims: 2 }]) {
    const got = next(fast({ repeats: 8 }), 20, more);
    expect(got.parts).toEqual([fast({ repeats: 8 })]);
    expect(got.kind).toBe("same");
  }
});

test("a part that was skipped gets no more rest", () => {
  const parts = [fast({ repeats: 8 }), { ...PARTS.kick.usual, repeats: 4 }];
  const done = all(parts).with(0, { ...parts[0]!, done: 0, ok: false });
  expect(nextPool(parts, done, about)).toMatchObject({ parts, kind: "same" });
});

test("of two speed parts the shorter one goes on, by its own time, and is named", () => {
  const parts = [fast({ repeats: 6, intensity: 90 }), fast({ repeats: 4, meters: 25 })];
  const done = all(parts).map((part, i) => ({ ...part, last: [30, 26][i]! }));
  const got = nextPool(parts, done, about);
  expect(got.parts).toEqual([parts[0], { ...parts[1], ...aim(26) }]);
  expect(got.why).toMatch(/ This is for freestyle\.$/);
});

test("a full rest also when a part gets another distance by hand", () => {
  const was = fast({ meters: 25, restSeconds: 60 });
  expect(withSpeedRest({ ...was, meters: 50 }, 100, was).restSeconds).toBe(120);
  const own = { ...was, restSeconds: 90 };
  expect(withSpeedRest({ ...own, meters: 50 }, 100, own).restSeconds).toBe(90);
});

test("a sprint of 15 m that a public pool makes 25 m asks for no last time", () => {
  const now = fast();
  expect(isLastTime({ now, planned: fast({ meters: 15 }) })).toBe(false);
  expect(isLastTime({ now, planned: now })).toBe(true);
});

test("a target of another pool isn't said", () => {
  const part = fast(aim(27));
  expect(targetText(part, 25)).toBe("Aim for 27 seconds on the last one.");
  expect(targetText(part, 50)).toBe("");
});

test("no more than 10 repeats and 250 m of speed", () => {
  const parts = [fast({ meters: 50, repeats: 3 }), fast({ repeats: 4 })];
  const got = nextPool(parts, all(parts), about);
  expect(got.parts).toEqual(parts);
  expect(got.kind).toBe("same");
});

test("a changed distance clears the target", () => {
  const got = next(fast({ meters: 50, repeats: 3, ...aim(27) }), 55);
  expect(got.parts[0]!.target).toMatchObject({ seconds: 55, meters: 50 });
});

test("only speed parts change, and a speed routine without one grows as endurance", () => {
  const steady = { ...PARTS.steady.usual, repeats: 3 };
  const parts = [steady, fast({ repeats: 8 })];
  expect(nextPool(parts, all(parts), about).parts.map((p) => p.repeats)).toEqual([3, 9]);
  expect(nextPool([steady], all([steady]), about).parts[0]!.repeats).toBe(4);
});

test("the rest of a speed part is set from the usual one, and one of your own stays", () => {
  expect([15, 25, 50].map(speedRest)).toEqual([45, 60, 120]);
  const usual = { ...PARTS.fast.usual, intensity: 100 as const };
  expect(withSpeedRest(usual, 100).restSeconds).toBe(60);
  expect(withSpeedRest({ ...usual, restSeconds: 30 }, 100).restSeconds).toBe(30);
});
