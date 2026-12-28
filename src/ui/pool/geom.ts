// The drawn swimmer is ported from our prototype. Angles are in degrees: 0 points right, 90 down,
// -90 up. A drawing is 240 by 180, from -30 down, and its water stands at SURF.
export const LEN = { t: 46, u: 21, f: 21, th: 28, sh: 26, ft: 9 };
export const SURF = 62;
export const RAD = Math.PI / 180;

export type Point = [number, number];
/** A limb: the angles of its parts, then how long they look and how much it shows. */
export type Limb = [number, number, number?, number?, number?];
export type Ball = [x: number, y: number, r?: number, opacity?: number];
export type Pose = {
  x: number;
  y: number;
  t: number;
  h?: number;
  b?: number;
  front?: boolean;
  top?: boolean;
  look?: number;
  cap?: "white";
  a1: Limb;
  a2: Limb;
  l1: Limb;
  l2: Limb;
  balls?: Ball[];
  /** The balls lie behind the arms. */
  ballBehind?: boolean;
  board?: boolean;
  wall?: boolean;
  wake?: number;
  /** The edges of the pool. */
  edges?: number[];
  cam?: number;
  sign?: number;
};

export type Ink =
  "ink" | "line" | "skin" | "far" | "suit" | "farSuit" | "white" | "cap" | "red" | "sign" | "seam";
export type Color = Ink | "orange" | "redDark" | "orangeDark" | "water" | "board" | "boardSide";
export type Paint = {
  fill?: Color | "wall" | "ball";
  stroke?: Color;
  width?: number;
  /** The opacity of the fill or of the stroke. */
  soft?: number;
  dash?: number[];
};
/** One path of a frame. Every `d` has only M, L, C, Q and Z with whole points, so it can move. */
export type Item = { d: string; paint: Paint; o: number };

export const at = (p: Point, a: number, l: number): Point => [
  p[0] + Math.cos(a * RAD) * l,
  p[1] + Math.sin(a * RAD) * l,
];
export const r2 = (x: number) => Math.round(x * 100) / 100;

/** A value over time from points [time, value]. The last point closes the loop. */
export function kf(t: number, k: [number, number][]): number {
  for (let i = 1; i < k.length; i++) {
    const [b, y] = k[i]!;
    if (t <= b) {
      const [a, x] = k[i - 1]!;
      const q = (t - a) / (b - a || 1);
      return x + (y - x) * q * q * (3 - 2 * q);
    }
  }
  return k.at(-1)![1];
}
export const wave = (t: number, n = 1, p = 0) => Math.sin((t * n + p) * 2 * Math.PI);
export const loop = (t: number) => ((t % 1) + 1) % 1;
export const part = (t: number, a: number, b: number) =>
  Math.min(1, Math.max(0, (t - a) / (b - a)));
export const soft = (q: number) => q * q * (3 - 2 * q);
export const turn1 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
export const two = <T>(f: (p: number, i: 0 | 1) => T): [T, T] => [f(0, 0), f(0.5, 1)];

export const shoulder = (P: Pose, off = 0): Point => {
  const s = at([P.x, P.y], P.t, LEN.t);
  return P.front ? at(at(s, P.t + 90, off), P.t + 180, 2.5) : s;
};
export const handOf = (P: Pose, A: Limb, off = 0): Point =>
  at(at(shoulder(P, off), A[0], LEN.u * (A[2] ?? 1)), A[1], LEN.f * (A[3] ?? 1));

/** Two angles that put the hand on q. `bend` 1 or -1 is the side of the elbow. */
export const reach = (s: Point, q: Point, bend = -1): [number, number] => {
  const x = q[0] - s[0];
  const y = q[1] - s[1];
  const d = Math.min(LEN.u + LEN.f - 0.05, Math.hypot(x, y));
  const a = (Math.acos(d / 2 / LEN.u) / RAD) * bend;
  const c = Math.atan2(y, x) / RAD;
  return [c - a, c + a];
};

const flip = (l: Limb): Limb =>
  l.length > 2 ? [180 - l[0], 180 - l[1], 180 - l[2]!, l[3], l[4]] : [180 - l[0], 180 - l[1]];

