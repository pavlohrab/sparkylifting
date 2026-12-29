/**
 * A finished swim as SparkyFitness and Health Connect can store it, and back: each part is an
 * exercise and each repeat a set.
 */
import { PARTS } from "./poolParts";
import type { Intensity, PoolPart, PoolPartId } from "./poolTypes";
import type { DonePart } from "./swim";

export type PoolExercise = {
  sourceId: string;
  name: string;
  healthActivityType: "swimming_pool" | "water_polo";
};

/** The times are ISO times, worked out from the pace. A length has no `seconds`, because nobody timed it. */
export type PoolSet = {
  meters: number | null;
  seconds: number | null;
  reps: number | null;
  restSeconds: number;
  /** The intensity, as 5 to 10. */
  rpe?: number;
  startedAt: string;
  completedAt: string;
};

type PoolEntry = { exercise: PoolExercise; sets: PoolSet[] };

/** An exercise has one activity, so a part is one exercise in a swim and another in water polo. */
export function poolExercise(part: PoolPartId, sport: "swim" | "polo"): PoolExercise {
  const { name } = PARTS[part];
  return sport === "polo"
    ? { sourceId: `pool:${part}:polo`, name, healthActivityType: "water_polo" }
    : { sourceId: `pool:${part}`, name, healthActivityType: "swimming_pool" };
}

/** A part that isn't ticked can still have all its repeats in `done`. */
const repeatsDone = ({ repeats, done, ok }: DonePart) => (ok || done < repeats ? done : 0);

/**
 * One entry for each part that was done, in the same order. The last set ends at `endedAt`, and the
 * rest of a set is between it and the next one. Without a time of its own for every set, the server
 * makes the visit as short as its longest set. `pace` is in seconds per 100 m.
 */
export function toPoolSession(
  parts: DonePart[],
  sport: "swim" | "polo",
  endedAt: string,
  pace: number,
): PoolEntry[] {
  const entries: PoolEntry[] = [];
  let end = Date.parse(endedAt);
  // From the last set to the first, because only the end is known
  for (const part of [...parts].reverse()) {
    const { meters = 0, seconds, reps, restSeconds } = part;
    const each = seconds || (meters / 100) * (pace + PARTS[part.part].pace);
    const sets: PoolSet[] = [];
    for (let i = repeatsDone(part); i > 0; i--) {
      if (entries.length > 0 || sets.length > 0) end -= restSeconds * 1000;
      const start = end - Math.round(each * 1000);
      sets.unshift({
        meters: meters || null,
        seconds: seconds || null,
        reps: reps || null,
        restSeconds,
        ...(part.intensity && { rpe: part.intensity / 10 }),
        startedAt: new Date(start).toISOString(),
        completedAt: new Date(end).toISOString(),
      });
      end = start;
    }
    if (sets.length > 0) entries.unshift({ exercise: poolExercise(part.part, sport), sets });
  }
  return entries;
}

/** The part that an id of `poolExercise` stands for, in a swim or in water polo. */
export function poolPartOf(sourceId: string): PoolPartId | null {
  const id = /^pool:([^:]+)(:polo)?$/.exec(sourceId)?.[1];
  return id !== undefined && Object.hasOwn(PARTS, id) ? (id as PoolPartId) : null;
}

/** What `fromPoolSession` needs of an exercise. */
type StoredEntry = {
  exercise: Pick<PoolExercise, "sourceId">;
  sets: (Pick<PoolSet, "meters" | "seconds" | "reps" | "restSeconds"> & {
    rpe?: number | null;
  })[];
};

const doseOf = ({
  meters,
  seconds,
  reps,
}: StoredEntry["sets"][number]): Pick<PoolPart, "meters" | "seconds" | "reps"> =>
  meters ? { meters } : { ...(seconds && { seconds }), ...(reps && { reps }) };

/** The nearest of our six, or nothing for a set without one. */
export function intensityAt(rpe: number | null | undefined): Pick<PoolPart, "intensity"> {
  if (!rpe) return {};
  return { intensity: (Math.min(10, Math.max(5, Math.round(rpe))) * 10) as Intensity };
}

/**
 * The parts of a visit, also one that was changed on the server. Sets that differ become parts of
 * their own. Repeats that weren't done were never stored, so every part comes back as finished.
 */
export function fromPoolSession(entries: StoredEntry[]): DonePart[] {
  return entries.flatMap(({ exercise, sets }) => {
    const part = poolPartOf(exercise.sourceId);
    const parts: DonePart[] = [];
    if (!part) return parts;
    for (const set of sets) {
      const amounts = doseOf(set);
      if (Object.keys(amounts).length === 0) continue;
      const dose = { ...amounts, ...intensityAt(set.rpe) };
      const last = parts.at(-1);
      if (
        last &&
        last.meters === dose.meters &&
        last.seconds === dose.seconds &&
        last.reps === dose.reps &&
        last.intensity === dose.intensity
      ) {
        last.repeats++;
        last.done++;
      } else {
        parts.push({ part, repeats: 1, ...dose, restSeconds: set.restSeconds, done: 1, ok: true });
      }
    }
    return parts;
  });
}
