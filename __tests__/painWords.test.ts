import type { DayItem, TargetView } from "../src/core/targetTypes";
import { lighterToday } from "../src/screens/painWords";

const pain = (stays?: true) => ({ from: "pain", why: "It hurt.", stays }) as TargetView;

test("a pain says lighter only when something got lighter", () => {
  expect(lighterToday(pain(), undefined)).toBe("Lighter today");
  expect(lighterToday(pain(true), undefined)).toBeNull();
});

test("an exercise without a weight and with the reps as planned is not said to be lighter", () => {
  const item = { kind: "light" } as DayItem;
  const target = (kg: number, reps: number) =>
    ({
      sets: [{ kg, reps, seconds: null }],
      full: [{ kg, reps: 8, seconds: null }],
    }) as TargetView;
  expect(lighterToday(target(0, 8), item)).toBeNull();
  expect(lighterToday(target(0, 6), item)).toBe("Lighter today");
  expect(lighterToday(target(20, 8), item)).toBe("Lighter today");
});
