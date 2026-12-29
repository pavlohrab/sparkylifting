/** What a swim or a water polo session is made of. */
export type Sport = "lift" | "swim" | "polo";

export type PoolPartId =
  | "easy"
  | "steady"
  | "four"
  | "fast"
  | "back"
  | "breast"
  | "fly"
  | "medley"
  | "medley2"
  | "strokes"
  | "flykick"
  | "mednofly"
  | "medfree"
  | "mednobr"
  | "mednoleg"
  | "kick"
  | "breastkick"
  | "backkick"
  | "wallkick"
  | "pull"
  | "catchup"
  | "single"
  | "scull"
  | "side"
  | "egg"
  | "eggmove"
  | "egghands"
  | "eggball"
  | "eggfwd"
  | "eggwall"
  | "jump"
  | "lunge"
  | "scissor"
  | "headup"
  | "break"
  | "sprint"
  | "turn"
  | "backpolo"
  | "roll"
  | "zigzag"
  | "stopgo"
  | "repeat"
  | "dribble"
  | "pass"
  | "counter"
  | "pickup"
  | "fake"
  | "easythrow"
  | "shoot"
  | "driveshot"
  | "press"
  | "post"
  | "longpass"
  | "oneone"
  | "kside"
  | "kcorner"
  | "khands";

/** How hard it is, in percent of the hardest that you can. */
export type Intensity = 50 | 60 | 70 | 80 | 90 | 100;

export type PoolPart = {
  part: PoolPartId;
  /** Without one, the usual one of the part counts. */
  intensity?: Intensity;
  repeats: number;
  meters?: number;
  seconds?: number;
  reps?: number;
  restSeconds: number;
  /** A throw of the throwing ladder. */
  step?: true;
};
