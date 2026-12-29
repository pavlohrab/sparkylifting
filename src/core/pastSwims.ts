/** The parts of finished swims as they are shown, counted and corrected, read from the log. */
import { NothingLeft } from "./pastWorkouts";
import { show } from "../cardio/core/calories";
import { poolKcal } from "./poolCalories";
import { fromPoolSession } from "./poolSession";
import type { DonePart } from "./swim";
import type { DoneExercise, DoneSet, WorkoutRecord } from "./workoutTypes";

type Stored = {
  key: string;
  sets: Partial<Pick<DoneSet, "meters" | "seconds" | "reps" | "restSeconds" | "rpe">>[];
};

/** The done parts of one exercise. Sets that differ are parts of their own. */
export const partsOf = ({ key, sets }: Stored): DonePart[] =>
  fromPoolSession([
    {
      exercise: { sourceId: key },
      sets: sets.map(({ meters = null, seconds = null, reps = null, restSeconds, rpe }) => ({
        ...{ meters, seconds, reps, restSeconds: restSeconds ?? 0, rpe: rpe ?? null },
      })),
    },
  ]);

export const swimParts = (exercises: Stored[]): DonePart[] => exercises.flatMap(partsOf);

const hasDose = ({ meters, seconds, reps }: DoneSet) => !!(meters || seconds || reps);

/** The first sets stay with their times. A new one is like the last of them. */
function changedSets(old: DoneSet[], { done, meters }: DonePart): DoneSet[] {
  return Array.from({ length: done }, (_, i) => {
    const set = old[i] ?? { ...old.at(-1)!, startedAt: null };
    return set.meters && meters ? { ...set, meters } : set;
  });
}

function changedExercise(e: DoneExercise, parts: DonePart[], old: DonePart[]): DoneExercise {
  let from = 0;
  const withDose = e.sets.filter(hasDose);
  const sets = old.flatMap(({ done }, i) =>
    changedSets(withDose.slice(from, (from += done)), parts[i]!),
  );
  return { ...e, sets: [...sets, ...e.sets.filter((set) => !hasDose(set))] };
}

/**
 * `parts` are those of `swimParts`, in the same order, with other `done` and `meters`. Every
 * exercise stays, also one without sets, so that no part and no pain gets lost.
 */
export function changedSwim(w: WorkoutRecord, parts: DonePart[]): WorkoutRecord {
  if (w.sport === "lift") throw new Error("The workout is not a swim");
  let next = 0;
  const exercises = w.exercises.map((e) => {
    const old = partsOf(e);
    const own = parts.slice(next, (next += old.length));
    if (own.length !== old.length || own.some((p, i) => p.part !== old[i]!.part)) {
      throw new Error("The workout has changed");
    }
    // What isn't a part of ours stays as it is
    return old.length ? changedExercise(e, own, old) : e;
  });
  if (next !== parts.length) throw new Error("The workout has changed");
  if (!exercises.some(({ sets }) => sets.length > 0)) {
    throw new NothingLeft("One repeat has to stay. To remove everything, delete the swim.");
  }
  // The weight of that day isn't kept, so the calories change by as much as the swim did
  const [before, after] = [w.exercises, exercises].map((list) =>
    poolKcal(swimParts(list), null, null),
  );
  const kcal = w.kcal && before ? show((w.kcal * (after ?? 0)) / before) : undefined;
  return { ...w, exercises, ...(w.kcal !== undefined && { kcal: kcal ?? 0 }) };
}
