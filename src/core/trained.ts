/**
 * What the finished workouts say about the body: the sets for each muscle, when each exercise was
 * last trained, and whether a workout went well. Only working sets count, so a warm-up doesn't end
 * the first time back.
 */
import type { Muscle } from "../catalog/types";
import { dayBefore } from "./body";
import type { Body, Throws } from "./body";
import { swimParts } from "./pastSwims";
import { PARTS, poolMinutes } from "./poolParts";
import { poolPartOf } from "./poolSession";
import type { TrainingDay } from "./rested";
import { steadyPace } from "./swimNow";
import type { ExerciseMuscles } from "./routineTypes";
import { setsPerMuscle } from "./volume";
import type { DoneExercise, DoneSet, WorkoutRecord } from "./workoutTypes";

/** The muscles of each exercise by its key. */
export type MusclesOf = ReadonlyMap<string, ExerciseMuscles | null>;

type TrainedExercise = Pick<DoneExercise, "key" | "planned" | "left" | "pain" | "step"> & {
  /** A part in the pool also has how much each set was. */
  sets: (Pick<DoneSet, "warmup"> & Partial<Pick<DoneSet, "meters" | "seconds" | "reps">>)[];
};
/** What the body needs of a workout. Years of them fit into memory. */
export type Training = Pick<
  WorkoutRecord,
  "date" | "startedAt" | "finishedAt" | "name" | "sport" | "feel" | "pain"
> & {
  savedAt?: string;
  exercises: TrainedExercise[];
  /** Nobody was asked about a pain, as in a file of Hevy or on a watch. */
  unasked?: true;
};

export function trainingOf(workout: WorkoutRecord): Training {
  const { date, startedAt, finishedAt, name, sport, feel, pain } = workout;
  const exercises = workout.exercises.map(({ key, planned, left, pain, step, sets }) => ({
    key,
    planned,
    left,
    pain,
    step,
    sets: sets.map(({ warmup, meters, seconds, reps }) =>
      sport === "lift" ? { warmup } : { warmup, meters, seconds, reps },
    ),
  }));
  const training = { date, startedAt, finishedAt, name, sport, feel, pain, exercises };
  const { savedAt } = workout;
  const known = savedAt ? { ...training, savedAt } : training;
  return workout.from === "hevy" ? { ...known, unasked: true } : known;
}

const workingSets = ({ sets }: TrainedExercise) => sets.filter(({ warmup }) => !warmup).length;

/** `pace` is in seconds per 100 m, and `null` when the person has none. */
export function trainingDayOf(
  workout: Training,
  muscles: MusclesOf,
  pace: number | null = null,
): TrainingDay {
  const { date, name, sport, feel, exercises } = workout;
  const items = exercises.map((done) => ({
    muscles: muscles.get(done.key) ?? null,
    sets: workingSets(done),
  }));
  const minutes =
    sport === "lift" ? {} : poolMinutes(swimParts(exercises), steadyPace(pace), { rest: true });
  return {
    ...{ date, name, sets: setsPerMuscle(items), poolMinutes: minutes },
    hard: feel === "hard",
  };
}

/** `workouts` are the oldest first. */
export function trainedIn(
  workouts: Training[],
  muscles: MusclesOf,
): Pick<Body, "trained" | "trainedMuscles" | "workouts"> {
  const trained: Record<string, string> = {};
  const trainedMuscles: Partial<Record<Muscle, string>> = {};
  for (const { startedAt, exercises } of workouts) {
    for (const done of exercises) {
      if (workingSets(done) === 0) continue;
      trained[done.key] = startedAt;
      for (const muscle of muscles.get(done.key)?.main ?? []) trainedMuscles[muscle] = startedAt;
    }
  }
  return {
    trained,
    trainedMuscles,
    workouts: workouts.map((workout) => ({
      startedAt: workout.startedAt,
      finishedAt: workout.savedAt ?? workout.finishedAt,
      day: workout.date,
      sport: workout.sport,
      good: wentWell(workout),
      throws: throwsIn(workout),
    })),
  };
}

function wentWell({ feel, pain, exercises }: Training): boolean {
  return (
    feel !== "hard" &&
    !pain &&
    exercises.every(
      (done) => done.pain === null && workingSets(done) >= done.planned - (done.left ?? 0),
    )
  );
}

/** The key of a part in the pool is its `sourceId`. */
function isThrow(key: string): boolean {
  const part = poolPartOf(key);
  return part !== null && PARTS[part].loads.includes("throw");
}

/** An old row can miss the step, and a broken one can have any value. */
const isStep = (step: unknown): step is Throws["step"] =>
  step === null || [1, 2, 3, 4, 5].includes(step as number);

/**
 * The throws of a swim, or null when it had none. A throw whose step isn't known counts for nothing,
 * so that it never brings a throw back too early.
 */
function throwsIn({ sport, feel, pain, exercises }: Training): Throws | null {
  if (sport === "lift") return null;
  const steps = exercises
    .filter((done) => isThrow(done.key) && (workingSets(done) > 0 || done.pain !== null))
    .map(({ step }) => step);
  if (steps.length === 0 || !steps.every(isStep)) return null;
  return {
    // The lowest one when there are several, and null comes last
    step: steps.reduce((a, b) => ((b ?? 6) < (a ?? 6) ? b : a)),
    hurt: pain || exercises.some((done) => done.pain !== null),
    hard: feel === "hard",
  };
}

/** A workout can begin before midnight, and in another time zone its date can be a day earlier. */
const DAYS_AROUND = 2;

/**
 * The first day whose workouts can matter for what is over, or null when nothing healed. A
 * soreness has no first time back.
 */
export function firstDayAfter(over: Body["over"]): string | null {
  const ends = over
    .filter((entry) => !("muscle" in entry && entry.kind === "sore"))
    .flatMap(({ to }) => (to ? [to.day] : []));
  const first = ends.sort()[0];
  return first === undefined ? null : dayBefore(first, DAYS_AROUND);
}
