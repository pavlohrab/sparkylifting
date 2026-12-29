/** A set that was added during a workout counts in what is said, and changes no weight. */
import { byId } from "../src/catalog/types";
import { momentOf } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import { addSet, changeSet, tick } from "../src/core/running";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const BENCH = "barbell-bench-press";
const routine = {
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift" as const },
  exercises: [{ ...routineExercise(byId(BENCH)!), sets: 3, repsMin: 8, repsMax: 12 }],
};

beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 9, 1, 10) }));
afterEach(() => jest.useRealTimers());

const nextDay = () => jest.setSystemTime(Date.now() + 2 * 86_400_000);
const today = () => momentOf(new Date()).day;

/** The same numbers in every run. */
const random = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

/** `added` sets come on top of the planned ones, and the first `ticked` are done. */
async function train(workout: WorkoutServices, added: number, ticked: number, kg: number, r = 10) {
  nextDay();
  await workout.start(routine, today(), []);
  const { entryId } = workout.running()!.session.exercises[0]!;
  for (let i = 0; i < added; i++) {
    await workout.change((now) => ({
      ...now,
      session: addSet(now.session, entryId, `add-${++mockIds}`),
    }));
  }
  const sets = workout.running()!.session.exercises[0]!.sets.filter((set) => !set.warmup);
  for (const { id } of sets.slice(0, ticked)) {
    await workout.change((now) => ({
      ...now,
      session: tick(changeSet(now.session, id, { kg, reps: r }), id, new Date().toISOString()),
    }));
  }
  await workout.finish({ feel: null, hurt: null, repeat: [] }, today());
}

const said = async (workout: WorkoutServices) => {
  nextDay();
  return (await workout.prepare(routine, today(), [])).targets[BENCH]!;
};

test("2 ticked after a fourth set was added are 2 of 4", async () => {
  const workout = mockWorkout(mockStore(), mockBody());
  await train(workout, 0, 3, 40);
  await train(workout, 1, 2, 40);
  expect((await said(workout)).why).toContain("You did 2 of 4 sets");
});

/** A store that reads as before there was a count of the added sets. */
const without = (store: LocalStore) =>
  new Proxy(store, {
    get:
      (target, name: keyof LocalStore) =>
      async (...args: unknown[]) => {
        const found = await (target[name] as (...a: unknown[]) => unknown).apply(target, args);
        return found === undefined
          ? found
          : JSON.parse(JSON.stringify(found, (key, value) => (key === "had" ? undefined : value)));
      },
  });

test("the next weight stays as it was, over random workouts", async () => {
  const seen: unknown[] = [];
  for (let seed = 1; seed <= 40; seed++) {
    jest.setSystemTime(new Date(2026, 9, 1, 10));
    const next = random(seed * 977);
    const store = mockStore();
    const workout = mockWorkout(store, mockBody());
    for (let day = 0; day < 6; day++) {
      const added = Math.floor(next() * 3);
      const ticked = Math.floor(next() * (4 + added));
      const kg = 30 + 2.5 * Math.floor(next() * 5);
      await train(workout, added, ticked, kg, 6 + Math.floor(next() * 8));
      const { sets } = await said(workout);
      const old = await mockWorkout(without(store), mockBody()).prepare(routine, today(), []);
      expect(sets).toEqual(old.targets[BENCH]!.sets);
      seen.push(sets);
    }
  }
  if (process.env.GOLDEN) require("fs").writeFileSync(process.env.GOLDEN, JSON.stringify(seen));
});
