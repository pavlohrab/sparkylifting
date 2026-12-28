/**
 * What the joints do in an exercise. The joints and the plane of the common exercises are checked
 * against sources and stand in `biomech-reviewed.json`. Everything else is worked out by rule from
 * the name, movement and muscles, and an exercise that fits no rule gets no joint actions.
 */
import reviewed from "../catalog/biomech-reviewed.json";
import { byId } from "../catalog/types";
import type { CatalogExercise } from "../catalog/types";

export type JointAction =
  | "Shoulder flexion"
  | "Shoulder extension"
  | "Shoulder abduction"
  | "Shoulder adduction"
  | "Shoulder horizontal adduction"
  | "Shoulder horizontal abduction"
  | "Shoulder internal rotation"
  | "Shoulder external rotation"
  | "Elbow flexion"
  | "Elbow extension"
  | "Wrist flexion"
  | "Wrist extension"
  | "Shoulder blades together"
  | "Shoulder blades up"
  | "Hip extension"
  | "Hip flexion"
  | "Hip abduction"
  | "Hip adduction"
  | "Knee extension"
  | "Knee flexion"
  | "Ankle plantar flexion"
  | "Ankle dorsiflexion"
  | "Spine flexion"
  | "Spine extension"
  | "Spine rotation"
  | "Spine side bending";

export type Plane = "sagittal" | "frontal" | "transverse";

export type Force = "push" | "pull" | "static";

export type Position =
  "Hanging" | "Kneeling" | "Seated" | "Lying" | "Hands and feet on the floor" | "Standing";

export type Level = "beginner" | "intermediate" | "expert";

export type Biomech = {
  joints: JointAction[];
  plane: Plane | null;
  force: Force | null;
  position: Position | null;
  level: Level | null;
  status: "reviewed" | "derived";
};

/** `for` says what the pattern catches. `null` means that the exercise gets no joint actions. */
type Rule = { for: string; name: RegExp; does: [JointAction[], Plane, Force] | null };

