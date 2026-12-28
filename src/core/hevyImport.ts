/** What a file of Hevy would bring into the app. Nothing is saved here. */
import { byId } from "../catalog/types";
import { newUuid } from "../newUuid";
import { momentOf } from "./body";
import type { HevyExercise, HevySet, HevyWorkout } from "./hevyCsv";
import { matchServer } from "./match";
import { MOST_SETS, routineExercise, type OwnExercise, type Routine } from "./routineTypes";
import { sameWorkout } from "./sameWorkout";
import type { DoneExercise, DoneSet, WorkoutRecord } from "./workoutTypes";

export type HevyPlan = {
  /** All in the file, also those that are here. */
  count: number;
  from: string;
  to: string;
  here: number;
  workouts: WorkoutRecord[];
  own: OwnExercise[];
  /** The exercises that the app doesn't know. */
  unknown: { name: string; sets: number }[];
  routines: { name: string; exercises: number; on: boolean }[];
  made: Extract<Routine, { sport: "lift" }>[];
};

export type Have = { workouts: WorkoutRecord[]; own: OwnExercise[]; routines: Routine[] };

/** Names that Hevy gives by itself, often with an emoji. */
const BY_ITSELF = /^((morning|midday|lunch|afternoon|evening|night|late night) )?workout$/;
const isByItself = (name: string) => BY_ITSELF.test(low(low(name).replace(/[^a-z ]/g, "")));

const low = (name: string) => name.trim().toLowerCase();

/** As SparkyFitness names them. */
const SET_TYPES: Record<string, string> = {
  warmup: "warmup",
  dropset: "Drop Set",
  failure: "To Failure",
};

function newOwn(name: string, sets: HevySet[]): OwnExercise {
  const metric = !sets.some((s) => s.reps !== null)
    ? "duration"
    : sets.some((s) => s.kg > 0)
      ? "weight"
      : "reps";
  return { id: newUuid(), name, muscles: null, equipment: [], metric };
}

const toSet = ({ type, ...set }: HevySet): DoneSet => ({
  ...set,
  warmup: type === "warmup",
  setType: SET_TYPES[type] ?? null,
  restSeconds: null,
  rir: null,
  startedAt: null,
  completedAt: null,
});

/** Finds each name once: an own exercise of the person, one of ours, or a new own one. */
function finder(file: HevyWorkout[], mine: OwnExercise[]) {
  const own = new Map(mine.filter((e) => !e.deleted).map((e) => [low(e.name), e]));
  const made = new Map<string, OwnExercise>();
  const sets = new Map<string, HevySet[]>();
  for (const e of file.flatMap((w) => w.exercises)) {
    const known = sets.get(low(e.name));
    if (known) known.push(...e.sets);
    else sets.set(low(e.name), [...e.sets]);
  }
  const find = ({ name }: HevyExercise): { key: string; name: string } => {
    const known = own.get(low(name)) ?? made.get(low(name));
    if (known) return { key: known.id, name: known.name };
    const ours = matchServer({
      id: "",
      name,
      source: "Hevy",
      source_id: null,
      category: null,
      modality: null,
      health_activity_type: null,
      equipment: [],
      primary_muscles: [],
      secondary_muscles: [],
      instructions: [],
    });
    if (ours) return { key: ours.id, name: ours.name };
    const added = newOwn(name, sets.get(low(name))!);
    made.set(low(name), added);
    return { key: added.id, name };
  };
  return { find, made: () => [...made.values()] };
}

function toRecord(w: HevyWorkout, find: ReturnType<typeof finder>["find"]): WorkoutRecord {
  const exercises = w.exercises.map((e): DoneExercise => {
    const sets = e.sets.map(toSet);
    return {
      entryId: newUuid(),
      ...find(e),
      supersetGroup: e.superset,
      pain: null,
      state: null,
      program: false,
      planned: sets.filter((s) => !s.warmup).length,
      asked: null,
      full: null,
      sets,
    };
  });
  // SparkyFitness keeps no start of a workout, only of its sets
  const first = exercises[0]?.sets[0];
  if (first) first.startedAt = w.start.toISOString();
  return {
    id: newUuid(),
    date: momentOf(w.start).day,
    startedAt: w.start.toISOString(),
    finishedAt: (w.end > w.start ? w.end : w.start).toISOString(),
    name: w.title,
    sport: "lift",
    routineId: null,
    feel: null,
    pain: false,
    exercises,
    from: "hevy",
  };
}

/** As many sets as were worked, with the range of their reps or seconds. */
function toRoutine(w: WorkoutRecord, own: OwnExercise[]): HevyPlan["made"][number] {
  const exercises = w.exercises.flatMap((done) => {
    const found = byId(done.key) ?? own.find((e) => e.id === done.key);
    if (!found) return [];
    const start = routineExercise(found);
    // A routine has no drop sets, and as full sets they would be more work than was done
    const worked = done.sets.filter((s) => !s.warmup && s.setType !== SET_TYPES.dropset);
    const sets = worked.length ? worked : done.sets;
    const timed =
      start.timed || (sets.every((s) => s.reps === null) && sets.some((s) => s.seconds !== null));
    const counts = sets.flatMap((s) => (timed ? s.seconds : s.reps) || []);
    const range = counts.length
      ? { repsMin: Math.min(...counts), repsMax: Math.max(...counts) }
      : {};
    return [
      {
        ...start,
        ...range,
        timed,
        stepKg: timed && !start.timed ? 0 : start.stepKg,
        sets: Math.min(Math.max(sets.length, 1), MOST_SETS),
        supersetGroup: done.supersetGroup,
      },
    ];
  });
  return { id: newUuid(), name: w.name, folder: null, sport: "lift", exercises };
}

export function planHevy(file: HevyWorkout[], have: Have): HevyPlan {
  const { find, made: added } = finder(file, have.own);
  const all = [...file]
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .map((w) => toRecord(w, find));
  // Each one here stands for one of the file
  const left = new Set(have.workouts);
  const workouts = all.filter((w) => {
    const here = [...left].find((one) => sameWorkout(one, w));
    if (here) left.delete(here);
    return !here;
  });
  const used = new Set(workouts.flatMap((w) => w.exercises.map((e) => e.key)));

  const byName = new Map<string, { count: number; last: WorkoutRecord }>();
  for (const w of all) {
    byName.set(low(w.name), { count: (byName.get(low(w.name))?.count ?? 0) + 1, last: w });
  }
  const taken = new Set(have.routines.map((r) => low(r.name)));
  const choices = [...byName.values()]
    .filter(({ last }) => !taken.has(low(last.name)))
    .sort((a, b) => b.last.startedAt.localeCompare(a.last.startedAt));
  const everyOwn = [...have.own, ...added()];
  const made = choices.map(({ last }) => toRoutine(last, everyOwn));
  // A routine can have an exercise whose workouts are all here already
  for (const r of made) for (const e of r.exercises) if (e.ownId) used.add(e.ownId);
  const own = added().filter((e) => used.has(e.id));

  return {
    count: all.length,
    from: all[0]!.date,
    to: all.at(-1)!.date,
    here: all.length - workouts.length,
    workouts,
    own,
    unknown: own.map(({ id, name }) => ({
      name,
      sets: workouts
        .flatMap((w) => w.exercises)
        .filter((e) => e.key === id)
        .reduce((sum, e) => sum + e.sets.length, 0),
    })),
    routines: choices.map(({ count, last }, i) => ({
      name: last.name,
      exercises: made[i]!.exercises.length,
      on: count > 1 && !isByItself(last.name),
    })),
    made,
  };
}
