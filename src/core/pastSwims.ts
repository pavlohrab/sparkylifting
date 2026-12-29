/** The parts of finished swims as they are shown, counted and corrected, read from the log. */
import { NothingLeft } from "./pastWorkouts";
import { show } from "../cardio/core/calories";
import { poolKcal } from "./poolCalories";
import { intensityOf, PARTS } from "./poolParts";
import { fromPoolSession, poolPartOf } from "./poolSession";
import type { DonePart } from "./swim";
import type { DoneExercise, DoneSet, PoolDose, WorkoutRecord } from "./workoutTypes";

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

export const doseOfPart = (part: PoolDose): PoolDose => {
  const { meters, seconds, reps, restSeconds, intensity } = part;
  return { meters, seconds, reps, restSeconds, intensity };
};

/** A part that was in the swim without a tick, with 0 repeats. */
function openPart({ key, sets, dose }: DoneExercise): DonePart[] {
  const part = poolPartOf(key);
  if (!part || sets.length > 0) return [];
  return [{ ...(dose ?? doseOfPart(PARTS[part].usual)), part, repeats: 0, done: 0, ok: false }];
}

const partsIn = (e: DoneExercise): DonePart[] => {
  const done = partsOf(e);
  return done.length ? done : openPart(e);
};

/** What can be corrected: the done parts, and those without a tick. */
export const changeableParts = (exercises: DoneExercise[]): DonePart[] =>
  exercises.flatMap(partsIn);

const hasDose = ({ meters, seconds, reps }: DoneSet) => !!(meters || seconds || reps);

/** The first sets stay with their times. A new one is like the last of them. */
function changedSets(old: DoneSet[], part: DonePart, before: DonePart, at: string): DoneSet[] {
  const { done, meters, seconds, reps, restSeconds } = part;
  const rpe = intensityOf(part) / 10;
  const effort = intensityOf(part) !== intensityOf(before);
  const fresh: DoneSet = {
    ...{ kg: 0, warmup: false, setType: null, rir: null, rpe, restSeconds },
    ...{ meters: meters || null, seconds: seconds || null, reps: reps || null },
    ...{ startedAt: null, completedAt: at },
  };
  return Array.from({ length: done }, (_, i) => {
    const set = old[i] ?? (old.length ? { ...old.at(-1)!, startedAt: null } : fresh);
    return { ...set, ...(set.meters && meters && { meters }), ...(effort && { rpe }) };
  });
}

function changedExercise(e: DoneExercise, parts: DonePart[], old: DonePart[], at: string) {
  let from = 0;
  const withDose = e.sets.filter(hasDose);
  const sets = old.flatMap((before, i) =>
    changedSets(withDose.slice(from, (from += before.done)), parts[i]!, before, at),
  );
  const all = [...sets, ...e.sets.filter((set) => !hasDose(set))];
  const { dose: _, ...rest } = e;
  // Without a set, the dose is all that says what the part was
  return { ...rest, sets: all, ...(all.length === 0 && { dose: doseOfPart(parts[0]!) }) };
}

const same = (a: DonePart, b: DonePart) =>
  a.done === b.done && a.meters === b.meters && intensityOf(a) === intensityOf(b);

/**
 * `parts` are those of `changeableParts`, in the same order, with other `done`, `meters` and
 * `intensity`. Every exercise stays, also one without sets, so that no part and no pain gets lost.
 */
export function changedSwim(w: WorkoutRecord, parts: DonePart[]): WorkoutRecord {
  if (w.sport === "lift") throw new Error("The workout is not a swim");
  let next = 0;
  const exercises = w.exercises.map((e) => {
    const old = partsIn(e);
    const own = parts.slice(next, (next += old.length));
    if (own.length !== old.length || own.some((p, i) => p.part !== old[i]!.part)) {
      throw new Error("The workout has changed");
    }
    // What isn't a part of ours stays as it is
    if (own.every((part, i) => part === old[i] || same(part, old[i]!))) return e;
    return changedExercise(e, own, old, w.finishedAt);
  });
  if (next !== parts.length) throw new Error("The workout has changed");
  if (!exercises.some(({ sets }) => sets.length > 0)) {
    throw new NothingLeft("One repeat has to stay. To remove everything, delete the workout.");
  }
  // The weight of that day isn't kept, so the calories change by as much as the swim did
  const [before, after] = [w.exercises, exercises].map((list) =>
    poolKcal(swimParts(list), null, null),
  );
  const kcal = w.kcal && before ? show((w.kcal * (after ?? 0)) / before) : undefined;
  return { ...w, exercises, ...(w.kcal !== undefined && { kcal: kcal ?? 0 }) };
}
