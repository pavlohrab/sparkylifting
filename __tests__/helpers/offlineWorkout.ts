/** The workout of the tests without a connection: three lifts of four sets, and what a person does. */
import { byId } from "../../src/catalog/types";
import { routineExercise } from "../../src/core/routineTypes";
import type { Routine } from "../../src/core/routineTypes";
import { tick } from "../../src/core/running";
import type { LiveSession } from "../../src/core/running";
import type { FinishAnswers, WorkoutRecord } from "../../src/core/workoutTypes";
import type { LocalStore } from "../../src/services/store/storeTypes";
import type { Running } from "../../src/services/workoutTypes";

export const BENCH = "barbell-bench-press";
export const PRESS = "barbell-overhead-press";
export const CURL = "barbell-curl";
export const LIFTS = [BENCH, PRESS, CURL];
export const DAY = "2026-01-05";
export const START = Date.parse(`${DAY}T10:00:00.000Z`);
export const OK: FinishAnswers = { feel: "ok", hurt: "no", repeat: [] };

export const ROUTINE: Routine = {
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift" },
  exercises: LIFTS.map((id) => ({ ...routineExercise(byId(id)!), sets: 4 })),
};

export const setsOf = (session: LiveSession) => session.exercises.flatMap(({ sets }) => sets);
export const doneOf = (session: LiveSession) =>
  setsOf(session).filter(({ completedAt }) => completedAt !== null);
/** The person types 40 kg into every set. */
export const typed = (r: Running): Running => ({
  ...r,
  session: {
    ...r.session,
    exercises: r.session.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((set) => ({ ...set, kg: 40 })),
    })),
  },
});
export const benchKgs = ({ exercises }: WorkoutRecord) => exercises[0]!.sets.map(({ kg }) => kg);
export const tickNext = (r: Running): Running => {
  const open = setsOf(r.session).find(({ completedAt }) => completedAt === null)!;
  return { ...r, session: tick(r.session, open.id, new Date().toISOString()) };
};

/** The finished workout is there once, with all its sets in order, its pain and its marks. */
export async function checkSaved(store: LocalStore) {
  expect(await store.get("running", "current")).toBeNull();
  const records = await store.list<WorkoutRecord>("workout");
  expect(records).toHaveLength(1);
  const saved = records[0]!;
  expect(saved.exercises.map(({ key }) => key)).toEqual(LIFTS);
  expect(saved.exercises.map(({ asked }) => asked?.length)).toEqual([4, 4, 4]);
  const times = saved.exercises.flatMap(({ sets }) => sets.map(({ completedAt }) => completedAt!));
  expect(times).toHaveLength(12);
  expect(times).toEqual([...new Set(times)].sort());
  expect(saved.exercises[0]!.pain).not.toBeNull();
  expect(await store.list("mark")).not.toEqual([]);
  const [first, second, third, fourth] = benchKgs(saved);
  expect([first, second]).toEqual([40, 40]);
  expect(Math.max(third!, fourth!)).toBeLessThan(40);
  return saved;
}

/** The same numbers in every run. */
export function seeded(seed: number) {
  return (below: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % below;
  };
}
