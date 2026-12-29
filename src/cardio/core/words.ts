/**
 * Every word that a person sees or hears. The keys that the rules compare, such as "Stage" names,
 * are only words here; nothing reads them back.
 */
import type { LineKind, ScriptRow } from "./types";

/** A name and the line under it. */
export type Title = readonly [name: string, line: string];

export const STEP = {
  warmUp: "Warm up",
  coolDown: "Cool down",
  rest: "Rest off the seat",
  restShort: "Rest",
  walk: "Walk",
  jog: "Jog",
  easyJog: "Easy jog",
  slowJog: "Slow jog",
  run: "Run",
  go: "Go",
  easy: "Easy",
  veryEasy: "Very easy",
  steady: "Steady",
  hard: "Hard",
  fast: "Fast",
  up: "Up",
  top: "Top",
  down: "Down",
  flat: "Flat",
  forward: "Forward",
  climb: "Climb",
  stage: (n: number) => "Stage " + n,
  easyWalk: "Easy walk",
  steadyWalk: "Steady walk",
  briskWalk: "Brisk walk",
  hillFirst: "Hill, first part",
  hillTop: "Hill, top. Same speed",
  downALittle: "Down a little",
  briskEnd: "Warm up, brisk at the end",
  warmUpWalk: "Warm-up walk",
  coolDownWalk: "Cool-down walk",
  easyRun: "Easy run",
  easyStart: "Easy start",
  runUphill: "Run uphill",
  comfortablyHard: "Comfortably hard",
  tempo: "Tempo",
  walkOrJog: "Walk or jog",
  quickRelaxed: "Quick but relaxed",
  fiveKm: "5 km",
  firstPartOfHill: "First part of the hill",
  theClimb: "The climb",
  easyClimb: "Easy climb",
  fastSteps: "Fast, one step at a time",
  getUsed: "Get used to the pedals",
  fastFeet: "Fast feet",
  backward: "Backward, hands on the fixed bars",
  handles: "Push and pull the handles",
  fixedBars: "Hands on the fixed bars",
  handsFree: "Hands free if you feel safe",
  footOfClimb: "Foot of the climb",
  middle: "Middle",
  steeper: "Steeper",
  summit: "Summit",
  firstMountain: "First mountain",
  secondLower: "Second mountain, lower part",
  secondTop: "Second mountain, top",
  thirdMountain: "Third mountain",
  downAndEasy: "Down and easy",
  quickFeet: "Quick feet",
  standUp: "Stand up",
  drillWarmUp: "Drill warm-up",
  strokesFinish: "Easy strokes to finish",
  easyRow: "Easy row",
  steadyEasyRow: "Steady easy row",
  easyStrokes: "Easy strokes",
  steadyRow: "Steady row",
  row: "Row",
  armsStraight: "Arms only, legs straight",
  armsBody: "Arms and body, legs straight",
  halfSlide: "Half slide",
  slowStrokes: "Full strokes, slow",
  fullStrokes: "Full strokes",
  pause: "Pause with straight arms",
  normalStrokes: "Normal strokes",
  talkPace: "Find a pace at which you can talk",
  tenMinutes: "Start a new 10-minute row and hold the pace",
  pushLegs: "Push harder with the legs",
  ladder: (n: number) => "Step " + n,
  hard500: "Hard, 500 m",
  holdThree: "Hold effort 3",
  fasterStrokes: "Faster strokes",
  row2000: "2,000 m",
  row5000: "5,000 m",
  easyMoving: "Easy moving",
  warmUpSteady: "Warm up, steady",
} as const;

export const TIMER_NAME = "Timer";

