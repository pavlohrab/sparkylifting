import type { DoneSet } from "../src/core/workoutTypes";
import { setText } from "../src/screens/pastWords";

const set = (reps: number): DoneSet => ({
  ...{ kg: 0, reps, seconds: null, warmup: false, meters: null, setType: null },
  ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: "x" },
});

test("one rep without weight is 1 rep, and more are reps", () => {
  expect(setText("pull-up", set(1))).toBe("1 rep");
  expect(setText("pull-up", set(2))).toBe("2 reps");
});
