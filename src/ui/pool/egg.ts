// Upright in the water: the eggbeater, and what starts from it.
import { kf, LEN, mirror, type Pose, reach, shoulder, two, wave } from "./geom";
import type { Options } from "./options";

/**
 * Eggbeater from the side, sitting in the water. `up` 0..1 stretches the legs, `back` moves them
 * behind the body.
 */
export const eggLegs = (t: number, n = 2, up = 0, back = 0) =>
  two((p, i): [number, number, number] => {
    const w = wave(t, n, p);
    const v = wave(t, n, p + 0.25);
    const m = (a: number, b: number) => a + (b - a) * up;
    const th = m([22, 54][i]! + back + w * 8, [76, 90][i]!);
    const s = m([96, 116][i]! + back * 0.8 + v * 28, [84, 104][i]!);
    return [th, s, m(s - 62, s - 20)];
  });

export const stand = (t: number, o: { x?: number; n?: number } = {}): Pose => {
  const [l1, l2] = eggLegs(t, o.n || 3);
  const s = wave(t, 2) * 9;
  return {
    x: o.x ?? 112,
    y: 88 + wave(t, 4) * 1.4,
    t: -86,
    h: -88,
    l1,
    l2,
    a1: [54 + s, 8 - s],
    a2: [44 - s, 4 + s],
  };
};

export const egg = (t: number, o: Options = {}): Pose => {
  const n = o.fast ? 3 : 2;
  const k = (p: number) => wave(t, n, p);
  const s = wave(t, 1) * 8;
  const far = o.far ?? (o.keep ? 34 : 22);
  // prettier-ignore
  const hi = o.high ? kf(t, [[0,0],[0.25,1],[0.72,1],[0.95,0],[1,0]]) : 0;
  const P: Pose = {
    front: true,
    x: (o.x ?? 120) + (o.move ? wave(t, 1) * far : 0),
    y: 88 + hi * -8 + wave(t, n * 2) * 1.6,
    t: -90 + (o.move ? wave(t, 1, 0.25) * 6 : 0),
    l1: [22 + k(0) * 12, 92 + k(0.25) * 46, 92 + k(0.25) * 46 - 30],
    l2: [158 - k(0.5) * 12, 88 - k(0.75) * 46, 88 - k(0.75) * 46 + 30],
    a1: [34 + s, 8 - s],
    a2: [146 - s, 172 + s],
  };
  if (o.up) {
    P.a1 = [-62 + s * 0.4, -84];
    P.a2 = [-118 - s * 0.4, -96];
  }
  if (o.high) {
    P.a1 = [30 - hi * 98, 4 - hi * 88];
    P.a2 = [150 + hi * 98, 176 + hi * 88];
  }
  if (o.keep && o.move) {
    P.a1 = [24, -24 - s];
    P.a2 = [156, 204 + s];
  }
  if (o.ball) {
    const [cx, cy] = [P.x, P.y - LEN.t - 39];
    P.balls = [[cx, cy]];
    P.a1 = reach(shoulder(P, 15), [cx + 10, cy + 4]);
    P.a2 = reach(shoulder(P, -15), [cx - 10, cy + 4], 1);
  }
  return P;
};

/** Forward and back, seen from the side. */
export const eggside = (t: number, o: Options = {}): Pose => {
  const [l1, l2] = eggLegs(t, 4);
  const s = wave(t, 3) * 9;
  const v = wave(t, 1, 0.25);
  return {
    x: (o.x ?? 108) + wave(t, 1) * (o.far ?? 24),
    y: 88 + wave(t, 4) * 1.4,
    t: -88 - v * 13,
    h: -88 - v * 4,
    l1,
    l2,
    a1: [54 + s, 8 - s],
    a2: [44 - s, 4 + s],
  };
};

/** Hands flat on the wall, the legs drive behind the body. */
export const eggwall = (t: number): Pose => {
  const [l1, l2] = eggLegs(t, 3, 0, 42);
  const P: Pose = {
    x: 134 + wave(t, 1) * 3,
    y: 88 + wave(t, 3) * 1.2,
    t: -68,
    h: -74,
    l1,
    l2,
    a1: [0, 0],
    a2: [0, 0],
  };
  const s = shoulder(P);
  return { ...P, a1: reach(s, [187, 50], -1), a2: reach(s, [187, 43], -1), wall: true };
};