export const NEEDS = {
  walked: "After four climbs at 8% that felt steady",
  jog3: "If you can jog for 3 minutes",
  jog2: "If you can jog for 2 minutes",
  fourWeeksWalking: "After about four weeks of walking",
  fourWeeks: "After about four weeks",
  turnsBackward: "After six workouts, on a machine that turns backward",
  easy20: "When 20 easy minutes are no trouble",
  easy30: "When 30 easy minutes are no trouble",
  min30: "When 30 minutes are no trouble",
  steady30: "When 30 steady minutes are no trouble",
  mountains: "When Long climb and 45 easy minutes are no trouble",
  twoHills: "When Two hills is no trouble",
  rowForFitness: "After Row for fitness",
  week3: "From week 3",
  week4: "From week 4",
  week5: "From week 5",
  learnToRow: "After Learn to row",
  fitnessWeek7: "From week 7 of Row for fitness",
  week7of5k: "In week 7 of Toward 5 km",
  fiveWeeks: "After five weeks",
  eightWeeks: "After eight weeks of rowing, without pain and rested",
  fiveKm25: "When 5,000 meters take you 25 minutes or less",
  afterThrees: "After Steady threes",
  twoHillsAnd30: "After Two hills and 30 easy minutes",
  afterTwoHills: "After Two hills",
  sixRides: "After 6 rides, without pain",
  onesTwice: "After One minute hard, twice",
  threeByFour: "After Three by four",
  fiveMinutes: "When 5 minutes in one go are fine",
  tenMinutes: "When 10 minutes in one go are fine",
  easyStairs16: "After Easy stairs for 16 minutes",
  fourFloors: "After Four floors",
  steadyStairs: "After Steady stairs",
} as const;

export const TREAD: Record<string, Title> = {
  find: [
    "Find your walking speeds",
    "A little faster every two minutes until you tap Talking is hard now",
  ],
  findjog: ["Find your running speed", "Three short jogs, each a little faster"],
  easy10: ["Easy", "For a busy or tired day"],
  hill10: ["One small hill", "A short day with some work in it"],
  steady: ["Steady walk", "One steady pace on the flat"],
  fastslow: ["Fast and slow", "Three minutes fast, three minutes easy, four times"],
  stairs: ["Up and down the stairs", "Two minutes on each step, up to 8%"],
  rolling: ["Rolling hills", "Four hills with a little way down between them"],
  waves: ["Gentle waves", "Small hills up to 4%"],
  longclimb: ["One long climb", "Up to 7% and hardly a pause"],
  provence: ["Provence giant", "Mont Ventoux from Bédoin, two km in each minute"],
  bends: ["Road with 21 bends", "Alpe d'Huez, one bend each minute"],
  newton: ["Four late hills", "The Newton hills of Boston, the last one the steepest"],
  walkjog: ["Walk and jog", "One minute of jogging, two of walking"],
  easyrun: ["Easy run", "An easy run with a walk before and after"],
  progression: ["Faster at the end", "A run that gets faster in three steps"],
  fartlek: ["Speed play", "Fast, steady and easy in mixed lengths"],
  tempo: ["Tempo in two parts", "Two blocks of ten minutes at tempo"],
  fourByFour: ["4 x 4", "Four fast parts of four minutes"],
  minutes: ["One minute fast", "Eight times one minute fast and one slow"],
  hillrepeats: ["Hill repeats", "Four short runs uphill"],
};
export const climbName = (top: number): Title => [
  "Steady climb " + top + "%",
  "One long climb at " + top + "%",
];

export const WALK_PART = {
  easy: "Easy walk",
  steady: "Steady walk",
  mix: "Easy and steady",
  parts: "Steady parts",
  fast: "Fast and easy",
  hills: "Walking hills",
} as const;
export const WALK_PLAN: Title = [
  "Eight weeks of walking",
  "For starting to walk, with steady parts and hills",
];
export const walkLine = (week: number) => `Week ${week} of the walking plan`;

export const ELLIP: Record<string, Title> = {
  first10: ["First time", "The very first time, or a tired day"],
  find: ["Find your level", "A level heavier every two minutes until you tap Talking is hard now"],
  easy: ["Easy", "One easy level all the way"],
  surges: ["Short surges", "Four times half a minute of fast feet"],
  twohills: ["Two hills", "Two climbs with an easy way down"],
  forwardback: ["Forward and back", "Two minutes forward, one minute backward"],
  sixhard: ["Six hard minutes", "Six times one minute hard and one easy"],
  arms: ["Arms and legs", "With the moving handles and without"],
  steady30: ["Steady", "One steady level all the way"],
  rolling: ["Rolling hills", "Five climbs, each with an easy way down"],
  climb: ["Long climb", "One climb that gets heavier to the summit"],
  fourbythree: ["Four by three", "Four times three minutes hard"],
  mountains: ["Three mountains", "Three climbs with valleys between them"],
  stairs: ["Stairs up and down", "Two minutes on each step"],
  threes: ["Steady threes", "Three times three minutes steady"],
  sevens: ["Steady sevens", "Two times seven minutes steady"],
};
export const ELLIP_PLAN: Record<string, Title> = {
  "ellip-1": ["From zero to 30 minutes", "For beginners"],
  "ellip-2": ["From 30 to 45 minutes", "For more stamina, with some harder workouts"],
};

