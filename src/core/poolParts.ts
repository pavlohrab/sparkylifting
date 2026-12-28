/**
 * Every part that a swim or a water polo session can have, ported from our prototype. What a part
 * loads is written down only here.
 */
import type { Muscle } from "../catalog/types";
import type { InjuryArea } from "./body";
import type { PoolPart, PoolPartId, Sport } from "./poolTypes";

/**
 * `stroke` is easy or steady freestyle, which only a shoulder or an arm that hurts can't take.
 * `arms` is every other part with arm strokes. `front` is an arm that stays out in front, `hands` work for the
 * grip, `back` a stroke that bends the back, `trunk` a back that twists, carries or holds hard,
 * and `jump` one strong push with the legs.
 */
export type Load =
  | "stroke"
  | "arms"
  | "overhead"
  | "front"
  | "hands"
  | "throw"
  | "eggbeater"
  | "kick"
  | "flykick"
  | "breastkick"
  | "jump"
  | "contact"
  | "back"
  | "trunk";

export type Trains = "stamina" | "power" | "stay" | "technique";

export type PartInfo = {
  id: PoolPartId;
  name: string;
  how: string;
  sport: Exclude<Sport, "lift">;
  group: string;
  trains: Trains;
  main: Muscle[];
  helping: Muscle[];
  loads: Load[];
  /** The dose before it is fitted to what the person can swim. */
  usual: PoolPart;
  /** Seconds per 100 m on top of the steady pace of the person. */
  pace: number;
  ball: boolean;
  partner: boolean;
  /** Stays as it is when a routine grows or shrinks. */
  fixed: boolean;
};

/** For a hurt shoulder, this takes the place of what `egg` says about the hands. */
export const EGG_HANDS_LOW = "Keep your hands low in the water.";

type Written = Omit<PartInfo, "id" | "pace" | "ball" | "partner" | "fixed"> &
  Partial<Pick<PartInfo, "pace" | "ball" | "partner" | "fixed">>;

