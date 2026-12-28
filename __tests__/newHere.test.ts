/** How much a phone may ask for an exercise that was never done on it. */
import { newHere } from "../src/core/newHere";
import type { LiftDay } from "../src/core/painCap";
import type { DayItem, TargetSet, TargetView } from "../src/core/targetTypes";
import { lift } from "./helpers/phone";

const BENCH = "barbell-bench-press";
const sets = (...kg: number[]): TargetSet[] =>
  kg.map((one) => ({ kg: one, reps: 8, seconds: null }));
const elsewhere = (date: string, ...kg: (number | [number, string])[]): LiftDay => ({
  ...{ key: BENCH, date, at: `${date}T10:00:00.000Z`, good: true, hard: false },
  ...{ pain: null, program: false, planned: kg.length, asked: null, full: null, state: null },
  sets: kg.map((each) => {
    const [weight, setType] = typeof each === "number" ? [each, null] : each;
    return { kg: weight, reps: 8, seconds: null, warmup: false, setType };
  }),
});
const view = (full: TargetSet[], today = full): TargetView => ({
  ...{ sets: today, full, why: "Why.", from: "rule", pains: 0 },
});
const kgOf = (list: TargetSet[]) => list.map(({ kg }) => kg);
const capped = (
  history: LiftDay[],
  target = view(sets(45, 45, 45)),
  key = BENCH,
  item: DayItem | null = null,
) => newHere(target, item, lift(key), history, "2026-01-09");

test("a drop set of the last time doesn't lower the set in its place", () => {
  const last = elsewhere("2026-01-05", 40, 40, [30, "drop"], 40);
  expect(kgOf(capped([last]).sets)).toEqual([40, 40, 40]);
});

test("a last set without a weight doesn't let its set go up", () => {
  const last = elsewhere("2026-01-05", 40, 40, 0);
  expect(kgOf(capped([last]).sets)).toEqual([40, 40, 40]);
});

test("a last time without any weight leaves the one before it to count", () => {
  const history = [elsewhere("2026-01-02", 40, 40, 40), elsewhere("2026-01-05", 0, 0, 0)];
  expect(kgOf(capped(history).sets)).toEqual([40, 40, 40]);
});

test("a lighter day stays lighter than the last time", () => {
  const item: DayItem = {
    ...{ key: BENCH, kind: "light", muscle: "chest", why: "Old.", ask: null },
    ...{ because: "Your left shoulder has just healed", sets: sets(40, 40, 40) },
  };
  const light = { ...view(sets(45, 45, 45), sets(40, 40, 40)), from: "day" as const };
  const got = capped([elsewhere("2026-01-05", 40, 40, 40)], light, BENCH, item);
  expect(kgOf(got.full)).toEqual([40, 40, 40]);
  expect(kgOf(got.sets)).toEqual([35, 35, 35]);
  expect(got.why).toBe("Your left shoulder has just healed, so do 35 kg today.");
});

test("an assisted machine gets no less help than the last time", () => {
  const got = capped(
    [elsewhere("2026-01-05", 30, 30, 30)],
    view(sets(25, 25, 35)),
    "assisted-pull-up",
  );
  expect(kgOf(got.sets)).toEqual([30, 30, 35]);
});

test("an exercise without a weight stays as it is", () => {
  const target = view(sets(0, 0, 0));
  expect(capped([elsewhere("2026-01-05", 0, 0, 0)], target, "push-up")).toBe(target);
});