export const jump = (t: number): Pose => {
  // prettier-ignore
  const [op, r, y, lower, hand] = [
    kf(t, [[0,22],[0.26,12],[0.46,80],[0.62,78],[0.84,22],[1,22]]),
    kf(t, [[0,40],[0.26,62],[0.46,-84],[0.62,-84],[0.86,40],[1,40]]),
    kf(t, [[0,88],[0.26,93],[0.46,64],[0.62,64],[0.84,88],[1,88]]),
    kf(t, [[0,146],[0.3,130],[0.48,118],[0.64,120],[0.86,146],[1,146]]),
    kf(t, [[0,170],[0.3,160],[0.48,140],[0.64,146],[0.86,170],[1,170]]),
  ];
  return {
    front: true,
    x: 120,
    y,
    t: -90,
    l1: [op, 90],
    l2: [180 - op, 90],
    a1: [r, r],
    a2: [lower, hand],
  };
};

/** The hands stay low, so the body comes up less far. */
export const jumplow = (t: number): Pose => {
  const P = jump(t);
  const u = Math.max(0, 88 - P.y) / 24;
  const r: [number, number] = [50 + u * 32, 20 + u * 58];
  return { ...P, y: P.y + u * 7, a1: r, a2: [180 - r[0], 180 - r[1]] };
};

/** From the side: one leg in front, one behind, and they snap together. */
export const scissor = (t: number): Pose => {
  // prettier-ignore
  const [o, u, y] = [
    kf(t, [[0,0.35],[0.3,1],[0.46,0],[0.64,0],[0.88,0.35],[1,0.35]]),
    kf(t, [[0,0],[0.3,0],[0.48,1],[0.64,1],[0.88,0],[1,0]]),
    kf(t, [[0,88],[0.3,90],[0.48,64],[0.64,64],[0.88,88],[1,88]]),
  ];
  return {
    x: 116,
    y,
    t: -88 + (1 - u) * 8,
    h: -88,
    l1: [84 - o * 66, 88 - o * 18, 60 - o * 20],
    l2: [92 + o * 30, 98 + o * 62, 86 + o * 70],
    a1: [58 - u * 144, 14 - u * 100],
    a2: [40 + u * 40, 2 + u * 50],
  };
};

/** One side, then the same to the other side. */
const bothSides = (t: number, f: (q: number) => Pose) =>
  t < 0.5 ? f(t * 2) : mirror(f(t * 2 - 1));

export const corner = (t: number): Pose =>
  bothSides(t, (q) => {
    // prettier-ignore
    const u = kf(q, [[0,0],[0.26,0],[0.5,1],[0.66,1],[0.94,0],[1,0]]);
    // prettier-ignore
    const d = kf(q, [[0,0],[0.26,1],[0.46,0],[1,0]]);
    const op = 22 - d * 10 + u * 54;
    const P: Pose = {
      front: true,
      x: 120 + u * 4,
      y: 88 + d * 4 - u * 24,
      t: -90 + u * 24,
      h: -90 + u * 30,
      l1: [op - u * 14, 90 + u * 14],
      l2: [180 - op + u * 30, 90 + u * 34],
      a1: [0, 0],
      a2: [0, 0],
    };
    const A = reach(shoulder(P, 15), [186, 4]);
    return {
      ...P,
      a1: [34 + (A[0] - 34) * u, 8 + (A[1] - 8) * u],
      a2: [146 + (234 - 146) * u, 172 + (266 - 172) * u],
    };
  });

export const lunge = (t: number): Pose =>
  bothSides(t, (q) => {
    // prettier-ignore
    const u = kf(q, [[0,0],[0.24,0],[0.46,1],[0.62,0.9],[0.96,0],[1,0]]);
    // prettier-ignore
    const d = kf(q, [[0,0],[0.24,1],[0.44,0],[1,0]]);
    return {
      front: true,
      x: 120 - d * 10 + u * 34,
      y: 88 + d * 4 - u * 7,
      t: -90 - d * 6 + u * 27,
      l1: [26 - u * 8, 92 + u * 4],
      l2: [154 - u * 36, 88 - d * 22 + u * 34],
      a1: [34 - u * 58, 8 - u * 28],
      a2: [146 + u * 6, 172],
    };
  });

/** The same lunge, with both hands down in the water. */
export const lungelow = (t: number): Pose => ({ ...lunge(t), a1: [50, 20], a2: [130, 160] });
