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
/** What a pool routine gets better at. Without one it is endurance. */
export type Goal = "endurance" | "speed";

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
  /**
   * In a speed routine, the time to swim the last repeat in. It counts for this stroke, distance,
   * intensity and pool only. `over`: the last swim was slower.
   */
  target?: {
    seconds: number;
    part: PoolPartId;
    meters: number;
    intensity: number;
    pool: number;
    over?: true;
  };
};

/** The amounts of a part for next time, and why. */
export type NextAmount = { part: PoolPart; why: string };
export type NextAmounts = Partial<Record<PoolPartId, NextAmount>>;
