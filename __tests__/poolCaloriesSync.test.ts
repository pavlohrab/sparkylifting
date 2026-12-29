import type { DoneExercise, WorkoutRecord } from "../src/core/workoutTypes";
import { fromSession } from "../src/sync/fromSession";
import { withTheirs } from "../src/sync/keepTheirs";
import { merge, snapshotOf } from "../src/sync/mergeWorkout";
import type { PresetSessionResponse } from "../src/sync/serverTypes";
import { toSession } from "../src/sync/workouts";

const at = (minutes: number) =>
  new Date(Date.UTC(2026, 11, 29, 10) + minutes * 60_000).toISOString();

const swum = (n: number, key: string, rpe: number | null): DoneExercise => ({
  ...{ entryId: `entry-${n}`, key, name: "Freestyle", supersetGroup: null, pain: null },
  ...{ state: null, program: false, planned: 1, asked: null, full: null },
  sets: [
    {
      ...{ kg: 0, reps: null, seconds: null, meters: 200, warmup: false, setType: null },
      ...{ restSeconds: 20, rir: null, rpe, startedAt: at(n * 5), completedAt: at(n * 5 + 4) },
    },
  ],
});

const swim = (rpe: number | null, more: Partial<WorkoutRecord> = {}): WorkoutRecord => ({
  ...{ id: "w", date: "2026-12-29", startedAt: at(0), finishedAt: at(30), name: "Evening" },
  ...{ sport: "swim", routineId: null, feel: null, pain: false },
  exercises: [swum(1, "pool:easy", rpe), swum(2, "pool:steady", rpe)],
  ...more,
});

const keyOf = (id: string) => id;
const sent = (w: WorkoutRecord) => toSession(w, (key) => key, null);
/** The answer of the server to it. A part without calories gets a guess. */
const there = (w: WorkoutRecord) =>
  ({
    ...sent(w),
    ...{ type: "preset", status: "completed", total_duration_minutes: 30, created_at: at(0) },
    exercises: sent(w).exercises!.map((e) => ({
      calories_burned: 99,
      ...e,
      exercise_snapshot: { name: "Freestyle" },
      sets: e.sets!.map((set) => ({ set_type: "normal", ...set })),
    })),
  }) as unknown as PresetSessionResponse;
const back = (w: WorkoutRecord) => fromSession(there(w), null, keyOf, () => null) as WorkoutRecord;
const calories = (list: object[]) =>
  list.map((e) => (e as { calories_burned?: number }).calories_burned);

test("the first part carries the calories, and the server guesses none for the others", () => {
  expect(calories(sent(swim(5, { kcal: 180 })).exercises!)).toEqual([180, 0]);
  expect(calories(sent(swim(5, { kcal: 0 })).exercises!)).toEqual([0, 0]);
});

test("the intensity and the calories come back", () => {
  const read = back(swim(9, { kcal: 180 }));
  expect(read.exercises.map(({ sets }) => sets[0]!.rpe)).toEqual([9, 9]);
  expect(read.kcal).toBe(180);
});

test("a swim from the version before is the same on both sides and gets no calories", () => {
  const old = swim(null);
  expect(calories(sent(old).exercises!)).toEqual([undefined, undefined]);
  const read = back(old);
  expect(read.kcal).toBeUndefined();
  expect(merge(old, snapshotOf(read), snapshotOf(old), [])).toEqual(old);
});

test("new calories go with changed meters, and a number of the web stays with another name", () => {
  const before = swim(7, { kcal: 180 });
  const changed = swim(7, { kcal: 90 });
  changed.exercises[1]!.sets[0]!.meters = 50;
  const send = (w: WorkoutRecord, server: PresetSessionResponse) =>
    calories(withTheirs(w, server, sent(w).exercises!, keyOf));
  expect(send(changed, there(before))).toEqual([90, 0]);
  const web = there(before);
  Object.assign(web.exercises[0]!, { calories_burned: 250 });
  expect(send({ ...before, name: "Morning" }, web)).toEqual([250, 0]);
});
