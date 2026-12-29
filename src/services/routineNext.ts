/**
 * What an empty workout says at Finish about an exercise that is in a routine: what that routine
 * does next. It is `prepare` of the routine itself, so its card can't say something else.
 */
import { keyOf } from "../core/dayPlan";
import { byTurn } from "../core/week";
import type { TargetView } from "../core/targetTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import { livePlan } from "./livePlan";
import { liveRoutines } from "./liveRoutines";
import type { LocalStore } from "./store/storeTypes";
import type { DayView, WorkoutServices } from "./workoutTypes";

type Asked = {
  store: LocalStore;
  /** The empty workout, which is saved by now, and what was done in it. */
  id: string;
  keys: string[];
  /** Those with sets to repeat, which every routine takes. */
  repeated: string[];
  today: string;
  /** The day of the next time. */
  day: string;
  /** Works out the targets on a store. */
  open: (store: LocalStore) => Pick<WorkoutServices, "prepare">;
  /** `nextTime` for the view of a routine. */
  said: (view: DayView) => Promise<Record<string, TargetView>>;
};

/**
 * Reads each list once. Every routine is worked out twice, and a log of years takes long to read.
 * Nothing is written meanwhile.
 */
function readOnce(store: LocalStore): LocalStore {
  const lists = new Map<string, Promise<unknown[]>>();
  const once = async <T>(name: string, read: () => Promise<T[]>) => {
    const values = lists.get(name) ?? read();
    lists.set(name, values);
    // Its own array, which the one who asks may sort
    return [...(await values)] as T[];
  };
  return {
    ...store,
    list: <T>(kind: Parameters<LocalStore["list"]>[0]) => once(kind, () => store.list<T>(kind)),
    workoutsSince: (day) => once(`since ${day}`, () => store.workoutsSince(day)),
  };
}

/** Only the exercises for which the workout changes what a routine does next, by key. */
export async function routinesNext(asked: Asked): Promise<Record<string, TargetView>> {
  const { id, keys, repeated, today, day, open, said } = asked;
  const store = readOnce(asked.store);
  const plans = livePlan(store);
  const [all, plan, choice, history] = await Promise.all([
    liveRoutines(store).list(),
    plans.read(),
    plans.choice(today),
    plans.done("2000-01-01"),
  ]);
  const mine = await store.get<WorkoutRecord>("workout", id);
  const doneIn = (workout: WorkoutRecord | null, key: string) =>
    JSON.stringify(
      workout?.exercises
        .filter((done) => done.key === key)
        .flatMap(({ sets }) => sets.map(({ kg, reps, seconds }) => [kg, reps, seconds])),
    );
  // An earlier one with the same sets would hide what this one does
  const isAlike = (value: unknown) => {
    const workout = value as WorkoutRecord;
    if (workout.id === id) return true;
    if (workout.routineId !== null || !Array.isArray(workout.exercises)) return false;
    return workout.exercises.some(
      ({ key }) => keys.includes(key) && doneIn(workout, key) === doneIn(mine, key),
    );
  };
  const without: LocalStore = {
    ...store,
    list: async <T>(kind: Parameters<LocalStore["list"]>[0]) => {
      const values = await store.list<T>(kind);
      return kind === "workout" ? values.filter((value) => !isAlike(value)) : values;
    },
  };
  const found: Record<string, TargetView> = {};
  for (const routine of byTurn(all, plan, history, today, choice)) {
    if (routine.sport !== "lift") continue;
    const asks = routine.exercises.map(keyOf).filter((key) => keys.includes(key) && !found[key]);
    if (asks.length === 0) continue;
    const exercises = routine.exercises.filter((e) => asks.includes(keyOf(e)));
    const [view, before] = await Promise.all([
      open(store).prepare({ ...routine, exercises }, day, []),
      open(without).prepare({ ...routine, exercises }, day, []),
    ]);
    const targets = await said(view);
    for (const key of asks) {
      const counts =
        repeated.includes(key) ||
        JSON.stringify(view.targets[key]) !== JSON.stringify(before.targets[key]);
      if (counts && targets[key]) found[key] = targets[key];
    }
  }
  return found;
}