export const ROW: Record<string, Title> = {
  r1: ["First strokes", "Legs, body, arms, one part at a time"],
  r2: ["Short break", "Stop for a second before the knees bend"],
  r3: ["Easy row", "Six minutes of easy rowing"],
  r5: ["First row", "Finds your easy split"],
  r6: ["Five short rows", "Two minutes rowing, one off the seat"],
  r7: ["Same rate, stronger legs", "The same rhythm, with a harder push in every second part"],
  r8: ["Rate ladder", "The rate goes up to 24 and down again"],
  r9: ["One-minute rows", "Six times one minute hard"],
  r10: ["Two tens", "Two easy rows of ten minutes"],
  r11: ["Three sevens", "Three steady rows of seven minutes"],
  r12: ["Four threes", "Four times three minutes hard"],
  r13: ["Four times 500 m", "Four hard pieces of 500 meters"],
  r14a: ["Long and easy, shorter", "Two rows of eleven minutes and one of five"],
  r14: ["Long and easy", "Three easy rows with rests"],
  r15: ["Long, easy and steady", "Four rounds of easy and steady"],
  r16: ["Fifteen steady", "One steady row of fifteen minutes"],
  t1: ["Ten-minute check", "Ten minutes at a pace at which you can say a short sentence"],
  t2: ["2 km test", "2,000 meters as hard as you can hold"],
  t3: ["5 km test", "5,000 meters at your own pace"],
  "30": ["Thirty for distance", "Instead of the 5 km test"],
};
export const ROW_PLAN: Record<string, Title> = {
  "row-learn": ["Learn to row", "For beginners, with the stroke step by step"],
  "row-fit": ["Row for fitness", "For more stamina on the rower"],
  "row-2k": ["Toward 2 km", "For a faster 2 km, with a test at the end"],
  "row-5k": ["Toward 5 km", "For a faster 5 km, with a test at the end"],
};

export const RUN: Record<string, Title> = {
  brisk: ["Brisk walk", "Twenty minutes of brisk walking, also the easy day"],
  first: ["First steps", "Eight short runs of half a minute"],
  ones: ["One-minute runs", "Eight runs of one minute"],
  threes: ["Three-minute runs", "Five runs of three minutes"],
  updown: ["Up and down", "Runs of 2, 3, 4, 3 and 2 minutes"],
  half: ["Half an hour with rests", "Three runs of eight minutes"],
};
export const RUN_WORDS = {
  duration: (minutes: string) => (+minutes < 1 ? `${+minutes * 60} s` : `${+minutes} min`),
  runsOf: (count: string, each: string) => `${count} runs of ${each}`,
  joined: (lengths: string[]) => lengths.join(" and ") + " min",
  walks: (each: string) => `, ${each} walks`,
  noWalk: " without a walk",
  week: (week: number, letter: string) => `Week ${week}, ${letter}`,
  walkingOnly: ": walking only",
  briskWalk: "Brisk walk",
  easyRun: "Easy run",
};
export const RUN_PLAN: Record<string, Title> = {
  run: ["Run 30 minutes, 12 weeks", "For beginners, with walks between the runs at first"],
  runs: [
    "Run 30 minutes, 20 weeks",
    "For beginners who want to take it slower, with days of walking",
  ],
  "run-ext": ["From 30 minutes to 5 km", "For running farther after the first 30 minutes"],
  "run-5k": ["5 km, 8 weeks", "For somebody who already runs 30 minutes"],
};
export const FIVE_K = {
  line: (week: number) => `Week ${week} of the 5 km plan`,
  easyRun: "Easy run",
  strides: "Easy run with strides",
  repeats: "Short repeats",
  longRun: "Long run",
  race: "Race, 5 km",
};

