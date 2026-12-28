import reviewed from "../src/catalog/biomech-reviewed.json";
import { byId, CATALOG, type Muscle } from "../src/catalog/types";
import {
  biomech,
  type Force,
  type JointAction,
  type Plane,
  type Position,
} from "../src/core/biomech";

const NOTHING = { joints: [], plane: null, force: null };

/** The main muscles that fit a joint action. An action without a line is never the only one. */
const FITTING: Partial<Record<JointAction, Muscle[]>> = {
  "Elbow flexion": [
    "biceps",
    "forearms",
    "lats",
    "upper-back",
    "traps",
    "side-delts",
    "rear-delts",
  ],
  "Elbow extension": ["triceps", "chest", "front-delts", "side-delts", "serratus"],
  "Knee flexion": ["hamstrings"],
  "Ankle plantar flexion": ["calves"],
  "Ankle dorsiflexion": ["shins", "calves"],
  "Hip abduction": ["abductors", "glutes"],
  "Hip adduction": ["adductors"],
  "Shoulder abduction": [
    "side-delts",
    "front-delts",
    "rear-delts",
    "traps",
    "upper-back",
    "rotator-cuff",
  ],
  "Shoulder horizontal adduction": ["chest", "triceps", "front-delts", "serratus"],
  "Shoulder horizontal abduction": ["rear-delts", "upper-back"],
  "Hip extension": ["glutes", "hamstrings", "quads", "lower-back", "adductors"],
  "Knee extension": ["quads", "glutes", "adductors", "hamstrings", "lower-back"],
  "Spine flexion": ["abs", "obliques", "hip-flexors"],
  "Spine rotation": ["obliques", "abs"],
  "Spine side bending": ["obliques"],
  "Hip flexion": ["abs", "hip-flexors", "obliques"],
  "Shoulder flexion": ["front-delts", "chest", "triceps"],
  "Shoulder extension": ["lats", "upper-back", "chest", "rear-delts", "traps"],
  "Shoulder adduction": ["lats", "upper-back"],
  "Shoulder blades up": ["traps"],
  "Wrist flexion": ["forearms"],
  "Wrist extension": ["forearms"],
  "Shoulder external rotation": ["rotator-cuff", "rear-delts"],
  "Shoulder internal rotation": ["rotator-cuff"],
  "Spine extension": ["lower-back", "glutes"],
};

