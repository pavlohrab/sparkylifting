import type { LiftDay } from "../src/core/painCap";
import type { TargetSet } from "../src/core/targetTypes";
import { wayBack } from "../src/core/wayBack";

const START = Date.UTC(2025, 0, 1);
const dateOf = (day: number): string =>
  new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const three = (kg: number): TargetSet[] => [1, 2, 3].map(() => ({ kg, reps: 5, seconds: null }));

const FULL = three(100);
const LIGHTER = three(60);

/** A day that was asked for lighter and done, unless `more` says something else. */
function on(day: number, more: Partial<LiftDay> = {}): LiftDay {
  const asked = more.asked === undefined ? LIGHTER : more.asked;
  return {
    ...{ key: "barbell-back-squat", pain: null, program: false, planned: 3, state: null },
    ...{ date: dateOf(day), at: `${dateOf(day)}T10:00:00.000Z`, good: true, hard: false },
    ...{ asked, full: FULL, sets: (asked ?? FULL).map((set) => ({ ...set, warmup: false })) },
    ...more,
  };
}

const before = on(0, { asked: FULL });
const hurt = { pain: { after: 1, bar: [] }, good: false };
const missing = { sets: [{ kg: 60, reps: 5, seconds: null, warmup: false }] };
const at = (history: LiftDay[], day: number) => wayBack(history, dateOf(day));
const partAt = (history: LiftDay[], day: number) => at(history, day)?.part ?? 1;

/** A good day in each of these weeks, because 3 weeks without one are a second break. */
const weekly = (day: number, weeks: number): LiftDay[] =>
  Array.from({ length: weeks }, (_, index) => on(day + 7 * index));

/** 14 weeks away, so 60 % on day 98 and 7 weeks on the way. */
const BACK = 98;
const back = on(BACK);
const afterWeeks = (weeks: number): number => 0.6 + (0.4 * weeks) / 7;

it.each([
  [20, null, null],
  [21, 0.8, 3],
  [27, 0.8, 3],
  [28, 0.7, 4],
  [83, 0.7, 11],
  [84, 0.6, 12],
  [364, 0.6, 52],
  [365, 0.5, 52],
  [900, 0.5, 128],
])("after %i days", (days, part, weeks) => {
  const expected = part === null ? null : { part, weeksAway: weeks, tooHard: false };
  expect(at([before], days)).toEqual(expected);
});

it.each([
  [28, 2],
  [35, 3],
  [83, 6],
  [84, 6],
  [98, 7],
  [364, 12],
  [365, 12],
])("after %i days it takes %i weeks", (days, weeks) => {
  const history = [before, ...weekly(days, weeks)];
  expect(partAt(history, days + 7 * weeks - 1)).toBeLessThan(1);
  expect(at(history, days + 7 * weeks)).toBeNull();
});

it("is over after one good day when the break was under 4 weeks", () => {
  expect(at([before, on(21)], 22)).toBeNull();
  const hard = [before, on(21, { hard: true })];
  expect(at(hard, 41)).toEqual({ part: 0.8, weeksAway: null, tooHard: true });
  expect(at([...hard, on(24)], 26)).toBeNull();
});

it("goes up evenly, once in each full week", () => {
  const history = [before, back];
  for (const [days, weeks] of [
    [0, 0],
    [6, 0],
    [7, 1],
    [13, 1],
    [14, 2],
  ] as const) {
    expect(partAt(history, BACK + days)).toBeCloseTo(afterWeeks(weeks));
  }
  expect(at(history, BACK + 7)).toMatchObject({ weeksAway: null, tooHard: false });
});

it.each<[string, Partial<LiftDay>, boolean]>([
  ["too hard", { hard: true }, true],
  ["with a set missing", missing, false],
  ["with a pain", hurt, false],
])("stays after a day %s, and counts on from the next day", (_name, more, tooHard) => {
  const history = [before, back, on(BACK + 7), on(BACK + 14, more)];
  expect(at(history, BACK + 28)).toMatchObject({ tooHard });
  expect(partAt(history, BACK + 28)).toBeCloseTo(afterWeeks(2));
  history.push(on(BACK + 28));
  expect(partAt(history, BACK + 34)).toBeCloseTo(afterWeeks(2));
  expect(partAt(history, BACK + 35)).toBeCloseTo(afterWeeks(3));
  expect(at(history, BACK + 35)).toMatchObject({ tooHard: false });
});

