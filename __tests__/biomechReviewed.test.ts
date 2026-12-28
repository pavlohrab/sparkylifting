import reviewed from "../src/catalog/biomech-reviewed.json";
import { byId } from "../src/catalog/types";
import {
  biomech,
  type Biomech,
  type Force,
  type JointAction,
  type Plane,
  type Position,
} from "../src/core/biomech";

/** The most common exercises. Each one is checked, or it is in `DOUBTS`. */
const COMMON = `
    barbell-bench-press barbell-back-squat barbell-deadlift lat-pulldown dumbbell-bench-press
    dumbbell-lateral-raise leg-press leg-extension barbell-romanian-deadlift seated-leg-curl
    lying-leg-curl pull-up push-up dumbbell-curl barbell-curl dumbbell-hammer-curl
    cable-triceps-pushdown cable-rope-triceps-pushdown cable-seated-row barbell-bent-over-row
    dumbbell-single-arm-row dumbbell-incline-bench-press barbell-incline-bench-press
    machine-chest-press pec-deck-fly cable-standing-chest-fly dumbbell-fly dumbbell-shoulder-press
    dumbbell-seated-shoulder-press barbell-overhead-press machine-shoulder-press
    dumbbell-arnold-press cable-lateral-raise machine-lateral-raise cable-face-pull
    dumbbell-reverse-fly barbell-hip-thrust machine-hip-thrust hack-squat dumbbell-goblet-squat
    dumbbell-bulgarian-split-squat dumbbell-walking-lunge dumbbell-forward-lunge
    dumbbell-romanian-deadlift machine-standing-calf-raise seated-calf-raise chin-up
    assisted-pull-up machine-lat-pulldown machine-seated-row machine-t-bar-row
    cable-straight-arm-pulldown barbell-shrug dumbbell-shrug ez-bar-curl ez-bar-preacher-curl
    dumbbell-incline-curl cable-curl cable-overhead-triceps-extension
    barbell-lying-triceps-extension dumbbell-overhead-triceps-extension
    barbell-close-grip-bench-press triceps-dip chest-dip bench-dip barbell-front-squat
    barbell-sumo-deadlift trap-bar-deadlift glute-bridge bodyweight-squat machine-hip-abduction
    machine-hip-adduction plank side-plank crunch cable-kneeling-crunch hanging-leg-raise
    hanging-knee-raise ab-wheel-rollout russian-twist dead-bug cable-pallof-press back-extension
    superman kettlebell-swing nordic-hamstring-curl bodyweight-standing-calf-raise`
  .trim()
  .split(/\s+/);

/** Common exercises that no source settles. They keep the answer of the rules. */
const DOUBTS = [
  "lat-pulldown",
  "dumbbell-bench-press",
  "pull-up",
  "push-up",
  "dumbbell-incline-bench-press",
  "barbell-incline-bench-press",
  "machine-chest-press",
  "hack-squat",
  "assisted-pull-up",
  "machine-lat-pulldown",
  "hanging-leg-raise",
  "hanging-knee-raise",
  "ab-wheel-rollout",
];

// Records, so that a value that is added to a union and missing here stops the type check
const JOINTS: Record<JointAction, true> = {
  "Shoulder flexion": true,
  "Shoulder extension": true,
  "Shoulder abduction": true,
  "Shoulder adduction": true,
  "Shoulder horizontal adduction": true,
  "Shoulder horizontal abduction": true,
  "Shoulder internal rotation": true,
  "Shoulder external rotation": true,
  "Elbow flexion": true,
  "Elbow extension": true,
  "Wrist flexion": true,
  "Wrist extension": true,
  "Shoulder blades together": true,
  "Shoulder blades up": true,
  "Hip extension": true,
  "Hip flexion": true,
  "Hip abduction": true,
  "Hip adduction": true,
  "Knee extension": true,
  "Knee flexion": true,
  "Ankle plantar flexion": true,
  "Ankle dorsiflexion": true,
  "Spine flexion": true,
  "Spine extension": true,
  "Spine rotation": true,
  "Spine side bending": true,
};
const PLANES: Record<Plane, true> = { sagittal: true, frontal: true, transverse: true };
const FORCES: Record<Force, true> = { push: true, pull: true, static: true };
const POSITIONS: Record<Position, true> = {
  Hanging: true,
  Kneeling: true,
  Seated: true,
  Lying: true,
  "Hands and feet on the floor": true,
  Standing: true,
};
const LEVELS: Record<NonNullable<Biomech["level"]>, true> = {
  beginner: true,
  intermediate: true,
  expert: true,
};

const FILE = Object.entries(reviewed);

describe("checked joint actions", () => {
  it("gives the values of the file for the bench press", () => {
    expect(reviewed).toHaveProperty("barbell-bench-press");
    expect(biomech("barbell-bench-press")).toEqual({
      ...reviewed["barbell-bench-press"],
      status: "reviewed",
    });
  });

  it("gives the values of the file for every exercise in it", () => {
    for (const [id, values] of FILE) {
      expect([id, biomech(id)]).toEqual([id, { ...values, status: "reviewed" }]);
    }
  });

  it("calls an exercise outside the file derived", () => {
    expect(reviewed).not.toHaveProperty("barbell-spoto-press");
    expect(biomech("barbell-spoto-press").status).toBe("derived");
  });

  it("gives a copy, so a caller can't change the file", () => {
    biomech("barbell-bench-press").joints.push("Spine rotation");
    expect(biomech("barbell-bench-press").joints).not.toContain("Spine rotation");
  });

  it("has only exercises of the catalog", () => {
    expect(FILE.map(([id]) => id).filter((id) => !byId(id))).toEqual([]);
  });

  it("has only values that the app knows", () => {
    const fits = (known: object, value: string | null) => value === null || value in known;
    const wrong = FILE.filter(
      ([, e]) =>
        !e.joints.every((joint) => joint in JOINTS) ||
        !fits(PLANES, e.plane) ||
        !fits(FORCES, e.force) ||
        !fits(POSITIONS, e.position) ||
        !fits(LEVELS, e.level),
    );
    expect(wrong.map(([id]) => id)).toEqual([]);
  });

  it("has each common exercise, or names it as a doubt", () => {
    expect(COMMON).toHaveLength(87);
    expect(COMMON.filter((id) => !(id in reviewed) && !DOUBTS.includes(id))).toEqual([]);
    expect(DOUBTS.filter((id) => id in reviewed || !COMMON.includes(id))).toEqual([]);
  });
});
