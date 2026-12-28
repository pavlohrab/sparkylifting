/** A set ticked without a weight: it is not 0 kg anywhere, and stays without one. */
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { changesOf } from "../src/screens/ChangeSets";
import { brief } from "../src/screens/FinishNext";

const set = (kg: number) => ({ kg, reps: 8, seconds: null, warmup: false });

test("next time says only the reps of a set without a weight", () => {
  expect(brief([set(0), set(20)])).toBe("8 reps, 20 kg × 8");
  expect(brief([set(0), set(0)])).toBe("8, 8");
});

test("a correction keeps a set without a weight so, and erasing a weight is no 0", () => {
  const workout = {
    exercises: [{ entryId: "e", sets: [set(0), set(20)] }],
  } as unknown as WorkoutRecord;
  expect(changesOf(workout, { "e:0": { kg: "", amount: "9" } })).toEqual([
    { entryId: "e", sets: [{ ...set(0), reps: 9 }, set(20)] },
  ]);
  expect(changesOf(workout, { "e:1": { kg: "", amount: "8" } })).toBeNull();
});