export const BIKE: Record<string, Title> = {
  first: ["First ride", "A little heavier every two minutes until you tap Talking is hard now"],
  find: ["Find your level", "A level heavier every two minutes until you tap Talking is hard now"],
  easy: ["Easy", "One easy level all the way"],
  twohills: ["Two hills", "Two climbs with an easy way down"],
  quickfeet: ["Quick feet", "Six times half a minute with fast legs"],
  threes: ["Steady threes", "Three times three minutes steady"],
  sevens: ["Steady sevens", "Two times seven minutes steady"],
  steady30: ["Steady", "One steady level all the way"],
  rolling: ["Rolling hills", "Five climbs, each with an easy way down"],
  pyramid: ["Pyramid", "One, two, three, two and one minute"],
  stand: ["Stand up", "Five times half a minute out of the saddle"],
  ones: ["One minute hard", "Six times one minute hard and one easy"],
  threefours: ["Three by four", "Three times four minutes hard"],
  fourfours: ["Four by four", "Four times four minutes hard"],
};
export const BIKE_PLAN: Record<string, Title> = {
  "bike-1": ["From zero to 30 minutes", "For beginners"],
  "bike-2": ["Fitter beside lifting", "For more stamina when you also lift"],
};

export const CLIMB: Record<string, Title> = {
  find: [
    "Find your steady steps",
    "A little faster every two minutes until you tap Talking is hard now",
  ],
  easy: ["Easy stairs", "One easy speed all the way"],
  floors: ["Four floors", "Two minutes steady, four times"],
  steady: ["Steady stairs", "One steady speed for 14 minutes"],
  six: ["Six fast minutes", "Six times one minute fast and one easy"],
};
export const CLIMB_PLAN: Title = [
  "16 minutes of stairs",
  "For beginners, with rests between the climbs at first",
];

/** The one-minute ladder and the free workouts. */
export const LADDER_NAMES = [
  "Five times one minute",
  "Six times one minute",
  "Eight times one minute",
  "Ten times one minute",
  "Five times two minutes",
  "Four times three minutes",
  "Two times five minutes",
  "Ten minutes in one go",
] as const;
export const LADDER_WORDS = {
  walkPrefix: "Walk ",
  firstSteps: "First steps",
  withRests: "Easy, with rests between",
  noStop: "Easy, without a stop",
};
export const FREE_WORDS = {
  easyStairs: "Easy stairs",
  oneEasySpeed: "One easy speed",
  line: "One easy pace",
  walk: "Walk",
  steadyWalk: "Steady walk",
  easy: "Easy",
  easyRow: "Easy row",
  easyRun: "Easy run",
  oneEasyRunLine: "One easy run",
  treadRun: "An easy run with a walk before and after",
};

export const WHY = {
  sameAsLast: "Same as last time.",
  stoppedRepeat: "You stopped early, so repeat it.",
  nextOfPlan: "The next workout of your plan.",
  thirdStart: "You started this week three times, so we stay one week lower first.",
  weekCounts: "This week counts, so the next one is open.",
  painDoesNotCount: "A workout with pain does not count.",
  planGoesOn: "Your plan goes on.",
  staysHard: "It stayed too hard. Keep it very easy.",
  firstWeekHard: "That was too hard, so keep it very easy.",
  wasHard: "One of the last ones was too hard, so this is easier.",
  weekBack: "It was too hard twice, so we go one week back.",
  lighter:
    "That was too hard, so do the same again, a little lighter. Rest or go easy the day after.",
  stoppedThree: "You stopped early three times, so here is a shorter one.",
  easyOn: "That was easy, so on to the next one.",
  newMachine: "A new machine starts short and easy.",
  stepShorter: "It was too hard twice, so it gets one step shorter.",
  sameLengthLighter: "That was too hard, so it gets a little lighter.",
  weekly: "It gets longer once a week at most.",
  longer: "A little longer, because it went well.",
  longEnough: "This is long enough, so the length stays the same.",
  stoppedNothing: "You stopped early, so nothing changes.",
  warning: "You marked a warning sign. Talk to a doctor before you go on.",
  thrice: "The same place hurt three times in eight weeks. Have it checked.",
  noWhile: (what: string) => `No ${what} while that place hurts.`,
  easyUntil: (sore: string) => `Easy and flat until ${sore} better.`,
  soreIt: "it is",
  soreArea: (area: string) => `your ${area} is`,
  longWhile: "It has been a long while, so we check your level and start again.",
  /* The mock counts `days` and says other words here and in the three ways back, see golden.test */
  days: (days: number, away = days) =>
    `Lighter, because your last time was ${away < 21 ? `${away} days` : `${Math.floor(away / 7)} weeks`} ago.`,
  twoDays: "Give it at least two days before you run again.",
  walkFirst: "First walk briskly for 30 minutes without pain.",
  afterPain: "It hurt last time, so it is lighter today.",
  healed: (area: string) =>
    `It is your first time since your ${area} hurt, so it is lighter today.`,
  weekLower: (after: string) => after,
  threeQuarters: (after: string) => after,
  half: (after: string) => after,
  soreLegs: "Your legs are sore, so keep it easy and flat today.",
  notRested: "You may not be rested yet, so do the easy version today.",
  planDone: (plan: string, then: string | null) =>
    `${plan} is done. ${then ? then + " comes next." : "Now single workouts of the same length."}`,
};
export const DOING: Record<string, string> = {
  tread: "walking here",
  ellip: "elliptical",
  row: "rowing",
  run: "running",
  bike: "cycling",
  climb: "stair climbing",
};

