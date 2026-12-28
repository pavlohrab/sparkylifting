import type { CatalogExercise } from "../catalog/types";
import { biomech } from "./biomech";

export type GearKind =
  | "bar"
  | "ez"
  | "trap"
  | "smith"
  | "dumbbell"
  | "kettlebell"
  | "stack"
  | "plate"
  | "ball"
  | "band"
  | "mat"
  | "pullup"
  | "dips"
  | "rings"
  | "wheel";

/** The words of the catalog that have a drawing. */
const KINDS = new Map<string, GearKind>([
  ["barbell", "bar"],
  ["ez-bar", "ez"],
  ["trap-bar", "trap"],
  ["smith-machine", "smith"],
  ["dumbbell", "dumbbell"],
  ["kettlebell", "kettlebell"],
  ["cable-machine", "stack"],
  ["machine", "stack"],
  ["weight-plate", "plate"],
  ["medicine-ball", "ball"],
  ["resistance-band", "band"],
  ["pull-up-bar", "pullup"],
  ["dip-station", "dips"],
  ["gymnastic-rings", "rings"],
  ["suspension-trainer", "rings"],
  ["ab-wheel", "wheel"],
]);

/** Machines that take weight plates and have no stack. */
const PLATE_LOADED = /leg press|hack squat|pendulum squat|belt squat|t bar row/i;

/** Sitting on the floor, which a chair or "sit or stand" rules out. */
const SITS_ON_FLOOR = /^sit\b.*\b(floor|legs (straight|extended)|straddle)\b/i;
const NOT_ON_FLOOR = /\b(chair|bench|stand or sit|sit or stand)\b/i;
/** On hands or forearms and knees, or in a plank. */
const ALL_FOURS =
  /plank|push up|all fours|hands and knees|forearms flat on the ground|child s pose/i;

/** Whether an exercise without equipment is done on the floor, where a mat makes sense. */
function onFloor({ id, name, steps }: CatalogExercise): boolean {
  const title = name.replace(/[^a-z0-9]+/gi, " ");
  // Crawling and walking cross the room, and a handstand is no push-up on a mat
  if (/crawl|walk|handstand/i.test(title)) return false;
  const start = steps.slice(0, 2).join(" ");
  switch (biomech(id).position) {
    case "Lying":
    case "Hands and feet on the floor":
      return true;
    case "Seated":
      return SITS_ON_FLOOR.test(start) && !NOT_ON_FLOOR.test(start);
    case "Kneeling":
    case null:
      return ALL_FOURS.test(`${title} ${start}`);
    default:
      return false;
  }
}

/** The drawing of an exercise, or null when none fits. */
export function gearOf(exercise: CatalogExercise): GearKind | null {
  if (!exercise.equipment.length) return onFloor(exercise) ? "mat" : null;
  const kind = exercise.equipment.map((word) => KINDS.get(word)).find((found) => found);
  if (kind === "stack" && PLATE_LOADED.test(exercise.name.replace(/-/g, " "))) {
    // A cable has a stack whatever the exercise is called
    return exercise.equipment.includes("cable-machine") ? "stack" : "plate";
  }
  return kind ?? null;
}
