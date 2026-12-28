import type { TargetView } from "../src/core/targetTypes";
import { lighterToday } from "../src/screens/painWords";

const pain = (why: string) => ({ from: "pain", why }) as TargetView;

test("a pain says lighter only when something got lighter", () => {
  expect(lighterToday(pain("Lighter now, because it hurts."), undefined)).toBe("Lighter today");
  expect(lighterToday(pain("Skip it or swap it today."), undefined)).toBeNull();
  expect(
    lighterToday(pain("It hurt last time. Use an empty bar, or a lighter one."), undefined),
  ).toBeNull();
});
