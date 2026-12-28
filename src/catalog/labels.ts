/** What the app calls the things in the catalog. */
import type { CatalogExercise, Muscle, Pattern } from "./types";

export const MUSCLE_NAME: Record<Muscle, string> = {
  chest: "Chest",
  serratus: "Serratus Anterior",
  "front-delts": "Front Delts",
  "side-delts": "Side Delts",
  "rear-delts": "Rear Delts",
  "rotator-cuff": "Rotator Cuff",
  lats: "Lats",
  "upper-back": "Upper Back",
  traps: "Traps",
  "lower-back": "Lower Back",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  abs: "Abs",
  obliques: "Obliques",
  "hip-flexors": "Hip Flexors",
  glutes: "Glutes",
  abductors: "Hip Abductors",
  adductors: "Hip Adductors",
  quads: "Quads",
  hamstrings: "Hamstrings",
  calves: "Calves",
  shins: "Shins",
  neck: "Neck",
};

/** Every muscle once, from the top of the body down. */
export const REGIONS: readonly { name: string; muscles: Muscle[] }[] = [
  { name: "Chest", muscles: ["chest", "serratus"] },
  { name: "Back", muscles: ["lats", "upper-back", "traps", "lower-back"] },
  { name: "Shoulders", muscles: ["front-delts", "side-delts", "rear-delts", "rotator-cuff"] },
  { name: "Arms", muscles: ["biceps", "triceps", "forearms"] },
  { name: "Core", muscles: ["abs", "obliques"] },
  {
    name: "Legs",
    muscles: [
      "hip-flexors",
      "glutes",
      "abductors",
      "adductors",
      "quads",
      "hamstrings",
      "calves",
      "shins",
    ],
  },
  { name: "Neck", muscles: ["neck"] },
];

export const PATTERN_NAME: Record<Pattern, string> = {
  "horizontal-push": "Horizontal Push",
  "vertical-push": "Vertical Push",
  "horizontal-pull": "Horizontal Pull",
  "vertical-pull": "Vertical Pull",
  squat: "Squat",
  hinge: "Hinge",
  lunge: "Lunge",
  carry: "Carry",
  "trunk-flexion": "Trunk Flexion",
  "trunk-rotation": "Trunk Rotation",
  "lateral-flexion": "Lateral Flexion",
  "anti-extension": "Anti-Extension",
  "anti-rotation": "Anti-Rotation",
  "anti-lateral-flexion": "Anti-Lateral Flexion",
};

/** Those that don't read as their id. */
const EQUIPMENT_NAME: Record<string, string> = {
  "bosu-ball": "BOSU Ball",
  "cable-machine": "Cable",
  "ez-bar": "EZ Bar",
  "pull-up-bar": "Pull-Up Bar",
  "resistance-band": "Bands",
};

const equipmentName = (id: string): string =>
  EQUIPMENT_NAME[id] ??
  id.replace(/(^|-)(.)/g, (_, dash, letter) => (dash && " ") + letter.toUpperCase());

export const musclesOf = ({ primary }: CatalogExercise): string =>
  primary.map((muscle) => MUSCLE_NAME[muscle]).join(", ");

export const equipmentOf = ({ equipment }: CatalogExercise): string =>
  equipment.map(equipmentName).join(", ") || "No equipment";