export const PLACE = {
  usualHard: "Two hard days in a row are too much.",
  legs: "You trained legs today.",
  legsYesterday: "You trained legs yesterday.",
  soreLegs: "Your legs are sore.",
  legsNotRested: "Your legs may not be rested yet.",
  legsTomorrow: "Legs are tomorrow.",
  back: "Your back worked hard.",
};

/** "Easy" and "Steady" alone say nothing on Finish or in the history. */
export const KIND_OF: Partial<Record<string, string>> = {
  tread: "walk",
  run: "run",
  ellip: "elliptical",
  row: "row",
  bike: "ride",
  climb: "stairs",
};
export const PAUSE_CHECK =
  "Stop for a second with straight arms. Check that your back leans a little forward.";

export const EASY = {
  stairs: "Easy stairs",
  walkName: "Easy walk",
  run: "Easy run",
  ride: "Easy ride",
  steadyRun: "Steady run",
  steady: (what: string) => "Steady " + what,
  names: {
    tread: "Easy walk",
    run: "Easy walk",
    ellip: "Easy elliptical",
    row: "Easy row",
    bike: "Easy ride",
  } as Record<string, string>,
  steadyNames: {
    tread: "walk",
    ellip: "elliptical",
    row: "row",
    bike: "ride",
    climb: "stairs",
  } as Record<string, string>,
};

/** The one word on the screen for a knob. */
export const KNOB = {
  light: "Light",
  feel: "Easy",
  bit: "Steady",
  hill: "Heavy",
  words: "Heavy",
  stage: "Heavier",
};
/** What the voice says for that word. */
export const SAY_KNOB: Record<string, string> = {
  Light: "Light. You could sing.",
  Easy: "Turn it until you feel the pedals.",
  Steady: "A bit heavier. Short sentences.",
  Heavy: "Heavier. Only a few words.",
  Heavier: "A little heavier.",
};
export const HEAVY_SLOW = "Heavier, and slower legs.";
export const SLOWEST = "Set the slowest speed.";

export const SWAP = {
  yes: "You can do this.",
  easy: "Only easy and flat, 20 minutes at most, and only without pain.",
  no: "Leave this out for now.",
  fixedBar: "Keep your hands on the fixed bar.",
  heels: " Keep your heels down.",
  noStanding: "No standing, and keep your hands light.",
  walkingFine: "Walking is fine.",
  flatWalk: "A flat walk is fine.",
  pullBuoy: "A swim with a pull buoy is fine.",
  walkOrBuoy: "A flat walk is fine, or a swim with a pull buoy.",
  doctor: "See a doctor first.",
};

/* ---- the coach (7-coach.md) ---- */

