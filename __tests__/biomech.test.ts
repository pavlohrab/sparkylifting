import { byId, CATALOG, type Muscle } from "../src/catalog/types";
import { biomech, type JointAction } from "../src/core/biomech";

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
      ["Shoulder horizontal adduction", "Elbow extension"],
      "transverse",
      "push",
    ],
    ["dumbbell-lateral-raise", ["Shoulder abduction"], "frontal", "push"],
    ["barbell-romanian-deadlift", ["Hip extension"], "sagittal", "pull"],
    ["seated-leg-curl", ["Knee flexion"], "sagittal", "pull"],
    ["pull-up", ["Shoulder adduction", "Elbow flexion"], "frontal", "pull"],
    ["chin-up", ["Shoulder extension", "Elbow flexion"], "sagittal", "pull"],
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
      ["Shoulder horizontal adduction", "Elbow extension"],
      "transverse",
      "push",
    ],
    ["frog-pump", ["Hip extension"], "sagittal", "push"],
    ["leg-resisted-concentration-curl", ["Elbow flexion"], "sagittal", "pull"],
    ["wall-seated-side-crunch", ["Spine side bending"], "frontal", "pull"],
    ["machine-seated-leg-raise-crunch", ["Hip flexion", "Spine flexion"], "sagittal", "pull"],
  ])("reads %s", (id, joints, plane, force) => {
    expect(biomech(id)).toMatchObject({ joints, plane, force });
  });

  it("calls a plank a hold", () => {
    expect(biomech("plank")).toMatchObject({ joints: [], plane: null, force: "static" });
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

  it("does not take a reverse-grip bench press for a pull or a close grip", () => {
    const reverse = biomech("barbell-reverse-grip-bench-press");
    const { joints, plane, force } = biomech("barbell-bench-press");
    expect(reverse).toMatchObject({ joints, plane, force });
    expect(joints).toHaveLength(2);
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

  it("has 268 levels, all for exercises of the catalog", () => {
    expect(CATALOG.filter((e) => biomech(e.id).level !== null)).toHaveLength(268);
  });

  it("marks every answer as derived", () => {
    expect(CATALOG.filter((e) => biomech(e.id).status !== "derived")).toEqual([]);
    expect(biomech("plank").status).toBe("derived");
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