const WRITTEN: Record<PoolPartId, Written> = {
  easy: {
    name: "Easy freestyle",
    how: "Swim relaxed. You could keep talking.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats"],
    helping: ["chest", "triceps", "side-delts"],
    loads: ["stroke"],
    usual: { part: "easy", repeats: 1, meters: 200, restSeconds: 0 },
    pace: 15,
    fixed: true,
  },
  steady: {
    name: "Steady freestyle",
    how: "Swim every repeat at your steady pace.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "chest"],
    helping: ["triceps", "side-delts", "abs"],
    loads: ["stroke"],
    usual: { part: "steady", repeats: 6, meters: 100, restSeconds: 20 },
  },
  four: {
    name: "4 minutes hard",
    how: "Swim hard for 4 minutes at a pace you can just hold to the end.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "chest"],
    helping: ["triceps", "side-delts", "quads", "glutes"],
    loads: ["arms"],
    usual: { part: "four", repeats: 4, seconds: 240, restSeconds: 180 },
    pace: -3,
  },
  fast: {
    name: "Fast freestyle",
    how: "Swim fast and stay clean. Rest until you are ready for the next one.",
    group: "Swimming",
    sport: "swim",
    trains: "power",
    main: ["lats", "chest", "triceps"],
    helping: ["quads", "glutes"],
    loads: ["arms"],
    usual: { part: "fast", repeats: 8, meters: 25, restSeconds: 45 },
    pace: -15,
  },
  back: {
    name: "Backstroke",
    how: "Keep your hips high and roll from side to side.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "upper-back"],
    helping: ["rear-delts", "triceps"],
    loads: ["arms", "back"],
    usual: { part: "back", repeats: 4, meters: 50, restSeconds: 20 },
    pace: 15,
  },
  breast: {
    name: "Breaststroke",
    how: "Glide after every kick.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["chest", "quads"],
    helping: ["lats", "biceps", "adductors"],
    loads: ["arms", "breastkick"],
    usual: { part: "breast", repeats: 4, meters: 50, restSeconds: 20 },
    pace: 25,
  },
  fly: {
    name: "Butterfly",
    how: "Kick twice for every arm stroke.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "chest", "side-delts"],
    helping: ["abs", "lower-back"],
    loads: ["arms", "overhead", "flykick", "back"],
    usual: { part: "fly", repeats: 4, meters: 25, restSeconds: 30 },
    pace: 10,
  },
  kick: {
    name: "Kick with a board",
    how: "Kick from the hip with loose ankles.",
    group: "Legs or arms only",
    sport: "swim",
    trains: "stamina",
    main: ["quads", "glutes"],
    helping: ["hamstrings", "calves"],
    loads: ["kick", "front"],
    usual: { part: "kick", repeats: 6, meters: 50, restSeconds: 20 },
    pace: 45,
  },
  backkick: {
    name: "Kick on your back",
    how: "Arms along your body. Kick from the hip with loose ankles. Look back often. Roll onto your front before the wall.",
    group: "Legs or arms only",
    sport: "swim",
    trains: "stamina",
    main: ["quads", "glutes"],
    helping: ["hamstrings", "calves"],
    loads: ["kick"],
    usual: { part: "backkick", repeats: 8, meters: 25, restSeconds: 30 },
    pace: 45,
  },
  pull: {
    name: "Arms only with a pull buoy",
    how: "Hold the buoy between your legs and pull long.",
    group: "Legs or arms only",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "chest"],
    helping: ["triceps", "side-delts"],
    loads: ["arms"],
    usual: { part: "pull", repeats: 6, meters: 50, restSeconds: 20 },
    pace: 8,
  },
  catchup: {
    name: "Catch-up",
    how: "One hand waits in front until the other one touches it.",
    group: "Technique",
    sport: "swim",
    trains: "technique",
    main: ["lats"],
    helping: ["triceps", "side-delts"],
    loads: ["arms", "front"],
    usual: { part: "catchup", repeats: 4, meters: 50, restSeconds: 20 },
    pace: 25,
    fixed: true,
  },
  single: {
    name: "One arm",
    how: "Swim with one arm and keep the other in front. Change every length.",
    group: "Technique",
    sport: "swim",
    trains: "technique",
    main: ["lats"],
    helping: ["chest", "abs"],
    loads: ["arms", "front"],
    usual: { part: "single", repeats: 4, meters: 25, restSeconds: 20 },
    pace: 35,
    fixed: true,
  },
  scull: {
    name: "Sculling",
    how: "Move your hands in small sideways strokes and feel the water press on them.",
    group: "Technique",
    sport: "swim",
    trains: "technique",
    main: ["forearms"],
    helping: ["side-delts", "chest"],
    loads: ["arms", "hands"],
    usual: { part: "scull", repeats: 4, meters: 25, restSeconds: 20 },
    pace: 70,
    fixed: true,
  },
  side: {
    name: "Kick on your side",
    how: "One arm in front, one along your body. Look at the bottom.",
    group: "Technique",
    sport: "swim",
    trains: "technique",
    main: ["abs", "quads"],
    helping: ["glutes"],
    loads: ["kick", "front"],
    usual: { part: "side", repeats: 4, meters: 25, restSeconds: 20 },
    pace: 50,
    fixed: true,
  },
  egg: {
    name: "Eggbeater hold",
    how: "Stay upright with your shoulders out of the water. Hands up makes it harder.",
    group: "Water polo legs",
    sport: "polo",
    trains: "stay",
    main: ["quads", "hamstrings"],
    helping: ["adductors", "glutes", "abs"],
    loads: ["eggbeater"],
    usual: { part: "egg", repeats: 6, seconds: 30, restSeconds: 30 },
  },
  eggmove: {
    name: "Eggbeater sideways",
    how: "Travel sideways, upright, and change direction every length.",
    group: "Water polo legs",
    sport: "polo",
    trains: "stay",
    main: ["quads", "adductors"],
    helping: ["hamstrings", "glutes"],
    loads: ["eggbeater"],
    usual: { part: "eggmove", repeats: 6, meters: 25, restSeconds: 30 },
    pace: 90,
  },
  jump: {
    name: "Jumps out of the water",
    how: "From the eggbeater, push up as high as you can and reach up.",
    group: "Water polo legs",
    sport: "polo",
    trains: "power",
    main: ["quads", "glutes"],
    helping: ["calves", "side-delts", "abs"],
    loads: ["eggbeater", "jump", "overhead", "trunk"],
    usual: { part: "jump", repeats: 5, seconds: 20, reps: 5, restSeconds: 60 },
  },
  headup: {
    name: "Head-up freestyle",
    how: "Swim fast and look ahead.",
    group: "Water polo swimming",
    sport: "polo",
    trains: "stamina",
    main: ["lats", "chest", "traps"],
    helping: ["lower-back", "triceps"],
    loads: ["arms", "trunk"],
    usual: { part: "headup", repeats: 8, meters: 25, restSeconds: 30 },
  },
  sprint: {
    name: "Sprints",
    how: "Start from floating, not from the wall.",
    group: "Water polo swimming",
    sport: "polo",
    trains: "power",
    main: ["lats", "chest", "quads"],
    helping: ["glutes", "triceps"],
    loads: ["arms"],
    usual: { part: "sprint", repeats: 10, meters: 15, restSeconds: 40 },
    pace: -25,
  },
  turn: {
    name: "Swim, stop, turn",
    how: "Sprint 5 m, stop upright, turn and sprint back.",
    group: "Water polo swimming",
    sport: "polo",
    trains: "power",
    main: ["quads", "lats"],
    helping: ["adductors", "abs", "chest"],
    loads: ["arms", "eggbeater"],
    usual: { part: "turn", repeats: 6, seconds: 30, restSeconds: 30 },
  },
  dribble: {
    name: "Swim with the ball",
    how: "Keep the ball between your arms on the wave of your chest.",
    group: "With the ball",
    sport: "polo",
    trains: "technique",
    main: ["lats", "chest"],
    helping: ["traps", "triceps"],
    loads: ["arms", "trunk"],
    usual: { part: "dribble", repeats: 8, meters: 25, restSeconds: 30 },
    pace: 10,
    ball: true,
  },
  pass: {
    name: "Passing in the eggbeater",
    how: "With a partner or against a wall. Turn your hips before you throw.",
    group: "With the ball",
    sport: "polo",
    trains: "technique",
    main: ["quads", "side-delts"],
    helping: ["rotator-cuff", "abs", "triceps"],
    loads: ["throw", "eggbeater", "trunk"],
    usual: { part: "pass", repeats: 5, seconds: 60, restSeconds: 30 },
    ball: true,
  },
  counter: {
    name: "Counterattack with the ball",
    how: "Swim to the goal, shoot, swim back, and go again.",
    group: "With the ball",
    sport: "polo",
    trains: "stamina",
    main: ["lats", "quads"],
    helping: ["chest", "side-delts", "glutes"],
    loads: ["throw", "arms", "eggbeater", "trunk"],
    usual: { part: "counter", repeats: 3, seconds: 240, restSeconds: 180 },
    ball: true,
  },
  medley: {
    name: "Medley",
    how: "Butterfly, backstroke, breaststroke, freestyle, 25 m each. Stop at the wall for a few breaths if you need to.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "chest", "quads"],
    helping: ["upper-back", "triceps", "side-delts", "adductors"],
    loads: ["arms", "overhead", "flykick", "breastkick", "back"],
    usual: { part: "medley", repeats: 2, meters: 100, restSeconds: 45 },
    pace: 15,
  },
  strokes: {
    name: "One length of each stroke",
    how: "Butterfly, backstroke, breaststroke, freestyle. Rest after every length. If butterfly is too hard, do only the kick.",
    group: "Swimming",
    sport: "swim",
    trains: "technique",
    main: ["lats", "chest"],
    helping: ["quads", "upper-back", "triceps"],
    loads: ["arms", "overhead", "flykick", "breastkick", "back"],
    usual: { part: "strokes", repeats: 4, meters: 25, restSeconds: 30 },
    pace: 20,
  },
  wallkick: {
    name: "Kick at the wall",
    how: "Hold the wall with straight arms and kick.",
    group: "Legs or arms only",
    sport: "swim",
    trains: "stamina",
    main: ["quads", "glutes"],
    helping: ["hamstrings", "calves"],
    loads: ["kick", "front"],
    usual: { part: "wallkick", repeats: 6, seconds: 20, restSeconds: 30 },
  },
  egghands: {
    name: "Eggbeater with hands up",
    how: "Keep both hands out of the water and stay high.",
    group: "Water polo legs",
    sport: "polo",
    trains: "stay",
    main: ["quads", "hamstrings"],
    helping: ["adductors", "side-delts", "abs"],
    loads: ["eggbeater", "overhead"],
    usual: { part: "egghands", repeats: 5, seconds: 20, restSeconds: 40 },
  },
  eggball: {
    name: "Eggbeater holding a ball up",
    how: "Hold the ball above your head with both hands.",
    group: "Water polo legs",
    sport: "polo",
    trains: "stay",
    main: ["quads", "hamstrings"],
    helping: ["side-delts", "adductors", "abs"],
    loads: ["eggbeater", "overhead"],
    usual: { part: "eggball", repeats: 5, seconds: 20, restSeconds: 40 },
    ball: true,
  },
  eggfwd: {
    name: "Eggbeater forward and back",
    how: "Lean a little and move forward, then back.",
    group: "Water polo legs",
    sport: "polo",
    trains: "stay",
    main: ["quads", "hamstrings"],
    helping: ["glutes", "adductors"],
    loads: ["eggbeater"],
    usual: { part: "eggfwd", repeats: 6, meters: 15, restSeconds: 30 },
    pace: 100,
  },
  eggwall: {
    name: "Push the wall",
    how: "Hands on the wall, body upright. Push with the eggbeater as hard as you can.",
    group: "Water polo legs",
    sport: "polo",
    trains: "power",
    main: ["quads", "glutes"],
    helping: ["chest", "triceps", "hamstrings"],
    loads: ["eggbeater", "arms"],
    usual: { part: "eggwall", repeats: 5, seconds: 15, restSeconds: 45 },
  },
  lunge: {
    name: "Lunge to the side",
    how: "From the eggbeater, throw yourself to one side with one strong kick. Change sides.",
    group: "Water polo legs",
    sport: "polo",
    trains: "power",
    main: ["adductors", "glutes"],
    helping: ["quads", "obliques"],
    loads: ["eggbeater", "jump", "trunk"],
    usual: { part: "lunge", repeats: 6, seconds: 20, reps: 4, restSeconds: 40 },
  },
  scissor: {
    name: "Scissor kick jumps",
    how: "One strong scissor kick and reach up with one hand.",
    group: "Water polo legs",
    sport: "polo",
    trains: "power",
    main: ["quads", "glutes"],
    helping: ["hamstrings", "side-delts"],
    loads: ["kick", "jump", "overhead", "trunk"],
    usual: { part: "scissor", repeats: 4, seconds: 20, reps: 6, restSeconds: 45 },
  },
  backpolo: {
    name: "Water polo backstroke",
    how: "Swim on your back with eggbeater legs and look around.",
    group: "Water polo swimming",
    sport: "polo",
    trains: "stamina",
    main: ["lats", "quads"],
    helping: ["rear-delts", "hamstrings"],
    loads: ["arms", "eggbeater"],
    usual: { part: "backpolo", repeats: 6, meters: 25, restSeconds: 30 },
    pace: 20,
  },
  break: {
    name: "Counterattack",
    how: "Head up and fast to the middle. Five strokes on your back, then sprint to the wall. Easy for the last 5 m. Wait for a gap.",
    group: "Water polo swimming",
    sport: "polo",
    trains: "power",
    main: ["lats", "chest", "quads"],
    helping: ["obliques", "triceps", "glutes"],
    loads: ["arms", "trunk"],
    usual: { part: "break", repeats: 8, meters: 25, restSeconds: 40 },
  },
  roll: {
    name: "Front to back",
    how: "Six strokes on your front, turn, six strokes on your back.",
    group: "Water polo swimming",
    sport: "polo",
    trains: "technique",
    main: ["lats", "obliques"],
    helping: ["chest", "upper-back"],
    loads: ["arms"],
    usual: { part: "roll", repeats: 6, meters: 25, restSeconds: 30 },
    pace: 10,
  },
  zigzag: {
    name: "Zigzag",
    how: "Change direction every four strokes, as if you lose a defender.",
    group: "Water polo swimming",
    sport: "polo",
    trains: "stamina",
    main: ["lats", "obliques"],
    helping: ["quads", "chest"],
    loads: ["arms"],
    usual: { part: "zigzag", repeats: 6, meters: 25, restSeconds: 30 },
    pace: 5,
  },
  stopgo: {
    name: "Stop and go",
    how: "Swim 5 m fast, sit up in the eggbeater for 3 seconds, go again.",
    group: "Water polo swimming",
    sport: "polo",
    trains: "power",
    main: ["lats", "quads"],
    helping: ["chest", "hamstrings", "abs"],
    loads: ["arms", "eggbeater"],
    usual: { part: "stopgo", repeats: 6, meters: 25, restSeconds: 40 },
  },
  repeat: {
    name: "Repeated sprints",
    how: "Short rests on purpose. Every sprint should look the same.",
    group: "Water polo swimming",
    sport: "polo",
    trains: "power",
    main: ["lats", "chest", "quads"],
    helping: ["triceps", "glutes"],
    loads: ["arms"],
    usual: { part: "repeat", repeats: 8, meters: 20, restSeconds: 20 },
    pace: -15,
  },
  pickup: {
    name: "Pick up the ball",
    how: "From below and from above, right and left hand.",
    group: "With the ball",
    sport: "polo",
    trains: "technique",
    main: ["forearms", "side-delts"],
    helping: ["quads", "abs"],
    loads: ["eggbeater", "overhead", "hands"],
    usual: { part: "pickup", repeats: 5, seconds: 25, reps: 8, restSeconds: 30 },
    ball: true,
  },
  fake: {
    name: "Pretend to shoot",
    how: "Rise, move the ball as if you shoot, and stay up.",
    group: "With the ball",
    sport: "polo",
    trains: "stay",
    main: ["quads", "side-delts"],
    helping: ["rotator-cuff", "abs"],
    loads: ["throw", "overhead", "eggbeater", "trunk"],
    usual: { part: "fake", repeats: 5, seconds: 25, reps: 6, restSeconds: 40 },
    ball: true,
  },
  easythrow: {
    name: "Easy throws",
    how: "Half your strength, from 3 to 4 m. Your legs lift you first, then you throw.",
    group: "With the ball",
    sport: "polo",
    trains: "technique",
    main: ["side-delts", "quads"],
    helping: ["rotator-cuff", "triceps", "chest"],
    loads: ["throw", "eggbeater", "trunk"],
    usual: { part: "easythrow", repeats: 3, seconds: 45, reps: 10, restSeconds: 60 },
    ball: true,
  },
  shoot: {
    name: "Shots",
    how: "From 5 m. Rise, turn your hip and shoulder, then shoot.",
    group: "With the ball",
    sport: "polo",
    trains: "power",
    main: ["chest", "side-delts", "quads"],
    helping: ["rotator-cuff", "triceps", "abs"],
    loads: ["throw", "eggbeater", "trunk"],
    usual: { part: "shoot", repeats: 4, seconds: 45, reps: 5, restSeconds: 60 },
    ball: true,
  },
  driveshot: {
    name: "Swim and shoot",
    how: "Drive 10 m with the ball, sit up and shoot.",
    group: "With the ball",
    sport: "polo",
    trains: "power",
    main: ["lats", "quads", "chest"],
    helping: ["side-delts", "rotator-cuff"],
    loads: ["throw", "arms", "eggbeater", "trunk"],
    usual: { part: "driveshot", repeats: 6, seconds: 25, restSeconds: 45 },
    ball: true,
  },
  press: {
    name: "Push against each other",
    how: "Hands on each other’s shoulders. Push with your legs, not with your arms.",
    group: "With a partner",
    sport: "polo",
    trains: "stay",
    main: ["quads", "adductors"],
    helping: ["chest", "abs", "glutes"],
    loads: ["contact", "eggbeater", "trunk"],
    usual: { part: "press", repeats: 5, seconds: 20, restSeconds: 40 },
    partner: true,
  },
  post: {
    name: "Hold your position",
    how: "One holds the spot in front of the goal, the other tries to move them.",
    group: "With a partner",
    sport: "polo",
    trains: "stay",
    main: ["quads", "glutes"],
    helping: ["lower-back", "lats", "adductors"],
    loads: ["contact", "eggbeater", "trunk"],
    usual: { part: "post", repeats: 5, seconds: 20, restSeconds: 40 },
    partner: true,
  },
  longpass: {
    name: "Passes while you move",
    how: "Swim beside each other and pass without stopping.",
    group: "With a partner",
    sport: "polo",
    trains: "stamina",
    main: ["lats", "side-delts"],
    helping: ["quads", "triceps"],
    loads: ["throw", "arms", "trunk"],
    usual: { part: "longpass", repeats: 5, seconds: 60, restSeconds: 30 },
    ball: true,
    partner: true,
  },
  oneone: {
    name: "One against one",
    how: "One attacks for 30 seconds, the other defends. Then change.",
    group: "With a partner",
    sport: "polo",
    trains: "power",
    main: ["quads", "lats"],
    helping: ["chest", "adductors", "side-delts"],
    loads: ["contact", "throw", "arms", "eggbeater", "trunk"],
    usual: { part: "oneone", repeats: 5, seconds: 30, restSeconds: 60 },
    ball: true,
    partner: true,
  },
  kside: {
    name: "Side steps in the goal",
    how: "Move from post to post in the eggbeater with your hands just over the water.",
    group: "Goalkeeper",
    sport: "polo",
    trains: "stay",
    main: ["adductors", "quads"],
    helping: ["hamstrings", "side-delts"],
    loads: ["eggbeater"],
    usual: { part: "kside", repeats: 6, seconds: 20, restSeconds: 40 },
  },
  kcorner: {
    name: "Jumps to the corners",
    how: "From the middle, jump to the high corner on each side.",
    group: "Goalkeeper",
    sport: "polo",
    trains: "power",
    main: ["quads", "glutes"],
    helping: ["side-delts", "lats", "obliques"],
    loads: ["eggbeater", "jump", "overhead", "trunk"],
    usual: { part: "kcorner", repeats: 5, seconds: 25, reps: 6, restSeconds: 60 },
  },
  khands: {
    name: "High and ready",
    how: "Hands up and as high as you can, then relax.",
    group: "Goalkeeper",
    sport: "polo",
    trains: "stay",
    main: ["quads", "hamstrings"],
    helping: ["side-delts", "adductors"],
    loads: ["eggbeater", "overhead"],
    usual: { part: "khands", repeats: 5, seconds: 20, restSeconds: 40 },
  },
  medley2: {
    name: "Long medley",
    how: "50 m of each stroke, in the same order.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "chest", "quads"],
    helping: ["upper-back", "triceps", "side-delts", "adductors"],
    loads: ["arms", "overhead", "flykick", "breastkick", "back"],
    usual: { part: "medley2", repeats: 1, meters: 200, restSeconds: 60 },
    pace: 20,
  },
  flykick: {
    name: "Butterfly kick, arms still",
    how: "Arms along your body, on your back or on your front. Kick from the hips like butterfly.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["abs", "glutes"],
    helping: ["quads", "lower-back"],
    loads: ["flykick", "back"],
    usual: { part: "flykick", repeats: 4, meters: 25, restSeconds: 30 },
    pace: 45,
  },
  mednofly: {
    name: "Medley without butterfly arms",
    how: "Butterfly kick with your arms still, backstroke, breaststroke, freestyle. Leave out a stroke if you feel your shoulder. It doesn’t count as a medley.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "quads"],
    helping: ["chest", "abs", "upper-back"],
    loads: ["arms", "flykick", "breastkick", "back"],
    usual: { part: "mednofly", repeats: 1, meters: 100, restSeconds: 60 },
    pace: 25,
  },
  medfree: {
    name: "Medley without butterfly and backstroke",
    how: "Freestyle, breaststroke, freestyle, freestyle. It doesn’t count as a medley.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "chest"],
    helping: ["quads", "triceps"],
    loads: ["arms", "breastkick"],
    usual: { part: "medfree", repeats: 1, meters: 100, restSeconds: 60 },
    pace: 15,
  },
  mednobr: {
    name: "Three strokes without breaststroke",
    how: "Butterfly, backstroke, freestyle, freestyle. It doesn’t count as a medley.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "chest"],
    helping: ["upper-back", "abs", "triceps"],
    loads: ["arms", "overhead", "flykick", "back"],
    usual: { part: "mednobr", repeats: 1, meters: 100, restSeconds: 60 },
    pace: 15,
  },
  mednoleg: {
    name: "Medley without butterfly and breaststroke",
    how: "Freestyle, backstroke, freestyle, freestyle. It doesn’t count as a medley.",
    group: "Swimming",
    sport: "swim",
    trains: "stamina",
    main: ["lats", "chest"],
    helping: ["upper-back", "triceps"],
    loads: ["arms", "back"],
    usual: { part: "mednoleg", repeats: 1, meters: 100, restSeconds: 60 },
    pace: 10,
  },
};

