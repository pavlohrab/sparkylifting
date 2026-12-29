/** The parts of finished swims as they are shown, counted and corrected, read from the log. */
import { NothingLeft } from "./nothingLeft";
import { show } from "../cardio/core/calories";
import { poolKcal } from "./poolCalories";
import { intensityOf, PARTS } from "./poolParts";
import type { ShownRow } from "./rowTypes";
import { fromPoolSession, poolPartOf } from "./poolSession";
import type { DonePart } from "./swimTypes";
import { hasLast } from "./swimSpeed";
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

/**
 * A part of a finished swim with its sets as rows. `seconds`: the time of all of them together.
 * `last`: that of the last one of a speed part.
 */
export type SavedPart = {
  entryId: string;
  rows: ShownRow[];
  seconds: number | null;
  last?: number | null;
};

const hasDose = ({ meters, seconds, reps }: DoneSet) => !!(meters || seconds || reps);

/** What can be corrected. A part that was in the swim without a tick has its planned sets open. */
export function savedParts(exercises: DoneExercise[]): SavedPart[] {
  return exercises.flatMap(({ entryId, key, sets, dose, planned, seconds = null, last }) => {
    const id = poolPartOf(key);
    if (!id) return [];
    const rows = sets.filter(hasDose).flatMap((set, at): ShownRow[] =>
      partsOf({ key, sets: [set] }).map((done) => {
        const { done: _, ok: __, ...part } = done;
        return { at, done: true, own: [], part };
      }),
    );
    if (rows.length) return [{ entryId, rows, seconds, ...(last && { last }) }];
    if (sets.length) return [];
    const part = { ...(dose ?? doseOfPart(PARTS[id].usual)), part: id, repeats: 1 };
    const open = (_: unknown, at: number): ShownRow => ({ at, done: false, own: [], part });
    return [{ entryId, seconds: null, rows: Array.from({ length: Math.max(1, planned) }, open) }];
  });
}

/** The set of a row. One that was there keeps its times and all that the row doesn't say. */
function setOf(row: ShownRow, before: ShownRow[], old: DoneSet[], at: string): DoneSet {
  const { meters, seconds, reps, restSeconds } = row.part;
  const intensity = intensityOf(row.part);
  const fresh: DoneSet = {
    ...{ kg: 0, warmup: false, setType: null, rir: null, rpe: intensity / 10, restSeconds },
    ...{ meters: meters || null, seconds: seconds || null, reps: reps || null },
    ...{ startedAt: null, completedAt: at },
  };
  const same = old[row.at];
  // A new one is like the last of them
  const set = same ?? (old.length ? { ...old.at(-1)!, startedAt: null } : fresh);
  const was = old.length ? intensityOf((before[row.at] ?? before.at(-1)!).part) : intensity;
  return {
    ...set,
    ...(meters && { meters }),
    // A length can have a time of its own
    ...(!meters && { ...(seconds && { seconds }), ...(reps && { reps }) }),
    // One that was never said stays so
    ...(intensity !== was && { rpe: intensity / 10 }),
  };
}

function changedExercise(e: DoneExercise, next: SavedPart, before: SavedPart, at: string) {
  const old = e.sets.filter(hasDose);
  const sets = next.rows.filter((row) => row.done).map((row) => setOf(row, before.rows, old, at));
  const all = [...sets, ...e.sets.filter((set) => !hasDose(set))];
  const { dose: _, seconds: __, last: ___, ...rest } = e;
  // Made slower or longer, it is no speed part any more
  const isSpeedy = next.rows.length > 0 && hasLast(next.rows[0]!.part);
  return {
    ...rest,
    ...(next.seconds && sets.length > 0 && { seconds: next.seconds }),
    ...(next.last && isSpeedy && sets.length > 0 && { last: next.last }),
    sets: all,
    // Without a set, the dose is all that says what the part was
    ...(all.length === 0 && { dose: doseOfPart(next.rows[0]!.part) }),
  };
}

/** As at Finish, the workout is never shorter than a time that was given to its parts just now. */
function startFor(w: WorkoutRecord, exercises: DoneExercise[]): string {
  const sum = (list: DoneExercise[]) => list.reduce((all, { seconds = 0 }) => all + seconds, 0);
  const took = Date.parse(w.finishedAt) - Date.parse(w.startedAt);
  if (sum(exercises) <= sum(w.exercises) || sum(exercises) * 1000 <= took) return w.startedAt;
  return new Date(Date.parse(w.finishedAt) - sum(exercises) * 1000).toISOString();
}

/**
 * `parts` are those of `savedParts` with other rows or another time. Every exercise stays, also one
 * without sets, so that no part and no pain gets lost.
 */
export function changedSwim(w: WorkoutRecord, parts: SavedPart[]): WorkoutRecord {
  if (w.sport === "lift") throw new Error("The workout is not a swim");
  const before = savedParts(w.exercises);
  if (parts.some(({ entryId }) => !before.some((one) => one.entryId === entryId))) {
    throw new Error("The workout has changed");
  }
  const exercises = w.exercises.map((e) => {
    const old = before.find(({ entryId }) => entryId === e.entryId);
    const next = parts.find(({ entryId }) => entryId === e.entryId);
    // What isn't a part of ours stays as it is
    if (!old || !next || JSON.stringify(old) === JSON.stringify(next)) return e;
    return changedExercise(e, next, old, w.finishedAt);
  });
  if (!exercises.some(({ sets }) => sets.length > 0)) {
    throw new NothingLeft("One set has to stay. To remove everything, delete the workout.");
  }
  // The weight of that day isn't kept, so the calories change by as much as the swim did
  const [was, now] = [w.exercises, exercises].map((list) => poolKcal(swimParts(list), null, null));
  const kcal = w.kcal && was ? show((w.kcal * (now ?? 0)) / was) : undefined;
  return {
    ...{ ...w, exercises, startedAt: startFor(w, exercises) },
    ...(w.kcal !== undefined && { kcal: kcal ?? 0 }),
  };
}