it("stays when the exercise came twice and one of them wasn't good", () => {
  const twice = [on(BACK, missing), on(BACK)];
  for (const days of [twice, twice.toReversed()]) {
    expect(partAt([before, ...days], BACK + 14)).toBeCloseTo(0.6);
  }
});

describe("a day at the full target", () => {
  it("ends it when it was good", () => {
    expect(at([before, back, on(BACK + 3, { asked: FULL })], BACK + 5)).toBeNull();
    expect(at([before, on(BACK, { asked: FULL })], BACK + 3)).toBeNull();
  });

  it("changes nothing when it was too hard", () => {
    const history = [before, back, on(BACK + 7, { asked: FULL, hard: true })];
    expect(at(history, BACK + 14)).toMatchObject({ weeksAway: null, tooHard: false });
    expect(partAt(history, BACK + 14)).toBeCloseTo(afterWeeks(2));
  });

  it("leaves the first part when it was the first day and too hard", () => {
    const history = [before, on(BACK, { asked: FULL, hard: true })];
    expect(at(history, BACK + 14)).toEqual({ part: 0.6, weeksAway: null, tooHard: false });
  });
});

it("ends with a workout from another app", () => {
  expect(at([before, back, on(BACK + 3, { asked: null })], BACK + 5)).toBeNull();
  expect(at([before, on(BACK, { asked: null })], BACK + 5)).toBeNull();
});

describe("a second break", () => {
  // At the last workout 3 of 7 weeks are done
  const history = [before, back, on(BACK + 7), on(BACK + 14), on(BACK + 21)];

  it("starts from the part that was reached", () => {
    const again = BACK + 21 + 35;
    expect(at(history, again)).toMatchObject({ weeksAway: 5, tooHard: false });
    expect(partAt(history, again)).toBeCloseTo(afterWeeks(3) * 0.7);
    // 4 weeks were left, and half of 5 weeks is 3
    history.push(...weekly(again, 7));
    expect(partAt(history, again + 48)).toBeLessThan(1);
    expect(at(history, again + 49)).toBeNull();
  });

  it("is never under half, and takes 12 weeks at most", () => {
    const early = [before, back];
    const again = BACK + 300;
    expect(partAt(early, again)).toBe(0.5);
    early.push(...weekly(again, 12));
    expect(partAt(early, again + 83)).toBeLessThan(1);
    expect(at(early, again + 84)).toBeNull();
  });

  it("takes its time also when it was short", () => {
    const early = [before, back];
    expect(partAt(early, BACK + 21)).toBe(0.5);
    early.push(...weekly(BACK + 21, 9));
    // 7 weeks were left, and half of 3 weeks is 2
    expect(partAt(early, BACK + 21 + 62)).toBeLessThan(1);
    expect(at(early, BACK + 21 + 63)).toBeNull();
  });
});

it("follows a deleted workout", () => {
  const between = on(90, { asked: FULL });
  expect(at([before, between], BACK)).toBeNull();
  expect(partAt([before], BACK)).toBe(0.6);
});

it("knows nothing without a workout, and a day without a set isn't one", () => {
  expect(at([], 5)).toBeNull();
  expect(partAt([before, on(90, { sets: [] })], BACK)).toBe(0.6);
});

it("doesn't count a workout after today, as after a flight to another time zone", () => {
  expect(at([before, on(BACK + 1)], BACK)).toMatchObject({ part: 0.6, weeksAway: 14 });
  // A pain counts already, and no week has gone by
  expect(at([before, on(BACK + 1, hurt)], BACK)).toMatchObject({ part: 0.6, weeksAway: null });
});