export const PARTS = Object.fromEntries(
  Object.entries(WRITTEN).map(([id, part]) => [
    id,
    { id, pace: 0, ball: false, partner: false, fixed: false, ...part },
  ]),
) as Record<PoolPartId, PartInfo>;

/** The name and the text of a part. The one with minutes in its name loses them when they change. */
export function partText({ part, seconds }: PoolPart): { name: string; how: string } {
  if (part === "four" && seconds !== PARTS.four.usual.seconds) {
    return { name: "Hard swimming", how: "Swim hard at a pace you can just hold to the end." };
  }
  const { name, how } = PARTS[part];
  return { name, how };
}

const LEGS: Load[] = ["eggbeater", "kick", "flykick", "breastkick", "jump", "contact"];
const AREA_LOADS: Record<InjuryArea, Load[]> = {
  shoulder: ["arms", "overhead", "front", "throw", "contact"],
  arm: ["arms", "overhead", "front", "hands", "throw", "contact"],
  back: ["back", "trunk", "contact"],
  hip: LEGS,
  knee: LEGS,
  ankle: LEGS,
  head: ["throw", "contact"],
  other: ["throw", "contact"],
  chest: ["throw"],
  abs: ["back", "trunk"],
  lats: [],
};

/** The muscles of the areas without a joint, with their neighbors that an exercise list keeps apart. */
const NO_JOINT: Partial<Record<InjuryArea, Muscle[]>> = {
  chest: ["chest", "serratus"],
  abs: ["abs", "obliques"],
  lats: ["lats"],
};

