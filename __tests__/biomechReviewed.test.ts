import reviewed from "../src/catalog/biomech-reviewed.json";
import { byId, CATALOG } from "../src/catalog/types";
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
  "barbell-bench-press", // decided on 28 December: both movements
  "barbell-hip-thrust",
  "machine-hip-thrust",
  "glute-bridge",
  "dumbbell-walking-lunge",
  "dumbbell-forward-lunge",
  "barbell-close-grip-bench-press",
  "barbell-lying-triceps-extension",
  "cable-face-pull",
  "cable-pallof-press",
  "dead-bug",
  "lat-pulldown", // decided on 28 December: both movements
  "dumbbell-bench-press", // decided on 28 December: both movements
  "pull-up", // decided on 28 December: both movements
  "push-up", // decided on 28 December: both movements
  "dumbbell-incline-bench-press", // decided on 28 December: both movements
  "barbell-incline-bench-press", // decided on 28 December: both movements
  "machine-chest-press", // decided on 28 December: both movements
  "hack-squat",
  "assisted-pull-up", // decided on 28 December: both movements
  "machine-lat-pulldown", // decided on 28 December: both movements
  "hanging-leg-raise",
  "hanging-knee-raise",
  "ab-wheel-rollout",
  "chin-up", // decided on 28 December: both movements
];

type Pin = [Plane | null, ...JointAction[]];

/** Plane, then joint actions, as they were checked. Written here again, so the file can't drift. */
const SQUAT: Pin = ["sagittal", "Knee extension", "Hip extension"];
const DEADLIFT: Pin = ["sagittal", "Hip extension", "Knee extension"];
const HINGE: Pin = ["sagittal", "Hip extension"];
const ARM_CURL: Pin = ["sagittal", "Elbow flexion"];
const TRICEPS: Pin = ["sagittal", "Elbow extension"];
const LEG_EXTENSION: Pin = ["sagittal", "Knee extension"];
const LEG_CURL: Pin = ["sagittal", "Knee flexion"];
const CALF_RAISE: Pin = ["sagittal", "Ankle plantar flexion"];
const ROW: Pin = ["sagittal", "Shoulder extension", "Elbow flexion", "Shoulder blades together"];
const PULLOVER: Pin = ["sagittal", "Shoulder extension"];
const DIP: Pin = ["sagittal", "Shoulder flexion", "Elbow extension"];
const OVERHEAD_PRESS: Pin = [
  "frontal",
  "Shoulder abduction",
  "Shoulder flexion",
  "Elbow extension",
];
const LATERAL_RAISE: Pin = ["frontal", "Shoulder abduction"];
const SHRUG: Pin = ["frontal", "Shoulder blades up"];
const HIP_ABDUCTION: Pin = ["frontal", "Hip abduction"];
const HIP_ADDUCTION: Pin = ["frontal", "Hip adduction"];
const CHEST_FLY: Pin = ["transverse", "Shoulder horizontal adduction"];
const REVERSE_FLY: Pin = ["transverse", "Shoulder horizontal abduction"];
const TWIST: Pin = ["transverse", "Spine rotation"];
const CRUNCH: Pin = ["sagittal", "Spine flexion"];
const SUPERMAN: Pin = ["sagittal", "Spine extension", "Hip extension"];
const HOLD: Pin = [null];

