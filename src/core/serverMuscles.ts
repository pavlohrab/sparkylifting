/** How the muscles and exercises of SparkyFitness and ours go into each other. */
import type { Metric, Muscle } from "../catalog/types";
import { type ServerExercise, toOurEquipment } from "./match";
import type { OwnExercise } from "./routineTypes";

// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/constants/exerciseTaxonomy.ts
// Copyright and license: see LICENSE.
export const CANONICAL_MUSCLES = [
  "abdominals",
  "abductors",
  "adductors",
  "biceps",
  "calves",
  "chest",
  "forearms",
  "glutes",
  "hamstrings",
  "lats",
  "lower back",
  "middle back",
  "neck",
  "quadriceps",
  "shoulders",
  "traps",
  "triceps",
] as const;

export type CanonicalMuscle = (typeof CANONICAL_MUSCLES)[number];

/** SparkyFitness has fewer muscles, so some of ours share a name. */
const TO_SERVER: Record<Muscle, CanonicalMuscle> = {
  chest: "chest",
  serratus: "chest",
  "front-delts": "shoulders",
  "side-delts": "shoulders",
  "rear-delts": "shoulders",
  "rotator-cuff": "shoulders",
  lats: "lats",
  "upper-back": "middle back",
  traps: "traps",
  "lower-back": "lower back",
  biceps: "biceps",
  triceps: "triceps",
  forearms: "forearms",
  abs: "abdominals",
  obliques: "abdominals",
  "hip-flexors": "quadriceps",
  glutes: "glutes",
  abductors: "abductors",
  adductors: "adductors",
  quads: "quadriceps",
  hamstrings: "hamstrings",
  calves: "calves",
  shins: "calves",
  neck: "neck",
};

const FROM_SERVER: Record<CanonicalMuscle, Muscle[]> = {
  abdominals: ["abs"],
  abductors: ["abductors"],
  adductors: ["adductors"],
  biceps: ["biceps"],
  calves: ["calves"],
  chest: ["chest"],
  forearms: ["forearms"],
  glutes: ["glutes"],
  hamstrings: ["hamstrings"],
  lats: ["lats"],
  "lower back": ["lower-back"],
  "middle back": ["upper-back"],
  neck: ["neck"],
  quadriceps: ["quads"],
  shoulders: ["front-delts", "side-delts", "rear-delts"],
  traps: ["traps"],
  triceps: ["triceps"],
};

const isCanonical = (name: string): name is CanonicalMuscle =>
  (CANONICAL_MUSCLES as readonly string[]).includes(name);

export function toServerMuscles(muscles: Muscle[]): string[] {
  return [...new Set(muscles.map((muscle) => TO_SERVER[muscle]))];
}

export function fromServerMuscles(names: string[]): Muscle[] {
  return [...new Set(names.flatMap((name) => (isCanonical(name) ? FROM_SERVER[name] : [])))];
}

function metricOf(modality: string | null): Metric {
  switch (modality) {
    case "reps_only":
    case "bodyweight_reps":
      return "reps";
    case "duration":
    case "weight_duration":
      return "duration";
    case "weight_distance":
    case "duration_distance":
      return "distance";
    default:
      return "weight";
  }
}

/** `id` is a new id of ours. The server's id goes into the link. */
export function toOwn(e: ServerExercise, id: string): OwnExercise {
  const main = fromServerMuscles(e.primary_muscles);
  const helping = fromServerMuscles(e.secondary_muscles).filter((m) => !main.includes(m));
  return {
    id,
    name: e.name,
    muscles: main.length ? { main, helping } : null,
    equipment: toOurEquipment(e.equipment),
    metric: metricOf(e.modality),
  };
}
