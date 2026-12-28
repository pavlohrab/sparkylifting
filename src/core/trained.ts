/**
 * What the finished workouts say about the body: the sets for each muscle, when each exercise was
 * last trained, and whether a workout went well. Only working sets count, so a warm-up doesn't end
 * the first time back.
 */
import type { Muscle } from "../catalog/types";
import { dayBefore } from "./body";
import type { Body } from "./body";
import type { TrainingDay } from "./rested";
import type { ExerciseMuscles } from "./routineTypes";
import { setsPerMuscle } from "./volume";
import type { DoneExercise, DoneSet, WorkoutRecord } from "./workoutTypes";

/** The muscles of each exercise by its key. */
export type MusclesOf = ReadonlyMap<string, ExerciseMuscles | null>;

type TrainedExercise = Pick<DoneExercise, "key" | "planned" | "pain"> & {
  sets: Pick<DoneSet, "warmup">[];
};
/** What the body needs of a workout. Years of them fit into memory. */
export type Training = Pick<
  WorkoutRecord,
  "date" | "startedAt" | "finishedAt" | "name" | "sport" | "feel" | "pain"
> & { exercises: TrainedExercise[] };

export function trainingOf(workout: WorkoutRecord): Training {
  const { date, startedAt, finishedAt, name, sport, feel, pain } = workout;
  const exercises = workout.exercises.map(({ key, planned, pain, sets }) => ({
    key,
    planned,
    pain,
    sets: sets.map(({ warmup }) => ({ warmup })),
  }));
  return { date, startedAt, finishedAt, name, sport, feel, pain, exercises };
}

const workingSets = ({ sets }: TrainedExercise) => sets.filter(({ warmup }) => !warmup).length;

export function trainingDayOf(workout: Training, muscles: MusclesOf): TrainingDay {
  const { date, name, feel, exercises } = workout;
  const items = exercises.map((done) => ({
    muscles: muscles.get(done.key) ?? null,
    sets: workingSets(done),
  }));
  return { date, name, sets: setsPerMuscle(items), poolMinutes: {}, hard: feel === "hard" };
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
      finishedAt: workout.finishedAt,
      day: workout.date,
      sport: workout.sport,
      good: wentWell(workout),
    })),
  };
}

function wentWell({ feel, pain, exercises }: Training): boolean {
  return (
    feel !== "hard" &&
    !pain &&
    exercises.every((done) => done.pain === null && workingSets(done) >= done.planned)
  );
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
