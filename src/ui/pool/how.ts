// Which movement, and what is special, for every part. `ms` is the length of one loop.
import type { PoolPartId } from "../../core/poolTypes";
import { drive, fake, pickup, thr } from "./ball";
import * as up from "./egg";
import type { Pose } from "./geom";
import type { Options } from "./options";
import * as swim from "./swim";
import * as turns from "./turns";

export const MOVES = {
  free: swim.free,
  back: swim.back,
  backkick: swim.backkick,
  backegg: swim.backegg,
  breast: swim.breast,
  breastkick: swim.breastkick,
  fly: swim.fly,
  flykick: swim.flykick,
  kick: swim.kick,
  wallkick: swim.wallkick,
  side: swim.side,
  scull: swim.scull,
  egg: up.egg,
  eggside: up.eggside,
  eggwall: up.eggwall,
  jump: up.jump,
  jumplow: up.jumplow,
  scissor: up.scissor,
  lunge: up.lunge,
  lungelow: up.lungelow,
  corner: up.corner,
  im: turns.medley,
  roll: turns.roll,
  stopgo: turns.stopgo,
  turn: turns.turn,
  sprint: turns.sprint,
  break: turns.headback,
  lengths: turns.lengths,
  throw: thr,
  pickup,
  fake,
  drive,
} satisfies Record<string, (t: number, o: Options) => Pose>;

export type SceneName = "press" | "post" | "longpass" | "oneone" | "pass" | "zigzag";
export type How = [move: keyof typeof MOVES | SceneName, options?: Options];

const HOW: Record<PoolPartId, How> = {
  easy: ["free"],
  steady: ["free"],
  four: ["free"],
  fast: ["free", { sp: 1.5, wake: true }],
  back: ["back"],
  breast: ["breast"],
  fly: ["fly"],
  medley: ["im"],
  medley2: ["im"],
  strokes: ["im"],
  flykick: ["flykick"],
  mednofly: ["im", { l: ["flykick", "back", "breast", "free"] }],
  medfree: ["im", { l: ["free", "breast", "free", "free"] }],
  mednoleg: ["im", { l: ["free", "back", "free", "free"] }],
  mednobr: ["im", { l: ["fly", "back", "free", "free"] }],
  kick: ["kick"],
  breastkick: ["breastkick"],
  backkick: ["backkick"],
  wallkick: ["wallkick"],
  pull: ["free", { buoy: true }],
  catchup: ["free", { catch: true, ms: 3000 }],
  single: ["free", { single: true }],
  scull: ["scull"],
  side: ["side"],
  egg: ["egg"],
  eggmove: ["egg", { move: true, arrow: true, ms: 3000 }],
  jump: ["jump", { ms: 2200 }],
  egghands: ["egg", { up: true }],
  eggball: ["egg", { ball: true }],
  eggfwd: ["eggside", { arrow: true, ms: 3400 }],
  eggwall: ["eggwall"],
  lunge: ["lunge", { ms: 4000 }],
  scissor: ["scissor", { ms: 2200 }],
  headup: ["free", { up: true }],
  break: ["break", { ms: 10400 }],
  sprint: ["sprint", { ms: 4200 }],
  turn: ["turn", { ms: 7000 }],
  backpolo: ["backegg"],
  roll: ["roll", { ms: 8000 }],
  zigzag: ["zigzag", { ms: 7000 }],
  stopgo: ["stopgo", { ms: 5000 }],
  repeat: ["free", { up: true, sp: 1.7, wake: true }],
  dribble: ["free", { up: true, drib: true }],
  pass: ["pass", { ms: 3400 }],
  counter: ["drive", { goal: true, home: true, ms: 8000 }],
  pickup: ["pickup", { ms: 6000 }],
  fake: ["fake", { ms: 3200 }],
  easythrow: ["throw", { soft: true, goal: true, ms: 3600 }],
  shoot: ["throw", { goal: true, ms: 2800 }],
  driveshot: ["drive", { goal: true, ms: 5600 }],
  press: ["press"],
  post: ["post", { ms: 2400 }],
  longpass: ["longpass", { ms: 6000 }],
  oneone: ["oneone", { ms: 2800 }],
  kside: ["egg", { move: true, keep: true, ms: 3000 }],
  kcorner: ["corner", { keep: true, ms: 4400 }],
  khands: ["egg", { high: true, keep: true, ms: 3200 }],
};

/** The moment that says most when the drawing stands still, by part or else by movement. */
const HOLD: Partial<Record<string, number>> = {
  free: 0.83,
  back: 0.3,
  breast: 0.24,
  breastkick: 0.48,
  fly: 0.72,
  im: 0.18,
  jump: 0.52,
  scissor: 0.3,
  lunge: 0.25,
  stopgo: 0.7,
  turn: 0.4,
  counter: 0.42,
  driveshot: 0.6,
  pass: 0.29,
  easythrow: 0.34,
  shoot: 0.2,
  pickup: 0.14,
  fake: 0.3,
  longpass: 0.38,
  zigzag: 0.12,
  roll: 0.45,
  sprint: 0.5,
  khands: 0.5,
  post: 0.25,
  oneone: 0.22,
  kcorner: 0.28,
  break: 0.44,
};

/** What changes for one person alone in a public pool. */
const ALONE: Partial<Record<PoolPartId, How>> = {
  turn: [
    "lengths",
    {
      at: [0.17, 0.31, 0.4, 0.75, 0.87],
      n: 2,
      fast: 0.2,
      sit: 6,
      far: 300,
      ms: 10000,
      hold: 0.02,
      swap: 0.45,
      arrow2: "turn",
    },
  ],
  stopgo: [
    "lengths",
    {
      at: [0.05, 0.2, 0.3, 0.72, 0.84],
      n: 2.5,
      fast: 0.15,
      sit: 6,
      far: 420,
      ms: 10000,
      hold: 0.97,
      swap: 0.555,
      arrow2: "stopgo",
    },
  ],
  eggmove: ["egg", { move: true, arrow: true, far: 12, x: 118, aw: 22, edges: [194], ms: 3000 }],
  eggfwd: ["eggside", { arrow: true, far: 12, x: 124, aw: 22, edges: [190], ms: 3400 }],
  kside: ["egg", { move: true, keep: true, nogoal: true, arrow: true, ms: 3000 }],
  kcorner: ["corner", { nogoal: true, ms: 4400, hold: 0.28 }],
  khands: ["egg", { high: true, keep: true, nogoal: true, ms: 3200, hold: 0.5 }],
  pull: ["free", { still: true }],
};

/** With the hands low, for a shoulder that may not throw. */
export const LOW: Partial<Record<PoolPartId, How>> = {
  jump: ["jumplow", { ms: 2200, hold: 0.38, sign: "up" }],
  lunge: ["lungelow", { ms: 4000, hold: 0.25 }],
};

export type Variant = { alone?: boolean; lowHands?: boolean };

/** A part without such a version stays as it is. */
export function howOf(part: PoolPartId, { alone, lowHands }: Variant) {
  const [move, options = {}] = (lowHands && LOW[part]) || (alone && ALONE[part]) || HOW[part];
  const { sp = 1 } = options;
  return {
    move,
    options,
    ms: options.ms ?? (move === "im" ? 7600 : 1900) / Math.max(1, sp),
    still: options.hold ?? HOLD[part] ?? HOLD[move] ?? 0.12,
  };
}