/** The first rule that fits wins, so an exception stands above its rule. Names are `plain`. */
const RULES: Rule[] = [
  // Forearms, neck and carries
  {
    for: "reverse wrist curl",
    name: /reverse.*wrist.*curl/,
    does: [["Wrist extension"], "sagittal", "pull"],
  },
  {
    for: "wrist curl",
    name: /wrist.*curl|finger curl/,
    does: [["Wrist flexion"], "sagittal", "pull"],
  },
  {
    for: "other forearm work, neck, carries",
    name: /\bwrist\b|finger|gripper|grip squeeze|forearm|neck (curl|extension|flexion)|reverse plank|carry|\bwalk\b|toe touch|around the world/,
    does: null,
  },

  // Knee alone, before the curls and squats
  {
    for: "leg curl",
    name: /leg curl|nordic hamstring|hamstring curl/,
    does: [["Knee flexion"], "sagittal", "pull"],
  },
  {
    for: "leg extension",
    name: /leg extension|terminal knee extension|reverse nordic|sissy/,
    does: [["Knee extension"], "sagittal", "push"],
  },

  // Several movements in one
  {
    for: "lunge, squat or deadlift with an arm movement",
    name: /lunge.*(curl|press|twist|rotation|overhead|pass)|squat.*(press|curl|row|jump)|deadlift.*(row|press)/,
    does: null,
  },
  {
    for: "one movement into another",
    name: /\bto (curl|press)$|\bhigh pull\b/,
    does: null,
  },
  {
    for: "Olympic lifts and whole-body movements",
    name: /thruster|burpee|clean|snatch(?! grip)|jerk|turkish|man maker|devil/,
    does: null,
  },

  // Rotation, ankle and hip alone
  { for: "hip rotation", name: /hip.*(external|internal) rotation/, does: null },
  {
    for: "shoulder external rotation",
    name: /external rotation/,
    does: [["Shoulder external rotation"], "transverse", "pull"],
  },
  {
    for: "shoulder internal rotation",
    name: /internal rotation/,
    does: [["Shoulder internal rotation"], "transverse", "push"],
  },
  {
    for: "shin raise",
    name: /tibialis|toe raise|dorsiflexion|reverse calf/,
    does: [["Ankle dorsiflexion"], "sagittal", "pull"],
  },
  {
    for: "calf raise",
    name: /calf (raise|press)/,
    does: [["Ankle plantar flexion"], "sagittal", "push"],
  },
  {
    for: "hip abduction",
    name: /hip abduction|clamshell|fire hydrant/,
    does: [["Hip abduction"], "frontal", "push"],
  },
  {
    for: "hip adduction",
    name: /hip adduction|copenhagen/,
    does: [["Hip adduction"], "frontal", "pull"],
  },

  // Shoulders, flies and raises
  {
    for: "upright row",
    name: /upright row/,
    does: [["Shoulder abduction", "Elbow flexion"], "frontal", "pull"],
  },
  { for: "shrug", name: /shrug/, does: [["Shoulder blades up"], "frontal", "pull"] },
  {
    for: "rear delt raise with a barbell, where the hands can't open",
    name: /barbell rear delt raise/,
    does: [["Shoulder extension"], "sagittal", "pull"],
  },
  {
    for: "Y-fly, which pulls the arms up overhead",
    name: /\by fly/,
    does: [["Shoulder abduction"], "frontal", "pull"],
  },
  {
    for: "reverse fly",
    name: /reverse fly|reverse pec deck|pull apart|rear delt (fly|raise)/,
    does: [["Shoulder horizontal abduction"], "transverse", "pull"],
  },
  {
    for: "face pull",
    name: /face pull/,
    does: [
      [
        "Shoulder horizontal abduction",
        "Shoulder external rotation",
        "Elbow flexion",
        "Shoulder blades together",
      ],
      "transverse",
      "pull",
    ],
  },
  {
    for: "chest fly",
    name: /\bfly\b|pec deck|crossover(?!.*pulldown)/,
    does: [["Shoulder horizontal adduction"], "transverse", "push"],
  },
  {
    for: "raise to the side, then forward",
    name: /lateral to front raise/,
    does: [["Shoulder abduction", "Shoulder horizontal adduction"], "frontal", "push"],
  },
  {
    for: "lateral raise",
    name: /lateral raise|side raise/,
    does: [["Shoulder abduction"], "frontal", "push"],
  },
  { for: "front raise", name: /front raise/, does: [["Shoulder flexion"], "sagittal", "push"] },
  {
    for: "Y-raise",
    name: /\by raise|scaption/,
    does: [["Shoulder abduction"], "frontal", "push"],
  },

  // Pulls
  {
    for: "pullover",
    name: /pullover|straight arm pulldown/,
    does: [["Shoulder extension"], "sagittal", "pull"],
  },
  { for: "scapular pull-up", name: /scapular.*(pulldown|pull up|chin up)/, does: null },
  {
    for: "pull-up or pulldown behind the neck, with the elbows straight out to the sides",
    name: /behind the neck (lat pulldown|pull up)/,
    does: [["Shoulder adduction", "Elbow flexion"], "frontal", "pull"],
  },
  {
    for: "pull-up or pulldown with the elbows in front",
    name: /chin up|(close grip|reverse grip|neutral).*(pulldown|pull up)/,
    does: [["Shoulder extension", "Shoulder adduction", "Elbow flexion"], "sagittal", "pull"],
  },
  {
    for: "pull-up or pulldown with the elbows out",
    name: /pulldown|pull up/,
    does: [["Shoulder adduction", "Shoulder extension", "Elbow flexion"], "frontal", "pull"],
  },
  {
    for: "row with the elbows wide",
    name: /rear delt row/,
    does: [
      ["Shoulder horizontal abduction", "Elbow flexion", "Shoulder blades together"],
      "transverse",
      "pull",
    ],
  },
  {
    for: "kayak row, which turns the chest",
    name: /kayak row/,
    does: [
      ["Shoulder extension", "Elbow flexion", "Shoulder blades together", "Spine rotation"],
      "sagittal",
      "pull",
    ],
  },
  {
    for: "row",
    name: /\brow\b/,
    does: [["Shoulder extension", "Elbow flexion", "Shoulder blades together"], "sagittal", "pull"],
  },

  // Pushes
  {
    for: "glute kickback",
    name: /glute.*kickback|donkey.*kickback/,
    does: [["Hip extension"], "sagittal", "push"],
  },
  {
    for: "side bend from the floor",
    name: /side plank dip|heel touch/,
    does: [["Spine side bending"], "frontal", "pull"],
  },
  { for: "scapular dip", name: /(scapular|hip).*\bdip\b/, does: null },
  {
    for: "dip",
    name: /\bdip\b/,
    does: [["Shoulder flexion", "Elbow extension"], "sagittal", "push"],
  },
  {
    for: "triceps extension",
    name: /triceps|pushdown|skull|kickback|jm press|tate/,
    does: [["Elbow extension"], "sagittal", "push"],
  },
  {
    for: "vertical push-up",
    name: /(pike|handstand) push up/,
    does: [["Shoulder abduction", "Elbow extension"], "frontal", "push"],
  },
  { for: "scapular push-up", name: /scapular push up/, does: null },
  {
    for: "bench press or push-up with the elbows close to the body",
    name: /(close grip|reverse grip|neutral grip|diamond).*(bench press|push up)|planche push up/,
    does: [["Shoulder flexion", "Elbow extension"], "sagittal", "push"],
  },
  {
    for: "push-up",
    name: /push up/,
    does: [
      ["Shoulder horizontal adduction", "Shoulder flexion", "Elbow extension"],
      "transverse",
      "push",
    ],
  },
  {
    for: "decline press",
    name: /decline.* press/,
    does: [["Shoulder horizontal adduction", "Elbow extension"], "transverse", "push"],
  },
  {
    for: "flat or incline chest press",
    name: /(bench|chest|floor|hex|svend|incline|guillotine|pin|spoto) press/,
    does: [
      ["Shoulder horizontal adduction", "Shoulder flexion", "Elbow extension"],
      "transverse",
      "push",
    ],
  },
  {
    for: "landmine press, which goes up and forward",
    name: /landmine press/,
    does: [["Shoulder flexion", "Elbow extension"], "sagittal", "push"],
  },
  {
    for: "close-grip overhead press, with the elbows in front",
    name: /close grip.*(overhead|shoulder) press/,
    does: [["Shoulder flexion", "Elbow extension"], "sagittal", "push"],
  },
  {
    for: "press behind the neck, with the elbows straight out to the sides",
    name: /behind the neck press/,
    does: [["Shoulder abduction", "Elbow extension"], "frontal", "push"],
  },
  {
    for: "Cuban press, which turns the upper arms out before the press",
    name: /cuban/,
    does: [
      ["Shoulder abduction", "Shoulder external rotation", "Elbow extension"],
      "frontal",
      "push",
    ],
  },
  {
    for: "overhead press, with the elbows a little in front",
    name: /overhead press|shoulder press|military|arnold|bradford press|push press|z press|bottoms up press/,
    does: [["Shoulder abduction", "Shoulder flexion", "Elbow extension"], "frontal", "push"],
  },

  // Hips and legs
  {
    for: "floor back extension",
    name: /floor back extension/,
    does: [["Spine extension"], "sagittal", "pull"],
  },
  {
    for: "bridge and hip thrust",
    name: /glute bridge|hip thrust|frog pump|donkey kick/,
    does: [["Hip extension"], "sagittal", "push"],
  },
  {
    for: "hip hinge",
    name: /pull through|back extension|hyperextension|romanian|good morning|\bswing\b|stiff leg/,
    does: [["Hip extension"], "sagittal", "pull"],
  },
  {
    for: "superman",
    name: /superman/,
    does: [["Spine extension", "Hip extension"], "sagittal", "pull"],
  },
  {
    for: "deadlift on one leg, with the knee almost still",
    name: /(single leg|kickstand) deadlift/,
    does: [["Hip extension"], "sagittal", "pull"],
  },
  {
    for: "deadlift",
    name: /deadlift|rack pull/,
    does: [["Hip extension", "Knee extension"], "sagittal", "pull"],
  },
  {
    for: "lateral lunge",
    name: /lateral lunge|cossack|side lunge/,
    does: [["Knee extension", "Hip extension", "Hip adduction"], "frontal", "push"],
  },
  {
    for: "squat, leg press, lunge, step-up and step-down",
    name: /squat|leg press|lunge|step (up|down)|sit to stand/,
    does: [["Knee extension", "Hip extension"], "sagittal", "push"],
  },

  // Arms and trunk
  { for: "curls that are not of the elbow", name: /jefferson curl|curl up/, does: null },
  { for: "biceps curl", name: /curl/, does: [["Elbow flexion"], "sagittal", "pull"] },
  {
    for: "sit-up or crunch with a turn",
    name: /(twisting|rotational|bicycle|oblique) (sit up|crunch)/,
    does: [["Spine rotation", "Spine flexion"], "transverse", "pull"],
  },
  {
    for: "leg raise with a turn",
    name: /twisting leg raise|oblique knee raise/,
    does: [["Spine rotation", "Hip flexion"], "transverse", "pull"],
  },
  {
    for: "trunk rotation",
    name: /twist|wood ?chop|bicycle|rotation|windshield wiper/,
    does: [["Spine rotation"], "transverse", "pull"],
  },
  {
    for: "side bend",
    name: /side bend|side crunch/,
    does: [["Spine side bending"], "frontal", "pull"],
  },
  {
    for: "leg raise that also curls the trunk",
    name: /hanging.*(leg|knee) raise|leg raise crunch|v up|toes to bar/,
    does: [["Hip flexion", "Spine flexion"], "sagittal", "pull"],
  },
  {
    for: "leg raise to one side",
    name: /side leg raise/,
    does: [["Hip flexion", "Spine side bending"], "sagittal", "pull"],
  },
  {
    for: "leg raise",
    name: /leg raise|knee raise|knee tuck|leg lift/,
    does: [["Hip flexion"], "sagittal", "pull"],
  },
  {
    for: "pike and hip-flexor march",
    name: /(ball|suspension) pike$|hip flexor march/,
    does: [["Hip flexion"], "sagittal", "pull"],
  },
  { for: "sit-up", name: /sit up/, does: [["Spine flexion", "Hip flexion"], "sagittal", "pull"] },
  { for: "crunch", name: /crunch/, does: [["Spine flexion"], "sagittal", "pull"] },
];

