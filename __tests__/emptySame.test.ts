/** An exercise that is added to an empty workout is as one that the workout was started with. */
import { byId } from "../src/catalog/types";
import { type Injury, type InjuryArea, momentOf } from "../src/core/body";
import { type RoutineExercise, routineExercise } from "../src/core/routineTypes";
import { tick } from "../src/core/running";
import { mockBody } from "../src/services/mockBody";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import type { WorkoutServices } from "../src/services/workoutTypes";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `new-${++mockIds}` }));

const own = { id: "own-1", name: "My press", muscles: null, equipment: [], metric: "weight" };
const LIFTS: RoutineExercise[] = [
  ...["barbell-bench-press", "barbell-overhead-press", "barbell-squat", "pull-up", "plank"].flatMap(
    (id) => {
      const found = byId(id);
      return found ? [routineExercise(found)] : [];
    },
  ),
  routineExercise(own as Parameters<typeof routineExercise>[0]),
];
const AREAS: InjuryArea[] = ["shoulder", "knee", "arm"];
const keyOf = (e: RoutineExercise) => e.catalogId ?? e.ownId!;
const routine = (id: string, exercises: RoutineExercise[]) => ({
  ...{ id, name: "Workout", folder: null, sport: "lift" as const, exercises },
});
const today = () => momentOf(new Date()).day;
const later = (days: number) => jest.setSystemTime(Date.now() + days * 86_400_000);
const random = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 5, 1, 10) }));
afterEach(() => jest.useRealTimers());

/** What a person sees and what is saved later, without the new ids. */
function seen(workout: WorkoutServices, key: string) {
  const r = workout.running()!;
  return {
    live: r.session.exercises
      .filter((e) => e.key === key)
      .map(({ entryId: _, sets, ...e }) => ({ ...e, sets: sets.map(({ id: __, ...set }) => set) })),
    target: r.day.targets[key],
    item: r.day.items.find((one) => one.key === key),
    changes: r.day.changes.filter((one) => one.key === key),
    state: r.states[key],
    planned: r.planned[key],
    asPlanned: r.asPlanned,
  };
}

test("weights, sets and reasons are the same, over random pasts", async () => {
  const froms = new Set<string>();
  let out = 0;
  for (let seed = 1; seed <= 60; seed++) {
    jest.setSystemTime(new Date(2026, 5, 1, 10));
    const next = random(seed * 7919);
    const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)]!;
    const store = mockStore();
    let workout = mockWorkout(store, mockBody());
    for (let day = 0; day < 4; day++) {
      const e = pick(LIFTS);
      const result = await workout.start(routine("past", [e]), today(), [keyOf(e)]);
      if (result.state === "started") {
        const live = workout.running()!.session.exercises[0]!;
        const kg = 20 + 2.5 * Math.floor(next() * 8);
        for (const { id } of live.sets.slice(0, 1 + Math.floor(next() * 4))) {
          await workout.change((r) => ({
            ...r,
            session: tick(
              {
                ...r.session,
                exercises: r.session.exercises.map((one) => ({
                  ...one,
                  sets: one.sets.map((set) => (set.id === id && e.stepKg ? { ...set, kg } : set)),
                })),
              },
              id,
              new Date().toISOString(),
            ),
          }));
        }
        const hurt = next() < 0.3 ? [{ key: keyOf(e), area: pick(AREAS) }] : null;
        await workout.finish({ feel: pick([null, "ok", "hard"]), hurt, repeat: [] }, today());
      }
      later(pick([1, 2, 5, 25, 70]));
    }
    const injury: Injury = {
      ...{ id: "i", area: pick(AREAS), side: "left", cleared: null, to: null },
      from: momentOf(new Date(Date.now() - 86_400_000)),
    };
    if (next() < 0.4) workout = mockWorkout(store, mockBody({ injuries: [injury] }));
    const [e, other] = [pick(LIFTS), pick(LIFTS)];
    const key = keyOf(e);
    for (const asPlanned of [false, true]) {
      const first = await workout.start(routine("a", [e]), today(), asPlanned ? [key] : []);
      const started = first.state === "started" ? seen(workout, key) : null;
      await workout.discard();

      await workout.start(routine("b", []), today(), []);
      const added = await workout.add(e, today(), asPlanned);
      if (!started) {
        out++;
        expect(added).toMatchObject({ state: "left-out" });
        expect(first).toMatchObject({ items: [(added as { item: unknown }).item] });
        expect(workout.running()!.session.exercises).toEqual([]);
      } else {
        froms.add(started.target!.from);
        expect(seen(workout, key)).toEqual(started);
        // One more changes nothing in the first one
        await workout.add(other, today(), false);
        expect(seen(workout, key)).toEqual(started);
      }
      await workout.discard();
    }
  }
  // It has met pains, breaks and exercises that the body leaves out
  expect([...froms]).toEqual(expect.arrayContaining(["pain", "light"]));
  expect(out).toBeGreaterThan(0);
});