/** The script of the hill route "Up and down the stairs": [seconds, lowest level, kind, text, short form of a change]. */
export const STAIRS_SCRIPT = (speed: string): readonly ScriptRow[] => [
  [0, 0, "start", "20 minutes today, up a hill and down again."],
  [6, 0, "start", `Set the speed to ${speed}.`],
  [14, 1, "feel", "The speed stays the same the whole time. Only the hill changes."],
  [60, 2, "tech", "Look ahead."],
  [120, 1, "feel", "This should feel easy. You can still talk in full sentences."],
  [165, 0, "soon", "In 15 seconds, the hill starts."],
  [180, 0, "change", "When you are ready, set the incline to 2%.", "2%"],
  [240, 2, "tech", "Let your arms swing. If you need the rail, use a lower hill."],
  [285, 0, "soon", "In 15 seconds, a bit steeper."],
  [300, 0, "change", "When you are ready, set the incline to 4%.", "4%"],
  [360, 1, "feel", "Short sentences should still work here. If they don't, go down 1%."],
  [405, 0, "soon", "In 15 seconds, a bit steeper."],
  [420, 0, "change", "When you are ready, set the incline to 6%.", "6%"],
  [480, 2, "tech", "Try shorter steps on the hill."],
  [525, 0, "soon", "In 15 seconds, the steepest part. It lasts 2 minutes."],
  [540, 0, "change", "When you are ready, set the incline to 8%.", "8%"],
  [600, 1, "feel", "Halfway. If you can only say a few words now, that is fine."],
  [645, 0, "soon", "In 15 seconds, it gets easier."],
  [660, 0, "change", "When you are ready, set the incline to 6%.", "6%"],
  [720, 2, "cheer", "The steepest part is behind you."],
  [765, 0, "soon", "In 15 seconds, it gets easier."],
  [780, 0, "change", "When you are ready, set the incline to 4%.", "4%"],
  [885, 0, "soon", "In 15 seconds, it gets easier."],
  [900, 0, "change", "When you are ready, set the incline to 2%.", "2%"],
  [960, 1, "time", "4 minutes left."],
  [1005, 0, "soon", "In 15 seconds, the hill ends."],
  [
    1020,
    0,
    "change",
    "When you are ready, set the incline to 0%. 3 minutes to cool down.",
    "0%. 3 minutes to cool down",
  ],
  [1090, 2, "tech", "Let your breathing slow down."],
  [1140, 1, "time", "1 minute left. Slow the belt down a little if you like."],
  [1185, 0, "safety", "In 15 seconds, we stop. Hold the rail when you slow the belt down."],
  [1200, 0, "end", "Time. That was 20 minutes. Step off when the belt has stopped."],
];

/** The lesson of the first rowing workout: [seconds, kind, text]. */
export const ROW_R1_SCRIPT: readonly (readonly [number, LineKind, string])[] = [
  [
    0,
    "start",
    "Legs straight, sit tall. Pull the handle in with your arms only, to just below your ribs.",
  ],
  [15, "tech", "Arms away, and in again. Light and slow."],
  [32, "tech", "Let your shoulders drop."],
  [45, "soon", "In 15 seconds, your body joins in."],
  [
    60,
    "change",
    "Now arms and body. Arms away, then lean forward from your hips. Your legs stay straight.",
  ],
  [78, "tech", "On the way back, your body swings first, then your arms pull."],
  [95, "tech", "Arms, body. Then body, arms."],
  [110, "soon", "10 seconds, then a short rest."],
  [120, "safety", "Put the handle back, take your feet out and stand up. You have 1 minute."],
  [
    138,
    "tech",
    "Next, your legs join in. Going back: legs, body, arms. Coming forward: arms, body, legs.",
  ],
  [158, "soon", "Sit down, strap in and take the handle."],
  [180, "change", "Arms away, body forward, then bend your knees halfway."],
  [194, "tech", "Push with your legs first. Then body, then arms."],
  [210, "tech", "Hands past the knees, then bend."],
  [225, "soon", "In 15 seconds, full strokes."],
  [240, "change", "Now come forward until your shins are upright. Row slowly."],
  [255, "tech", "Push the feet away first."],
  [270, "tech", "One count back, two counts forward."],
  [290, "soon", "10 seconds, then a short rest."],
  [300, "safety", "Put the handle back, take your feet out and stand up. You have 1 minute."],
  [316, "tech", "Your legs should work harder than your arms."],
  [328, "tech", "If it is your arms, keep them long until your legs are nearly straight."],
  [342, "soon", "Sit down, strap in and take the handle."],
  [360, "change", "3 minutes of full strokes. You should be able to talk in full sentences."],
  [385, "change", "Look for 18 to 20 strokes a minute on the monitor."],
  [420, "tech", "Seat and handle move together."],
  [450, "time", "Halfway through this part."],
  [480, "safety", "If your back hurts, stop here."],
  [525, "soon", "In 15 seconds, slower and lighter."],
  [540, "change", "Last minute. Light strokes."],
  [560, "tech", "Legs, body, arms. Arms, body, legs."],
  [590, "soon", "10 seconds."],
  [
    600,
    "end",
    "Time. That was your first row. Put the handle back, loosen the straps and take your feet out.",
  ],
];

