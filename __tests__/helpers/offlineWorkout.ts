/** The workout of the tests without a connection: three lifts of four sets, and what a person does. */
import { byId } from "../../src/catalog/types";
import { routineExercise } from "../../src/core/routineTypes";
import type { Routine } from "../../src/core/routineTypes";
import { tick } from "../../src/core/running";
import type { LiveSession } from "../../src/core/running";
import type { FinishAnswers, WorkoutRecord } from "../../src/core/workoutTypes";
import type { Running } from "../../src/services/workoutTypes";

export const BENCH = "barbell-bench-press";
export const LIFTS = [BENCH, "barbell-overhead-press", "barbell-curl"];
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

/** The same numbers in every run. */
export function seeded(seed: number) {
  return (below: number) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % below;
  };
}