const PINNED: Record<string, Pin> = {
  "barbell-back-squat": SQUAT,
  "barbell-deadlift": DEADLIFT,
  "dumbbell-lateral-raise": LATERAL_RAISE,
  "leg-press": SQUAT,
  "leg-extension": LEG_EXTENSION,
  "barbell-romanian-deadlift": HINGE,
  "seated-leg-curl": LEG_CURL,
  "lying-leg-curl": LEG_CURL,
  "dumbbell-curl": ARM_CURL,
  "barbell-curl": ARM_CURL,
  "dumbbell-hammer-curl": ARM_CURL,
  "cable-triceps-pushdown": TRICEPS,
  "cable-rope-triceps-pushdown": TRICEPS,
  "cable-seated-row": ROW,
  "barbell-bent-over-row": ROW,
  "dumbbell-single-arm-row": ROW,
  "pec-deck-fly": CHEST_FLY,
  "cable-standing-chest-fly": CHEST_FLY,
  "dumbbell-fly": CHEST_FLY,
  "dumbbell-shoulder-press": OVERHEAD_PRESS,
  "dumbbell-seated-shoulder-press": OVERHEAD_PRESS,
  "barbell-overhead-press": OVERHEAD_PRESS,
  "machine-shoulder-press": OVERHEAD_PRESS,
  "dumbbell-arnold-press": OVERHEAD_PRESS,
  "cable-lateral-raise": LATERAL_RAISE,
  "machine-lateral-raise": LATERAL_RAISE,
  "dumbbell-reverse-fly": REVERSE_FLY,
  "dumbbell-goblet-squat": SQUAT,
  "dumbbell-bulgarian-split-squat": SQUAT,
  "dumbbell-romanian-deadlift": HINGE,
  "machine-standing-calf-raise": CALF_RAISE,
  "seated-calf-raise": CALF_RAISE,
  "machine-seated-row": ROW,
  "machine-t-bar-row": ROW,
  "cable-straight-arm-pulldown": PULLOVER,
  "barbell-shrug": SHRUG,
  "dumbbell-shrug": SHRUG,
  "ez-bar-curl": ARM_CURL,
  "ez-bar-preacher-curl": ARM_CURL,
  "dumbbell-incline-curl": ARM_CURL,
  "cable-curl": ARM_CURL,
  "cable-overhead-triceps-extension": TRICEPS,
  "dumbbell-overhead-triceps-extension": TRICEPS,
  "triceps-dip": DIP,
  "chest-dip": DIP,
  "bench-dip": DIP,
  "barbell-front-squat": SQUAT,
  "barbell-sumo-deadlift": DEADLIFT,
  "trap-bar-deadlift": DEADLIFT,
  "bodyweight-squat": SQUAT,
  "machine-hip-abduction": HIP_ABDUCTION,
  "machine-hip-adduction": HIP_ADDUCTION,
  plank: HOLD,
  "side-plank": HOLD,
  crunch: CRUNCH,
  "cable-kneeling-crunch": CRUNCH,
  "russian-twist": TWIST,
  "back-extension": HINGE,
  superman: SUPERMAN,
  "kettlebell-swing": HINGE,
  "nordic-hamstring-curl": LEG_CURL,
  "bodyweight-standing-calf-raise": CALF_RAISE,
};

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
  it("gives the values of the file for the back squat", () => {
    expect(reviewed).toHaveProperty("barbell-back-squat");
    expect(biomech("barbell-back-squat")).toEqual({
      ...reviewed["barbell-back-squat"],
      force: "push",
      position: "Standing",
      level: null,
      status: "reviewed",
    });
  });

  it("gives the values of the file for every exercise in it", () => {
    for (const [id, values] of FILE) {
      const { joints, plane, status } = biomech(id);
      expect([id, { joints, plane, status }]).toEqual([id, { ...values, status: "reviewed" }]);
    }
  });

  it("holds the joint actions and the plane only, because only these were checked", () => {
    const more = FILE.filter(([, e]) => Object.keys(e).sort().join() !== "joints,plane");
    expect(more.map(([id]) => id)).toEqual([]);
  });

  it("takes force, position and level from the rules", () => {
    expect(biomech("trap-bar-deadlift")).toMatchObject({
      force: "pull",
      position: "Standing",
      level: "intermediate",
    });
    expect(biomech("nordic-hamstring-curl")).toMatchObject({
      force: "pull",
      position: "Kneeling",
      level: "expert",
    });
    expect(biomech("plank")).toMatchObject({ force: "static", joints: [], plane: null });
  });

  it("has the pinned plane and joint actions, and no other exercise", () => {
    const actual = FILE.map(([id]) => [id, [biomech(id).plane, ...biomech(id).joints]]);
    expect(Object.fromEntries(actual)).toEqual(PINNED);
  });

  it("calls an exercise outside the file derived", () => {
    expect(reviewed).not.toHaveProperty("barbell-spoto-press");
    expect(biomech("barbell-spoto-press").status).toBe("derived");
  });

  it("gives a copy, so a caller can't change the file", () => {
    biomech("barbell-back-squat").joints.push("Spine rotation");
    expect(biomech("barbell-back-squat").joints).not.toContain("Spine rotation");
  });

  it("has only exercises of the catalog", () => {
    expect(FILE.map(([id]) => id).filter((id) => !byId(id))).toEqual([]);
  });

  it("has only values that the app knows", () => {
    const fits = (known: object, value: string | null) => value === null || value in known;
    const wrong = CATALOG.filter(({ id }) => {
      const e = biomech(id);
      return (
        !e.joints.every((joint) => joint in JOINTS) ||
        !fits(PLANES, e.plane) ||
        !fits(FORCES, e.force) ||
        !fits(POSITIONS, e.position) ||
        !fits(LEVELS, e.level)
      );
    });
    expect(wrong.map(({ id }) => id)).toEqual([]);
    const strange = FILE.filter(
      ([, e]) => !e.joints.every((joint) => joint in JOINTS) || !fits(PLANES, e.plane),
    );
    expect(strange.map(([id]) => id)).toEqual([]);
  });

  it("has each common exercise, or names it as a doubt", () => {
    expect(COMMON).toHaveLength(87);
    expect(COMMON.filter((id) => !(id in reviewed) && !DOUBTS.includes(id))).toEqual([]);
    expect(DOUBTS.filter((id) => id in reviewed || !COMMON.includes(id))).toEqual([]);
  });
});
