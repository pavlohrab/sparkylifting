import type { TargetView } from "../src/core/targetTypes";
import { lighterToday } from "../src/screens/painWords";

const pain = (stays?: true) => ({ from: "pain", why: "It hurt.", stays }) as TargetView;

test("a pain says lighter only when something got lighter", () => {
  expect(lighterToday(pain(), undefined)).toBe("Lighter today");
  expect(lighterToday(pain(true), undefined)).toBeNull();
});