export const mirror = (P: Pose): Pose => ({
  ...P,
  x: 240 - P.x,
  t: 180 - P.t,
  h: 180 - (P.h ?? P.t),
  ...(P.front
    ? { a1: flip(P.a2), a2: flip(P.a1), l1: flip(P.l2), l2: flip(P.l1) }
    : { b: -(P.b ?? 1), a1: flip(P.a1), a2: flip(P.a2), l1: flip(P.l1), l2: flip(P.l2) }),
  balls: P.balls?.map(([x, y, r, o]): Ball => [240 - x, y, r, o]),
});

/** A pose between two poses. */
export const mix = (P: Pose, Q: Pose, k: number): Pose => {
  const n = (a: number, b: number) => a + (b - a) * k;
  const r = (a: number, b: number) => a + turn1(b - a) * k;
  const l = (a: Limb, b: Limb): Limb => {
    const u = r(a[0], b[0]);
    const f = u + n(turn1(a[1] - a[0]), turn1(b[1] - b[0]));
    const third = n(turn1((a[2] ?? a[1]) - a[1]), turn1((b[2] ?? b[1]) - b[1]));
    return [u, f, f + third];
  };
  const m = (a: Limb, b: Limb): Limb => {
    const [u, f] = l(a, b);
    return [u, f];
  };
  return {
    ...P,
    x: n(P.x, Q.x),
    y: n(P.y, Q.y),
    t: r(P.t, Q.t),
    h: r(P.h ?? P.t, Q.h ?? Q.t),
    b: n(P.b ?? 1, Q.b ?? 1),
    l1: l(P.l1, Q.l1),
    l2: l(P.l2, Q.l2),
    a1: m(P.a1, Q.a1),
    a2: m(P.a2, Q.a2),
    balls: undefined,
  };
};

export type Move = (t: number) => Pose;
export type Step = [from: number, to: number, pose: Move];
/** Between the steps the body moves from one to the next, and from the last to the first. */
export const row = (t: number, steps: Step[]): Pose => {
  const first = steps[0]!;
  for (let i = 0; i < steps.length; i++) {
    const [a, b, f] = steps[i]!;
    const next: Step = steps[i + 1] ?? [1 + first[0], 0, first[2]];
    if (t <= b) return f(part(t, a, b));
    if (t < next[0]) return mix(f(1), next[2](0), soft(part(t, b, next[0])));
  }
  return first[2](0);
};

// ---------- a matrix [a, b, c, d, e, f] as in SVG
export type Matrix = [number, number, number, number, number, number];
export const put = (p: Point, a: number, y = 1, x = 1): Matrix => {
  const c = Math.cos(a * RAD);
  const s = Math.sin(a * RAD);
  return [c * x, s * x, -s * y, c * y, p[0], p[1]];
};
export const shift = (x: number, y = 0, scale = 1, sx = 1): Matrix => [
  sx * scale,
  0,
  0,
  scale,
  x,
  y,
];

const PAIR = /(-?\d*\.?\d+)[ ,]+(-?\d*\.?\d+)/g;
export const apply = (d: string, [a, b, c, e, x, y]: Matrix) =>
  d.replace(PAIR, (_, px, py) => `${r2(a * +px + c * +py + x)} ${r2(b * +px + e * +py + y)}`);

export const ink = (d: string, paint: Paint, o = 1): Item => ({ d, paint, o });
export const moved = (items: Item[], m: Matrix): Item[] =>
  items.map((item) => ({ ...item, d: apply(item.d, m) }));
export const faded = (items: Item[], o: number): Item[] =>
  items.map((item) => ({ ...item, o: item.o * o }));
/** A group that is scaled as a whole, its lines too. */
export const scaled = (items: Item[], x: number, y: number, k: number): Item[] =>
  items.map(({ d, paint, o }) => ({
    d: apply(d, shift(x, y, k)),
    paint: paint.width ? { ...paint, width: paint.width * k } : paint,
    o,
  }));

/** An ellipse as four curves. */
export const oval = (x: number, y: number, rx: number, ry = rx) => {
  const [a, b] = [rx * 0.5523, ry * 0.5523];
  return (
    `M${x + rx} ${y}C${x + rx} ${y + b} ${x + a} ${y + ry} ${x} ${y + ry}` +
    `C${x - a} ${y + ry} ${x - rx} ${y + b} ${x - rx} ${y}` +
    `C${x - rx} ${y - b} ${x - a} ${y - ry} ${x} ${y - ry}` +
    `C${x + a} ${y - ry} ${x + rx} ${y - b} ${x + rx} ${y}Z`
  );
};