describe("joint actions, plane and force", () => {
  it.each([
    [
      "barbell-bench-press",
      ["Shoulder horizontal adduction", "Shoulder flexion", "Elbow extension"],
      "transverse",
      "push",
    ],
    ["dumbbell-lateral-raise", ["Shoulder abduction"], "frontal", "push"],
    ["barbell-romanian-deadlift", ["Hip extension"], "sagittal", "pull"],
    ["seated-leg-curl", ["Knee flexion"], "sagittal", "pull"],
    ["pull-up", ["Shoulder adduction", "Shoulder extension", "Elbow flexion"], "frontal", "pull"],
    ["chin-up", ["Shoulder extension", "Shoulder adduction", "Elbow flexion"], "sagittal", "pull"],
    ["barbell-reverse-wrist-curl", ["Wrist extension"], "sagittal", "pull"],
    ["glute-bridge", ["Hip extension"], "sagittal", "push"],
    [
      "barbell-rear-delt-row",
      ["Shoulder horizontal abduction", "Elbow flexion", "Shoulder blades together"],
      "transverse",
      "pull",
    ],
    ["barbell-landmine-press", ["Shoulder flexion", "Elbow extension"], "sagittal", "push"],
    ["dumbbell-single-leg-deadlift", ["Hip extension"], "sagittal", "pull"],
    ["dumbbell-kickstand-deadlift", ["Hip extension"], "sagittal", "pull"],
    ["barbell-deadlift", ["Hip extension", "Knee extension"], "sagittal", "pull"],
    ["cable-high-pulley-curl", ["Elbow flexion"], "sagittal", "pull"],
    [
      "barbell-spoto-press",
      ["Shoulder horizontal adduction", "Shoulder flexion", "Elbow extension"],
      "transverse",
      "push",
    ],
    ["frog-pump", ["Hip extension"], "sagittal", "push"],
    [
      "dumbbell-cuban-press",
      ["Shoulder abduction", "Shoulder external rotation", "Elbow extension"],
      "frontal",
      "push",
    ],
    ["leg-resisted-concentration-curl", ["Elbow flexion"], "sagittal", "pull"],
    ["wall-seated-side-crunch", ["Spine side bending"], "frontal", "pull"],
    ["machine-seated-leg-raise-crunch", ["Hip flexion", "Spine flexion"], "sagittal", "pull"],
  ])("reads %s", (id, joints, plane, force) => {
    expect(biomech(id)).toMatchObject({ joints, plane, force });
  });

  it("gives no joint actions for a clean", () => {
    expect(byId("barbell-clean")).toBeDefined();
    expect(biomech("barbell-clean")).toMatchObject(NOTHING);
  });

  it.each([
    "dumbbell-alternating-hammer-curl-to-press",
    "dumbbell-seated-curl-to-press",
    "dumbbell-step-up-to-curl",
    "barbell-pullover-to-press",
    "barbell-sumo-deadlift-high-pull",
  ])("gives no joint actions for %s, which is several movements", (id) => {
    expect(byId(id)).toBeDefined();
    expect(biomech(id)).toMatchObject(NOTHING);
  });

  it("does not take a reverse-grip bench press for a wrist curl or a pull", () => {
    const { joints, plane, force } = biomech("barbell-close-grip-bench-press");
    expect(biomech("barbell-reverse-grip-bench-press")).toMatchObject({ joints, plane, force });
    expect(joints).toEqual(["Shoulder flexion", "Elbow extension"]);
  });

  it("never contradicts the main muscle", () => {
    const answered = CATALOG.filter((e) => biomech(e.id).joints.length > 0);
    expect(answered.length).toBeGreaterThan(700);
    const wrong = answered.filter(
      (e) =>
        !biomech(e.id).joints.some((joint) => FITTING[joint]?.some((m) => e.primary.includes(m))),
    );
    expect(wrong.map((e) => e.name)).toEqual([]);
  });

  it("reads joints only for strength exercises", () => {
    const others = CATALOG.filter((e) => e.category !== "strength");
    expect(others.length).toBeGreaterThan(0);
    for (const e of others) expect(biomech(e.id)).toMatchObject(NOTHING);
    expect(biomech("dumbbell-squat").joints).toEqual(["Knee extension", "Hip extension"]);
  });
});

const PRESS: JointAction[] = ["Shoulder flexion", "Elbow extension"];
const ROW: JointAction[] = ["Shoulder extension", "Elbow flexion", "Shoulder blades together"];
const HANDS = "Hands and feet on the floor";

