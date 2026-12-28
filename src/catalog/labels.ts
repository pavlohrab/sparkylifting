/** What the app calls the things in the catalog. */
import type { JointAction } from "../core/biomech";
import type { CatalogExercise, Mechanic, Muscle, Pattern } from "./types";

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

/** Every movement once. The three that keep the body from moving are one for a person. */
export const MOVEMENTS: readonly { name: string; patterns: Pattern[] }[] = [
  { name: "Bench press, push-ups", patterns: ["horizontal-push"] },
  { name: "Overhead press, dips", patterns: ["vertical-push"] },
  { name: "Rows", patterns: ["horizontal-pull"] },
  { name: "Pull-ups, pulldowns", patterns: ["vertical-pull"] },
  { name: "Squats", patterns: ["squat"] },
  { name: "Deadlifts, hip hinges", patterns: ["hinge"] },
  { name: "Lunges", patterns: ["lunge"] },
  { name: "Carries", patterns: ["carry"] },
  { name: "Crunches, leg raises", patterns: ["trunk-flexion"] },
  { name: "Twists", patterns: ["trunk-rotation"] },
  { name: "Side bends", patterns: ["lateral-flexion"] },
  {
    name: "Planks, holding still",
    patterns: ["anti-extension", "anti-rotation", "anti-lateral-flexion"],
  },
];

export const MECHANIC_NAME: Record<Mechanic, string> = {
  compound: "Many muscles",
  isolation: "One muscle",
};

/** What a joint does, in plain words. */
export const JOINT_PLAIN: Record<JointAction, string> = {
  "Shoulder flexion": "Upper arm goes forward or up",
  "Shoulder extension": "Upper arm goes down or back",
  "Shoulder abduction": "Upper arm goes out to the side and up",
  "Shoulder adduction": "Upper arm comes down from the side",
  "Shoulder horizontal adduction": "Upper arm moves in front of the chest",
  "Shoulder horizontal abduction": "Upper arm opens out to the side",
  "Shoulder internal rotation": "Upper arm turns in",
  "Shoulder external rotation": "Upper arm turns out",
  "Elbow flexion": "Elbow bends",
  "Elbow extension": "Elbow straightens",
  "Wrist flexion": "Wrist bends toward the palm",
  "Wrist extension": "Wrist bends toward the back of the hand",
  "Shoulder blades together": "Shoulders pull back",
  "Shoulder blades up": "Shoulders go up",
  "Hip extension": "Hip straightens",
  "Hip flexion": "Hip bends",
  "Hip abduction": "Leg goes out to the side",
  "Hip adduction": "Leg comes in from the side",
  "Knee extension": "Knee straightens",
  "Knee flexion": "Knee bends",
  "Ankle plantar flexion": "Ankle straightens",
  "Ankle dorsiflexion": "Toes come up toward the shin",
  "Spine flexion": "Back bends forward",
  "Spine extension": "Back bends backward",
  "Spine rotation": "Body twists at the waist",
  "Spine side bending": "Body bends to the side",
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
