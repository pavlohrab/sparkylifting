import type { Point } from "./geom";

/** What is special about a part. */
export type Options = {
  ms?: number;
  /** The moment that says most when the drawing stands still. */
  hold?: number;
  up?: boolean;
  still?: boolean;
  buoy?: boolean;
  catch?: boolean;
  single?: boolean;
  move?: boolean;
  keep?: boolean;
  high?: boolean;
  ball?: boolean;
  soft?: boolean;
  fast?: number | boolean;
  home?: boolean;
  drib?: boolean;
  wake?: boolean;
  /** How much faster the stroke is. */
  sp?: number;
  x?: number;
  far?: number;
  net?: Point;
  /** The throw is asked for where the ball leaves the hand. */
  released?: boolean;
  goal?: boolean;
  nogoal?: boolean;
  arrow?: boolean;
  aw?: number;
  edges?: number[];
  /** The signs for both ways of a length. */
  arrow2?: "turn" | "stopgo";
  sign?: "up";
  /** The strokes of a medley. */
  l?: ("fly" | "flykick" | "back" | "breast" | "free")[];
  at?: [number, number, number, number, number];
  n?: number;
  sit?: number;
  swap?: number;
};
