/**
 * A routine and its exercises, and how we start an exercise that is new there.
 */
import type { CatalogExercise, Metric, Muscle } from "../catalog/types";
import type { Place } from "./poolPlace";
import type { PoolPart, PoolPartId } from "./poolTypes";
import type { PartRows } from "./rowTypes";

/** The place of a lift in GZCLP (`t1` to `t3`) or 5/3/1, with its back-off sets. */
export type ProgramLift = { kind: "t1" | "t2" | "t3" | "w531"; back?: "fsl" | "bbb" };

export type ExerciseMuscles = { main: Muscle[]; helping: Muscle[] };

/** An exercise outside the catalog. */
export type OwnExercise = {
  id: string;
  name: string;
  /** `null` when we don't know them. */
  muscles: ExerciseMuscles | null;
  equipment: string[];
  metric: Metric;
  /** The row stays, so old workouts still know the muscles. */
  deleted?: boolean;
};

export type RoutineExercise = {
  /** One of the two ids is set. */
  catalogId: string | null;
  ownId: string | null;
  name: string;
  /** `null` when we don't know them. */
  muscles: ExerciseMuscles | null;
  sets: number;
  restSeconds: number;
  /** `repsMin` and `repsMax` are seconds then. */
  timed: boolean;
  repsMin: number;
  repsMax: number;
  /** 0 when it has no weight step. */
  stepKg: number;
  supersetGroup: number | null;
  program: ProgramLift | null;
};

type RoutineBase = {
  /** From `newUuid`, and it never changes. */
  id: string;
  name: string;
  /** The name of its folder, `null` outside a folder. */
  folder: string | null;
};

export type Routine = RoutineBase &
  (
    | { sport: "lift"; exercises: RoutineExercise[] }
    /** Without a `place`, such as in an old draft, it is for a team training. */
    | {
        sport: "swim" | "polo";
        parts: PoolPart[];
        place?: Place;
        /** Of a ready-made one: it can't be started while this part loads an injury. */
        waits?: PoolPartId;
        /** Of a ready-made one: the study behind it. */
        source?: string;
        /** Only of "Do it again", which is never saved: the sets of a part that differed. */
        rows?: Record<number, PartRows>;
        /** Without one it is endurance. */
        goal?: "speed";
        /** Why it got more after an empty swim, and when. It counts while `after` are its parts. */
        note?: { text: string; after: string; day?: string };
      }
  );

/** Kept apart from lifts and swims, so it can't become one of them. */
export type CardioRoutine = RoutineBase & {
  sport: "cardio";
  /** The machines of `cardio/core`, which a file of `core/` doesn't import. */
  machine: "tread" | "run" | "ellip" | "row" | "bike" | "climb";
  /** `null`: the suggested one. */
  workout: string | null;
};

export type AnyRoutine = Routine | CardioRoutine;

export type PoolRoutine = Extract<Routine, { sport: "swim" | "polo" }>;

/** Why the routine has more than the person wrote, or an empty text. */
export const noteFor = ({ note, parts }: PoolRoutine): string =>
  note && note.after === JSON.stringify(parts) ? note.text : "";

export const isPool = (routine: AnyRoutine | null | undefined): routine is PoolRoutine =>
  routine?.sport === "swim" || routine?.sport === "polo";

const START_SETS = 3;
const START_REPS = { repsMin: 8, repsMax: 12 };
const START_SECONDS = { repsMin: 30, repsMax: 60 };
const REST_SECONDS = { timed: 60, compound: 120, other: 75 };

/** The smallest step that the weight can go up by. The first one that the exercise uses counts. */
const STEP_KG: [equipment: string, stepKg: number][] = [
  ["dumbbell", 2],
  ["kettlebell", 4],
  ["barbell", 2.5],
];
const MACHINES = ["machine", "smith-machine", "sled"];
/** For a machine that moves more than one joint, such as a leg press. */
const BIG_MACHINE_STEP_KG = 5;
const OTHER_STEP_KG = 2.5;

function stepOf(equipment: string[], isCompound: boolean): number {
  const step = STEP_KG.find(([item]) => equipment.includes(item));
  if (step) return step[1];
  const isBigMachine = isCompound && equipment.some((item) => MACHINES.includes(item));
  return isBigMachine ? BIG_MACHINE_STEP_KG : OTHER_STEP_KG;
}

/** What a catalog exercise and an own one say in different ways. */
function detailsOf(exercise: CatalogExercise | OwnExercise) {
  if ("metric" in exercise) {
    const { id, muscles, metric } = exercise;
    return {
      catalogId: null,
      ownId: id,
      muscles: muscles && { main: [...muscles.main], helping: [...muscles.helping] },
      timed: metric === "duration",
      hasWeight: metric === "weight",
      isCompound: false,
    };
  }
  const { id, primary, secondary, metrics, mechanic } = exercise;
  return {
    catalogId: id,
    ownId: null,
    muscles: { main: [...primary], helping: [...secondary] },
    // A loaded carry has a weight and a distance. We count it in seconds, and its weight can go up
    timed: !metrics.includes("reps"),
    hasWeight: metrics.includes("weight"),
    isCompound: mechanic === "compound",
  };
}

/** A person can set no more in a routine. */
export const MOST_SETS = 20;

/** The exercise as it goes into a routine, before the person changes anything. */
export function routineExercise(exercise: CatalogExercise | OwnExercise): RoutineExercise {
  const { catalogId, ownId, muscles, timed, hasWeight, isCompound } = detailsOf(exercise);
  const rest = timed ? "timed" : isCompound ? "compound" : "other";
  return {
    catalogId,
    ownId,
    name: exercise.name,
    muscles,
    sets: START_SETS,
    restSeconds: REST_SECONDS[rest],
    timed,
    ...(timed ? START_SECONDS : START_REPS),
    stepKg: hasWeight ? stepOf(exercise.equipment, isCompound) : 0,
    supersetGroup: null,
    program: null,
  };
}