/**
 * Whether a part is not for an injured or hurting area. Chest, abs and lats have no joint, so for
 * them the main muscles of the part count too: those that hurt, or all of the area.
 * `hurt`: the area hurts now, and then a shoulder or an arm takes no arm stroke at all.
 * `opened`: what the stage of the comeback allows again.
 */
export function loadsArea(
  part: PoolPartId,
  area: InjuryArea,
  muscles?: Muscle[],
  hurt = false,
  opened: Load[] = [],
): boolean {
  const { loads, main } = PARTS[part];
  const closed = AREA_LOADS[area].filter((load) => !opened.includes(load));
  if (closed.some((load) => loads.includes(load))) return true;
  if (hurt && (area === "shoulder" || area === "arm") && loads.includes("stroke")) return true;
  const own = NO_JOINT[area];
  return !!own && (muscles ?? own).some((muscle) => main.includes(muscle));
}

/** The longest swim without stopping, in meters. 400 also stands for more. */
export type SwimLevel = 25 | 50 | 100 | 200 | 400;

/** How much of the distance and of the time of a part stays, and how much longer the rest is. */
const FACTORS: Record<SwimLevel, { meters: number; seconds: number; rest: number }> = {
  25: { meters: 0.25, seconds: 0.4, rest: 2 },
  50: { meters: 0.35, seconds: 0.5, rest: 1.75 },
  100: { meters: 0.5, seconds: 0.65, rest: 1.5 },
  200: { meters: 0.75, seconds: 0.85, rest: 1.25 },
  400: { meters: 1, seconds: 1, rest: 1 },
};