/** The numbers to set, as words. */
export const PART_WORDS = {
  speed: (v: string) => "speed " + v,
  inc: (v: string) => "incline " + v + "%",
  lvl: (v: string) => "level " + v,
  spm: (v: string) => v + " steps a minute",
  rpm: (v: string) => v + " turns",
  ramp: (v: string) => "ramp " + (v === "mid" ? "middle" : v),
  strokes: (v: string) => v + " strokes",
  rate: (from: string, to: string) => `${from} to ${to}`,
  split: (clock: string) => "split " + clock,
};

export const FEEL_LINES: Record<number, string> = {
  1: "This is very easy. Breathe as you like.",
  2: "This should feel easy. You can still talk in full sentences.",
  3: "Short sentences should still work here.",
  4: "This is hard. A few words at a time is fine.",
  5: "Very hard is right here. Ease off whenever you need.",
};

/** Technique lines. The ones marked `hill` are only for a part with an incline. */
export const TECH_LINES: Record<string, readonly (readonly [text: string, hill?: boolean])[]> = {
  tread: [
    ["Try shorter steps on the hill.", true],
    ["Let your arms swing. If you need the rail, use a lower hill.", true],
    ["Look ahead."],
    ["Let your shoulders drop."],
  ],
  ellip: [
    ["Keep your whole foot on the pedal."],
    ["Stand tall and look ahead."],
    ["Hold the handles lightly."],
    ["Let your shoulders drop."],
  ],
  row: [
    ["Push with your legs first. Then body, then arms."],
    ["Hands past the knees, then bend."],
    ["One count back, two counts forward."],
    ["Let your shoulders drop."],
  ],
  bike: [
    ["Keep the ball of your foot over the pedal."],
    ["Keep your hands light."],
    ["Too heavy? Turn it down and keep your legs moving."],
    ["Let your shoulders drop."],
  ],
  climb: [
    ["Rest your fingers on the rails. Do not lean."],
    ["Put your whole foot on the step."],
    ["One step at a time. Slower is fine."],
    ["Stand tall."],
  ],
  run: [
    ["Look ahead, not at your feet."],
    ["Let your shoulders drop."],
    ["Keep your hands loose."],
    ["Try short, light steps."],
  ],
};

/** What changes, said 15 seconds before. Where there are several, they take turns. */
export const COMING = {
  rest: ["a short rest"],
  hillStarts: ["the hill starts"],
  steepest: ["the steepest part"],
  steeper: ["a bit steeper", "the hill goes up", "a little more hill"],
  hillEnds: ["the hill ends"],
  easier: ["it gets easier", "an easier part", "we ease off"],
  faster: ["a bit faster", "the speed goes up"],
  slower: ["a bit slower", "the speed comes down"],
  harder: ["a bit harder", "it gets harder"],
  change: ["a change"],
} as const;

