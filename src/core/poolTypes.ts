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

export type PoolPart = {
  part: PoolPartId;
  repeats: number;
  meters?: number;
  seconds?: number;
  reps?: number;
  restSeconds: number;
};