const to5 = (value: number) => Math.round(value / 5) * 5;
const to25 = (value: number) => Math.max(25, Math.round(value / 25) * 25);

/** Shorter, with more rest, for a person who can't swim 400 m without stopping. */
export function fitToLevel(part: PoolPart, level: SwimLevel): PoolPart {
  // A medley stays 100 m at every level, because you may stop at the wall.
  if (part.part === "strokes") {
    return { ...part, repeats: 4, meters: 25, restSeconds: level <= 100 ? 45 : 30 };
  }
  if (part.part === "medley") {
    const long = level >= 200;
    return { ...part, repeats: long ? 2 : 1, meters: 100, restSeconds: long ? 45 : 60 };
  }
  // Below 400 m the long medley becomes the short one, because 50 m of each stroke is too far.
  if (part.part === "medley2" && level < 400) return fitToLevel({ ...part, part: "medley" }, level);
  if (["mednofly", "medfree", "mednobr", "mednoleg"].includes(part.part)) {
    return level < 100
      ? { ...part, repeats: 4, meters: 25, restSeconds: 45 }
      : { ...part, repeats: 1, meters: 100, restSeconds: 60 };
  }
  if (level === 400) return part;
  const factor = FACTORS[level];
  const { repeats, meters, seconds = 0, reps, restSeconds } = part;
  if (meters && !seconds) {
    const each = Math.min(meters, level <= 50 ? 25 : to25(level / 2));
    return {
      ...part,
      meters: each,
      repeats: Math.max(2, Math.round((repeats * meters * factor.meters) / each)),
      restSeconds: Math.max(each <= 25 ? 30 : 20, to5((restSeconds || 20) * factor.rest)),
    };
  }
  return {
    ...part,
    seconds: Math.max(10, to5(seconds * factor.seconds)),
    repeats: Math.max(2, Math.round(repeats * (0.5 + factor.seconds / 2))),
    ...(reps ? { reps: Math.max(3, Math.round(reps * (0.4 + factor.seconds * 0.6))) } : {}),
    restSeconds: to5(Math.max(restSeconds, 20) * (level <= 50 ? 1.25 : 1)),
  };
}

/**
 * The minutes of work for each muscle, without the rests. A helping muscle gets 0.4 of them.
 * `pace` is the steady pace of the person, in seconds per 100 m.
 */
export function poolMinutes(parts: PoolPart[], pace: number): Partial<Record<Muscle, number>> {
  const minutes: Partial<Record<Muscle, number>> = {};
  for (const { part, repeats, meters = 0, seconds } of parts) {
    const info = PARTS[part];
    const each = seconds || (meters / 100) * (pace + info.pace);
    // A short hard effort tires more than its seconds say.
    const weight = info.trains === "power" || info.trains === "stay" ? 3 : 1;
    const work = (repeats * each * weight) / 60;
    for (const muscle of info.main) minutes[muscle] = (minutes[muscle] ?? 0) + work;
    for (const muscle of info.helping) minutes[muscle] = (minutes[muscle] ?? 0) + work * 0.4;
  }
  return minutes;
}