export const LINE = {
  go: "Go.",
  lastGo: "Last round. Go.",
  minutesGo: (minutes: string) => `${minutes} minutes. Go.`,
  rest: "Rest.",
  coolMove: "Cool down. Keep moving, easy.",
  moveEasy: "Move easy for now.",
  halfway: "Halfway.",
  timerEnd: "Time. That was it.",
  minutesToday: (minutes: string) => `${minutes} minutes today.`,
  tapShort: "Tap the button when you can only talk in short sentences.",
  set: "Set",
  tenSeconds: "10 seconds.",
  inFifteen: (what: string) => `In 15 seconds, ${what}.`,
  setThe: (part: string) => "set the " + part.replace("incline", "incline to"),
  lastOne: "Last one.",
  round: (round: number, of: number) => `Round ${round} of ${of}.`,
  stopStairs: "Stop the stairs, stand still and hold the rail.",
  stopRest: (length: string) => `Stop and rest for ${length}.`,
  minute: " minute",
  minutes: " minutes",
  seconds: " seconds",
  podcastReady: "In 10 seconds, when you are ready,",
  ready: "When you are ready,",
  goOnEasy: "Go on, easy.",
  goOn: "Go on.",
  push: "push a bit more",
  easeOff: "ease off",
  startCooling: "start to cool down",
  carryOn: "carry on like this",
  slowDown: "2 minutes left. Bring the speed down a step at a time.",
  slowBelt: "1 minute left. Slow the belt down a little if you like.",
  weStop: "In 15 seconds, we stop.",
  holdRail: " Hold the rail when you slow the belt down.",
  time: (minutes: number) => `Time. That was ${minutes} minutes.`,
  stepOff: "Step off when the belt has stopped.",
  offBike: "Slow the pedals before you get off.",
  offStairs: "Wait for the stairs to stop.",
  offRow: "Put the handle back and take your feet out.",
  offEllip: "Slow to a stop, then step off.",
  left: (minutes: number) => `${minutes} minutes left.`,
  oneLeft: "1 minute left.",
  behindSteepest: "The steepest part is behind you.",
  behindHardest: "The hardest part is behind you.",
  mergedChange: (short: string) => `In 10 seconds, when you are ready, ${short}.`,
};

/** The safety lines before the clock starts. */
export const BEFORE = {
  rowFirst: [
    "If something hurts, stop rowing.",
    "Set the lever on the fan between three and five.",
    "Put your feet in and pull the straps snug.",
    "Row lightly. Today is about the order.",
  ],
  timer: ["If something hurts, stop."],
  bike: ["Heel on the low pedal: your leg is just straight.", "If something hurts, stop pedaling."],
  climb: ["Hold the rail while the stairs start.", "If something hurts, stop and hold the rail."],
  belt: ["Clip on the safety key.", "If something hurts, hold the rail and stop the belt."],
  row: ["Strap your feet in snugly.", "If something hurts, stop rowing."],
  ellip: ["Hold the handles while you start.", "If something hurts, slow down and stop."],
  outdoors: ["If something hurts, stop and walk.", "Chest pain or pressure means stop at once."],
};

/** What the check of a workout says. */
export const CHECK = {
  warning: "You had chest pain. No cardio until a doctor says yes.",
  easier: (why: string) => `${why}, so this is easier`,
  easyWalk: "Easy walk",
  easyRide: "Easy ride",
  why: (area: string, injured: boolean) =>
    `Your ${area === "other" ? "body" : area} ${injured ? "is injured" : "hurts"}`,
  shut: (why: string, noun: string) => `${why}, so no ${noun} today.`,
  noun: {
    run: "run",
    incline: "hills",
    tread: "walking",
    ellip: "elliptical",
    row: "rowing",
    bike: "cycling",
    climb: "stairs",
  } as Record<string, string>,
};
/** The words beside the numbers of the clock. */
export const CLOCK = {
  rest: "Rest",
  offSeat: "off the seat, or sit still",
  holdRail: "stop, hold the rail",
  breathe: "breathe",
  walk: "Walk",
  run: "Run",
  walkOrJog: "Walk or jog",
  slowest: "Slowest",
  slowestShort: "slowest speed",
  level: "level",
  levelShort: (v: string) => `level ${v}`,
  turnsUnit: "turns a minute",
  turns: (v: string) => `${v} turns`,
  strokesUnit: "strokes a minute",
  strokes: (v: string) => `${v} strokes`,
  stepsUnit: "steps a minute",
  steps: (v: string) => `${v} steps`,
  incline: "incline",
  inclineShort: (v: string) => `incline ${v}%`,
  kmh: "km/h",
  speed: (v: string) => `${v} km/h`,
  splitUnit: "for 500 m",
  split: (v: string) => `${v} for 500 m`,
  ramp: "ramp",
  rampShort: (v: string) => `ramp ${v}`,
};
export const EFFORT_WORDS = ["", "very easy", "easy", "steady", "hard", "very hard"];