describe("answers that were wrong", () => {
  it.each<[string, JointAction[], Plane | null, Force | null, Position | null]>([
    ["plate-pinch", [], null, "static", "Standing"],
    ["barbell-rear-delt-raise", ["Shoulder extension"], "sagittal", "pull", "Standing"],
    [
      "dumbbell-lateral-to-front-raise",
      ["Shoulder abduction", "Shoulder horizontal adduction"],
      "frontal",
      "push",
      "Standing",
    ],
    ["suspension-y-fly", ["Shoulder abduction"], "frontal", "pull", null],
    ["barbell-reverse-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["barbell-incline-reverse-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["barbell-decline-reverse-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["smith-machine-reverse-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["smith-machine-incline-reverse-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["smith-machine-decline-reverse-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["dumbbell-reverse-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["dumbbell-single-arm-reverse-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["dumbbell-neutral-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["dumbbell-incline-neutral-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["dumbbell-decline-neutral-grip-bench-press", PRESS, "sagittal", "push", "Lying"],
    ["incline-reverse-grip-push-up", PRESS, "sagittal", "push", HANDS],
    ["planche-push-up", PRESS, "sagittal", "push", HANDS],
    ["pseudo-planche-push-up", PRESS, "sagittal", "push", HANDS],
    ["barbell-close-grip-overhead-press", PRESS, "sagittal", "push", "Standing"],
    [
      "parallel-bar-side-leg-raise",
      ["Hip flexion", "Spine side bending"],
      "sagittal",
      "pull",
      null,
    ],
    [
      "hanging-twisting-leg-raise",
      ["Spine rotation", "Hip flexion"],
      "transverse",
      "pull",
      "Hanging",
    ],
    ["decline-twisting-sit-up", ["Spine rotation", "Spine flexion"], "transverse", "pull", "Lying"],
    [
      "band-kneeling-rotational-crunch",
      ["Spine rotation", "Spine flexion"],
      "transverse",
      "pull",
      "Kneeling",
    ],
    [
      "band-standing-rotational-crunch",
      ["Spine rotation", "Spine flexion"],
      "transverse",
      "pull",
      "Standing",
    ],
    ["bicycle-crunch", ["Spine rotation", "Spine flexion"], "transverse", "pull", "Lying"],
    ["band-bicycle-crunch", ["Spine rotation", "Spine flexion"], "transverse", "pull", "Lying"],
    ["oblique-crunch", ["Spine rotation", "Spine flexion"], "transverse", "pull", "Lying"],
    [
      "hanging-oblique-knee-raise",
      ["Spine rotation", "Hip flexion"],
      "transverse",
      "pull",
      "Hanging",
    ],
    ["cable-kayak-row", [...ROW, "Spine rotation"], "sagittal", "pull", "Standing"],
    [
      "cable-stability-ball-chest-press",
      ["Shoulder horizontal adduction", "Shoulder flexion", "Elbow extension"],
      "transverse",
      "push",
      "Lying",
    ],
    [
      "cable-stability-ball-incline-fly",
      ["Shoulder horizontal adduction"],
      "transverse",
      "push",
      "Lying",
    ],
    [
      "dumbbell-stability-ball-chest-press",
      ["Shoulder horizontal adduction", "Shoulder flexion", "Elbow extension"],
      "transverse",
      "push",
      "Lying",
    ],
    [
      "dumbbell-stability-ball-fly",
      ["Shoulder horizontal adduction"],
      "transverse",
      "push",
      "Lying",
    ],
    [
      "dumbbell-stability-ball-single-arm-chest-press",
      ["Shoulder horizontal adduction", "Shoulder flexion", "Elbow extension"],
      "transverse",
      "push",
      "Lying",
    ],
    ["ghd-sit-up", ["Spine flexion", "Hip flexion"], "sagittal", "pull", "Seated"],
    ["wall-seated-side-crunch", ["Spine side bending"], "frontal", "pull", "Seated"],
    ["dumbbell-single-arm-row", ROW, "sagittal", "pull", "Standing"],
    ["kettlebell-single-arm-row", ROW, "sagittal", "pull", "Standing"],
    ["stability-ball-pike", ["Hip flexion"], "sagittal", "pull", null],
    ["suspension-pike", ["Hip flexion"], "sagittal", "pull", null],
    ["band-hip-flexor-march", ["Hip flexion"], "sagittal", "pull", "Standing"],
    ["hanging-windshield-wiper", ["Spine rotation"], "transverse", "pull", "Hanging"],
    ["lying-windshield-wiper", ["Spine rotation"], "transverse", "pull", "Lying"],
    ["single-leg-step-down", ["Knee extension", "Hip extension"], "sagittal", "push", "Standing"],
    ["sit-to-stand", ["Knee extension", "Hip extension"], "sagittal", "push", "Seated"],
    ["alternating-heel-touch", ["Spine side bending"], "frontal", "pull", "Lying"],
    ["side-plank-dip", ["Spine side bending"], "frontal", "pull", HANDS],
    ["band-terminal-knee-extension", ["Knee extension"], "sagittal", "push", "Standing"],
  ])("reads %s", (id, joints, plane, force, position) => {
    expect(biomech(id)).toMatchObject({ joints, plane, force, position });
  });

  it.each([
    "ab-wheel-rollout",
    "ab-wheel-standing-rollout",
    "band-assisted-ab-wheel-rollout",
    "band-overhead-pallof-press",
    "band-pallof-press",
    "barbell-rollout",
    "barbell-standing-rollout",
    "bird-dog",
    "cable-pallof-press",
    "dead-bug",
    "dragon-flag",
    "dumbbell-side-plank-rear-delt-fly",
    "foam-roller-body-saw",
    "front-lever-raise",
    "hollow-body-rock",
    "plank-shoulder-tap",
    "plank-up-down",
    "reverse-plank-with-leg-lift",
    "ring-fallout",
    "side-plank-hip-abduction",
    "side-plank-hip-adduction",
    "stability-ball-stir-the-pot",
    "suspension-fallout",
    "flutter-kick",
    "prone-flutter-kick",
    "scissor-kick",
  ])("does not call %s a hold", (id) => {
    expect(byId(id)).toBeDefined();
    expect(biomech(id)).toMatchObject(NOTHING);
  });

  it.each(["plank", "weighted-plank", "wall-sit", "dead-hang"])("calls %s a hold", (id) => {
    expect(biomech(id)).toMatchObject({ joints: [], plane: null, force: "static" });
  });
});

describe("one exercise for each rule", () => {
  it.each<[string, JointAction[], Plane | null, Force | null, Position | null]>([
    ["barbell-reverse-wrist-curl", ["Wrist extension"], "sagittal", "pull", "Kneeling"],
    ["barbell-wrist-curl", ["Wrist flexion"], "sagittal", "pull", "Kneeling"],
    ["lying-neck-curl", [], null, null, "Lying"],
    ["seated-leg-curl", ["Knee flexion"], "sagittal", "pull", "Seated"],
    ["band-terminal-knee-extension", ["Knee extension"], "sagittal", "push", "Standing"],
    ["band-squat-to-row", [], null, null, "Standing"],
    ["barbell-pullover-to-press", [], null, null, "Lying"],
    ["barbell-squat-jerk", [], null, null, "Standing"],
    ["band-lying-hip-internal-rotation", [], null, null, "Lying"],
    ["band-external-rotation", ["Shoulder external rotation"], "transverse", "pull", "Standing"],
    ["band-internal-rotation", ["Shoulder internal rotation"], "transverse", "push", "Standing"],
    ["tibialis-raise", ["Ankle dorsiflexion"], "sagittal", "pull", null],
    ["barbell-standing-calf-raise", ["Ankle plantar flexion"], "sagittal", "push", "Standing"],
    ["cable-hip-abduction", ["Hip abduction"], "frontal", "push", "Standing"],
    ["machine-hip-adduction", ["Hip adduction"], "frontal", "pull", "Seated"],
    ["barbell-upright-row", ["Shoulder abduction", "Elbow flexion"], "frontal", "pull", "Standing"],
    ["barbell-shrug", ["Shoulder blades up"], "frontal", "pull", "Standing"],
    ["band-pull-apart", ["Shoulder horizontal abduction"], "transverse", "pull", null],
    [
      "band-face-pull",
      [
        "Shoulder horizontal abduction",
        "Shoulder external rotation",
        "Elbow flexion",
        "Shoulder blades together",
      ],
      "transverse",
      "pull",
      "Standing",
    ],
    ["barbell-front-raise", ["Shoulder flexion"], "sagittal", "push", "Standing"],
    ["band-y-raise", ["Shoulder abduction"], "frontal", "push", "Standing"],
    ["barbell-pullover", ["Shoulder extension"], "sagittal", "pull", "Lying"],
    ["scapular-pull-up", [], null, null, "Hanging"],
    ["band-glute-kickback", ["Hip extension"], "sagittal", "push", "Standing"],
    ["scapular-dip", [], null, null, null],
    ["triceps-dip", ["Shoulder flexion", "Elbow extension"], "sagittal", "push", null],
    ["band-triceps-pushdown", ["Elbow extension"], "sagittal", "push", "Standing"],
    [
      "pike-push-up",
      ["Shoulder abduction", "Elbow extension"],
      "frontal",
      "push",
      "Hands and feet on the floor",
    ],
    ["scapular-push-up", [], null, null, "Hands and feet on the floor"],
    [
      "barbell-landmine-press",
      ["Shoulder flexion", "Elbow extension"],
      "sagittal",
      "push",
      "Standing",
    ],
    [
      "band-shoulder-press",
      ["Shoulder abduction", "Shoulder flexion", "Elbow extension"],
      "frontal",
      "push",
      "Standing",
    ],
    [
      "barbell-behind-the-neck-press",
      ["Shoulder abduction", "Elbow extension"],
      "frontal",
      "push",
      "Standing",
    ],
    ["floor-back-extension", ["Spine extension"], "sagittal", "pull", "Lying"],
    ["glute-bridge", ["Hip extension"], "sagittal", "push", "Lying"],
    ["barbell-romanian-deadlift", ["Hip extension"], "sagittal", "pull", "Standing"],
    ["superman", ["Spine extension", "Hip extension"], "sagittal", "pull", "Lying"],
    [
      "barbell-lateral-lunge",
      ["Knee extension", "Hip extension", "Hip adduction"],
      "frontal",
      "push",
      "Standing",
    ],
    ["barbell-back-squat", ["Knee extension", "Hip extension"], "sagittal", "push", "Standing"],
    ["mcgill-curl-up", [], null, null, "Lying"],
    ["barbell-curl", ["Elbow flexion"], "sagittal", "pull", "Standing"],
    ["russian-twist", ["Spine rotation"], "transverse", "pull", "Seated"],
    ["cable-seated-crunch", ["Spine flexion"], "sagittal", "pull", "Seated"],
    ["seated-leg-raise", ["Hip flexion"], "sagittal", "pull", "Seated"],
    ["cat-cow", [], null, null, "Hands and feet on the floor"],
    [
      "neutral-grip-lat-pulldown",
      ["Shoulder extension", "Shoulder adduction", "Elbow flexion"],
      "sagittal",
      "pull",
      "Seated",
    ],
    [
      "barbell-incline-bench-press",
      ["Shoulder horizontal adduction", "Shoulder flexion", "Elbow extension"],
      "transverse",
      "push",
      "Lying",
    ],
  ])("reads %s", (id, joints, plane, force, position) => {
    expect(biomech(id)).toEqual(expect.objectContaining({ joints, plane, force, position }));
  });
});

describe("both movements of the upper arm, decided on 28 December", () => {
  const FLAT: JointAction[] = [
    "Shoulder horizontal adduction",
    "Shoulder flexion",
    "Elbow extension",
  ];
  const OUT: JointAction[] = ["Shoulder adduction", "Shoulder extension", "Elbow flexion"];
  const FRONT: JointAction[] = ["Shoulder extension", "Shoulder adduction", "Elbow flexion"];
  const ONE: JointAction[] = ["Shoulder horizontal adduction", "Elbow extension"];
  const CLOSE: JointAction[] = ["Shoulder flexion", "Elbow extension"];
  const BEHIND: JointAction[] = ["Shoulder adduction", "Elbow flexion"];

  it.each<[string, JointAction[], Plane]>([
    ["assisted-pull-up", OUT, "frontal"],
    ["lat-pulldown", OUT, "frontal"],
    ["machine-lat-pulldown", OUT, "frontal"],
    ["assisted-chin-up", FRONT, "sagittal"],
    ["reverse-grip-lat-pulldown", FRONT, "sagittal"],
    ["push-up", FLAT, "transverse"],
    ["decline-push-up", FLAT, "transverse"],
    ["dumbbell-bench-press", FLAT, "transverse"],
    ["dumbbell-incline-bench-press", FLAT, "transverse"],
    ["machine-chest-press", FLAT, "transverse"],
    ["smith-machine-incline-bench-press", FLAT, "transverse"],
    ["barbell-floor-press", FLAT, "transverse"],
    ["barbell-decline-bench-press", ONE, "transverse"],
    ["machine-decline-chest-press", ONE, "transverse"],
    ["cable-decline-bench-press", ONE, "transverse"],
    ["cable-bench-press", FLAT, "transverse"],
    ["cable-incline-bench-press", FLAT, "transverse"],
    ["cable-standing-chest-press", FLAT, "transverse"],
    ["band-bench-press", FLAT, "transverse"],
    ["band-seated-chest-press", FLAT, "transverse"],
    ["kettlebell-floor-press", FLAT, "transverse"],
    ["plate-svend-press", FLAT, "transverse"],
    ["ez-bar-close-grip-bench-press", CLOSE, "sagittal"],
    ["behind-the-neck-lat-pulldown", BEHIND, "frontal"],
    ["behind-the-neck-pull-up", BEHIND, "frontal"],
  ])("reads %s", (id, joints, plane) => {
    expect(biomech(id)).toMatchObject({ joints, plane });
  });
});

describe("position", () => {
  it.each([
    ["barbell-bench-press", "Lying"],
    ["seated-leg-curl", "Seated"],
    ["pull-up", "Hanging"],
    ["kneeling-push-up", "Kneeling"],
    ["push-up", "Hands and feet on the floor"],
    ["barbell-back-squat", "Standing"],
    ["leg-press", "Seated"],
    ["back-lever", "Hanging"],
    ["weighted-muscle-up", "Hanging"],
    ["barbell-hang-clean", "Standing"],
    ["dumbbell-bent-over-row", "Standing"],
    ["dumbbell-spider-curl", "Lying"],
    ["dumbbell-incline-curl", "Seated"],
    ["captains-chair-leg-raise", null],
    ["cable-standing-crunch", "Standing"],
    ["wall-push-up", "Standing"],
    ["sledgehammer-tire-slam", "Standing"],
    ["handstand", null],
    ["handstand-push-up", null],
    ["weighted-chest-dip", null],
    ["bench-dip", "Seated"],
  ])("reads %s", (id, position) => {
    expect(byId(id)).toBeDefined();
    expect(biomech(id).position).toBe(position);
  });
});

describe("level and status", () => {
  it("knows the level of some exercises", () => {
    expect(biomech("barbell-bench-press").level).toBe("beginner");
    expect(biomech("barbell-deadlift").level).toBe("intermediate");
    expect(biomech("barbell-front-squat").level).toBe("expert");
    expect(biomech("barbell-back-squat").level).toBeNull();
  });

  it.each([
    ["push-up", "beginner"],
    ["pull-up", "intermediate"],
    ["chin-up", "intermediate"],
    ["trap-bar-deadlift", "intermediate"],
    ["dragon-flag", "expert"],
  ])("puts %s at %s", (id, level) => {
    expect(biomech(id).level).toBe(level);
  });

  it("has 270 levels, all for exercises of the catalog", () => {
    expect(CATALOG.filter((e) => biomech(e.id).level !== null)).toHaveLength(270);
  });

  it("marks every answer as derived that isn't in the file of checked exercises", () => {
    const outside = CATALOG.filter((e) => !(e.id in reviewed));
    expect(outside.filter((e) => biomech(e.id).status !== "derived")).toEqual([]);
    expect(biomech("wall-sit").status).toBe("derived");
  });

  it("knows nothing about an exercise outside the catalog", () => {
    expect(biomech("no-such-exercise")).toEqual({
      ...NOTHING,
      position: null,
      level: null,
      status: "derived",
    });
  });
});