/**
 * The name is read before the steps, and the first line that fits wins.
 * `null` is for a position that has no name here, such as support on the hands.
 */
const POSITION_BY_NAME: [Position | null, RegExp][] = [
  [null, /handstand|human flag|frog stand|weighted (chest|triceps|straight bar) dip/],
  // Lie back on the ball, or sit on it first and walk forward
  ["Lying", /stability ball.*(press|fly)/],
  // The hips are on the pad and the trunk is free
  ["Seated", /ghd sit up/],
  ["Standing", /\bstanding\b|\bhang (power )?(clean|snatch)|hang high pull|wall push up|tire slam/],
  ["Hanging", /hang|pull up|chin up/],
  ["Kneeling", /kneel/],
  ["Seated", /seated|sit (on|down|tall|upright|with|in|at)|\bsit\b(?! up)/],
  ["Lying", /lying|\blie\b|supine|prone|bench press|floor press|crunch|sit up/],
  ["Hands and feet on the floor", /push up|plank|all fours|hands and knees/],
  ["Standing", /stand|deadlift|squat|lunge/],
];

const POSITION_BY_STEPS: [Position, RegExp][] = [
  // The person hangs. Arms, legs and weights also hang, and don't count.
  ["Hanging", /(^|then )hang\b|(active|inverted) hang\b/],
  ["Kneeling", /\bkneel/],
  ["Seated", /\bsit\b|seated/],
  ["Lying", /\blie\b|\blying\b/],
  ["Hands and feet on the floor", /plank position|all fours|hands and knees/],
  ["Standing", /\bstand|staggered stance/],
];

