/** The body is read often, so old cardio workouts aren't worked out each time. */
import * as rules from "../src/cardio/core/rules/muscles";
import { withCardio } from "../src/services/cardioTired";

const TODAY = "2026-03-20";
const run = (ago: number) => ({
  ...{ uid: `r${ago}`, id: "run", machine: "run", name: "Hill run", date: TODAY, done: 1800 },
  day: Date.parse(TODAY) / 86_400_000 - ago,
  steps: [{ sec: 1800, effort: 5, run: true }],
});

test("only the last days are worked out, and the legs of yesterday stay tired", () => {
  const worked = jest.spyOn(rules, "notRested");
  const old = Array.from({ length: 50 }, (_, i) => run(i + 3));
  expect(withCardio({}, [...old, run(1)], TODAY).quads).toEqual({ daysLeft: 1, from: "Hill run" });
  expect(worked).toHaveBeenCalledTimes(1);
});