/** By catalog id. An exercise that is not here has no level. */
const IDS_BY_LEVEL: Record<Level, string> = {
  beginner: `
    assisted-pull-up band-close-grip-push-up band-good-morning band-lateral-walk band-monster-walk
    band-terminal-knee-extension barbell-bench-press barbell-close-grip-bench-press barbell-curl
    barbell-decline-bench-press barbell-drag-curl barbell-incline-bench-press
    barbell-jefferson-squat barbell-jump-squat barbell-overhead-squat barbell-preacher-curl
    barbell-rear-delt-raise barbell-rear-delt-row barbell-reverse-curl barbell-reverse-wrist-curl
    barbell-seated-calf-raise barbell-seated-twist barbell-shrug barbell-side-bend
    barbell-standing-calf-raise barbell-upright-row barbell-wide-grip-upright-row
    barbell-wrist-curl barbell-zercher-squat bear-crawl bodyweight-standing-calf-raise cable-curl
    cable-front-raise cable-hip-adduction cable-incline-bench-press cable-kneeling-crunch
    cable-lateral-raise cable-preacher-curl cable-reverse-crunch cable-reverse-curl
    cable-reverse-wrist-curl cable-seated-chest-press cable-seated-crunch
    cable-seated-shoulder-internal-rotation cable-shoulder-press cable-standing-calf-raise
    cable-standing-crunch cable-standing-shoulder-external-rotation cable-wrist-curl cat-cow
    chin-tuck clamshell close-grip-push-up cross-body-shoulder-stretch dead-bug
    decline-push-up decline-sit-up donkey-kick doorway-chest-stretch dumbbell-bench-press
    dumbbell-deadlift dumbbell-decline-bench-press dumbbell-decline-shrug
    dumbbell-decline-triceps-extension dumbbell-forearm-pronation dumbbell-forearm-supination
    dumbbell-front-raise dumbbell-goblet-squat dumbbell-hammer-curl dumbbell-incline-bench-press
    dumbbell-incline-curl dumbbell-incline-hammer-curl dumbbell-incline-row dumbbell-incline-shrug
    dumbbell-incline-triceps-extension dumbbell-incline-y-raise dumbbell-lateral-raise
    dumbbell-lying-triceps-extension dumbbell-preacher-curl dumbbell-reverse-spider-curl
    dumbbell-seated-calf-raise dumbbell-seated-curl dumbbell-seated-front-raise
    dumbbell-seated-hammer-curl dumbbell-seated-lateral-raise dumbbell-shrug dumbbell-side-bend
    dumbbell-side-lying-external-rotation dumbbell-squat dumbbell-upright-row fire-hydrant
    inchworm incline-close-grip-push-up incline-push-up inverted-row kettlebell-goblet-squat
    kettlebell-halo kettlebell-romanian-deadlift kneeling-hip-flexor-stretch kneeling-side-plank
    lateral-box-jump machine-triceps-extension medicine-ball-chest-pass overhead-triceps-stretch
    prone-y-raise push-up reverse-crunch reverse-lunge-with-overhead-reach scapular-pull-up
    scissor-kick seated-leg-raise seated-lower-back-stretch side-plank-hip-adduction sled-push
    standing-pelvic-tilt superman-push-up supine-pelvic-tilt tuck-crunch
    upper-back-stretch walking-lunge wall-push-up wall-sit weighted-decline-sit-up wrist-roller`,
  intermediate: `
    45-side-bend ab-wheel-rollout back-lever backward-jump band-alternating-v-up band-bench-press
    band-bicycle-crunch band-clamshell band-close-grip-pulldown band-concentration-curl
    band-front-raise band-lying-hip-internal-rotation band-pallof-press band-reverse-fly
    band-reverse-wrist-curl band-seated-hip-internal-rotation band-seated-twist
    band-shoulder-press band-shrug band-side-triceps-extension band-standing-crunch band-step-up
    band-v-up band-wrist-curl band-y-raise barbell-deadlift barbell-decline-pullover
    barbell-front-raise barbell-glute-bridge barbell-good-morning barbell-hack-squat
    barbell-hip-thrust barbell-incline-row barbell-lateral-lunge barbell-lying-triceps-extension
    barbell-pendlay-row barbell-pullover barbell-rack-pull barbell-romanian-deadlift
    barbell-seated-good-morning barbell-seated-overhead-press barbell-standing-twist
    barbell-step-up barbell-sumo-deadlift barbell-thruster bodyweight-standing-row burpee
    cable-bench-press cable-concentration-curl cable-deadlift cable-decline-fly cable-drag-curl
    cable-incline-fly cable-lying-fly cable-overhead-curl cable-seated-curl cable-seated-row
    cable-seated-twist cable-seated-wide-grip-row cable-shrug cable-side-bend cable-upright-row
    chest-dip chin-up clock-push-up decline-crunch diamond-push-up donkey-calf-raise dumbbell-arnold-press
    dumbbell-burpee dumbbell-clean dumbbell-concentration-curl
    dumbbell-contralateral-forward-lunge dumbbell-cuban-press dumbbell-decline-fly
    dumbbell-floor-press dumbbell-fly dumbbell-incline-fly dumbbell-lying-rear-delt-row
    dumbbell-pullover dumbbell-reverse-fly dumbbell-reverse-wrist-curl dumbbell-romanian-deadlift
    dumbbell-seated-shoulder-press dumbbell-standing-calf-raise dumbbell-step-up
    dumbbell-suitcase-carry dumbbell-tate-press dumbbell-zottman-curl
    dumbbell-zottman-preacher-curl frog-crunch front-lever glute-bridge-march glute-ham-raise
    handstand-push-up hanging-oblique-knee-raise isometric-chest-squeeze jump-rope jump-squat
    kettlebell-alternating-hang-clean kettlebell-arnold-press kettlebell-double-jerk
    kettlebell-double-push-press kettlebell-double-windmill kettlebell-figure-8
    kettlebell-front-squat kettlebell-hang-clean kettlebell-sumo-high-pull kettlebell-swing
    kettlebell-thruster kettlebell-windmill kneeling-lat-stretch mountain-climber plate-pinch
    pull-up push-up-plus rocking-frog-stretch rope-climb russian-twist shoulder-tap-push-up
    single-leg-glute-bridge sleeper-stretch stalder-press straddle-planche tire-flip trap-bar-deadlift triceps-dip
    weighted-bench-dip weighted-crunch weighted-donkey-calf-raise weighted-pull-up
    weighted-russian-twist weighted-straight-bar-dip`,
  expert: `
    barbell-front-squat barbell-press-sit-up barbell-seated-overhead-triceps-extension
    dragon-flag dumbbell-push-press handstand hanging-leg-raise kettlebell-bent-press kettlebell-double-snatch
    kettlebell-pistol-squat nordic-hamstring-curl sissy-squat weighted-sissy-squat`,
};

const LEVELS = new Map(
  (Object.keys(IDS_BY_LEVEL) as Level[]).flatMap((level) =>
    IDS_BY_LEVEL[level]
      .trim()
      .split(/\s+/)
      .map((id) => [id, level] as const),
  ),
);

/** Lower case with single spaces and without signs, so `Pull-Up` reads `pull up`. */
const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function positionOf(exercise: CatalogExercise): Position | null {
  const name = plain(exercise.name);
  const start = plain(exercise.steps.slice(0, 2).join(" "));
  const byName = POSITION_BY_NAME.find(([, pattern]) => pattern.test(name));
  const found = byName ?? POSITION_BY_STEPS.find(([, pattern]) => pattern.test(start));
  return found?.[0] ?? null;
}

/** Counted in time, but the legs keep moving. */
const KICKS = /(flutter|scissor) kick/;

/** Held still, so it is counted in time. */
const isHold = ({ metrics }: CatalogExercise): boolean => metrics.includes("duration");

function movementOf(exercise: CatalogExercise): Pick<Biomech, "joints" | "plane" | "force"> {
  const nothing = { joints: [], plane: null, force: null };
  if (exercise.category !== "strength") return nothing;
  const name = plain(exercise.name);
  if (KICKS.test(name)) return nothing;
  if (isHold(exercise)) return { ...nothing, force: "static" };
  // The trunk holds still while the limbs move, so no one force describes it
  if (exercise.pattern?.startsWith("anti-")) return nothing;
  const does = RULES.find((rule) => rule.name.test(name))?.does;
  if (!does) return nothing;
  const [joints, plane, force] = does;
  return { joints: [...joints], plane, force };
}

const REVIEWED = new Map(
  Object.entries(reviewed as Record<string, Pick<Biomech, "joints" | "plane">>),
);

export function biomech(id: string): Biomech {
  const exercise = byId(id);
  if (!exercise) {
    return {
      joints: [],
      plane: null,
      force: null,
      position: null,
      level: null,
      status: "derived",
    };
  }
  const byRule: Biomech = {
    ...movementOf(exercise),
    position: positionOf(exercise),
    level: LEVELS.get(id) ?? null,
    status: "derived",
  };
  const checked = REVIEWED.get(id);
  return checked
    ? { ...byRule, joints: [...checked.joints], plane: checked.plane, status: "reviewed" }
    : byRule;
}
