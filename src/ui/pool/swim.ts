// How the body moves in the strokes and drills of swimming.
import { at, kf, loop, type Pose, part, reach, shoulder, two, wave } from "./geom";
import type { Options } from "./options";

const flutter = (t: number, n = 3, s = 6, base = 174, k = 7) =>
  two((p): [number, number] => [
    base + wave(t, n, p) * s,
    base + k + wave(t, n, p - 0.12) * s * 1.7,
  ]);

/** The angles of an arm from the two tables of its upper and lower part. */
const stroke =
  (upper: [number, number][], lower: [number, number][]) =>
  (t: number): [number, number] => [kf(loop(t), upper), kf(loop(t), lower)];
// prettier-ignore
const swing = stroke(
  [[0,0],[0.18,42],[0.34,92],[0.5,152],[0.62,205],[0.76,268],[0.9,330],[1,360]],
  [[0,4],[0.18,84],[0.34,104],[0.5,166],[0.62,212],[0.76,284],[0.9,342],[1,364]],
);
// Freestyle: high elbow over the water, the hand hangs down.
// prettier-ignore
const crawl = stroke(
  [[0,0],[0.18,40],[0.34,86],[0.5,152],[0.6,192],[0.76,252],[0.9,322],[1,360]],
  [[0,4],[0.18,84],[0.34,118],[0.5,166],[0.6,204],[0.68,140],[0.76,72],[0.9,38],[1,4]],
);
// Backstroke: straight arm over the water, bent under it.
// prettier-ignore
const backarm = stroke(
  [[0,0],[0.16,38],[0.32,96],[0.48,162],[0.58,190],[0.78,270],[1,360]],
  [[0,0],[0.16,20],[0.32,54],[0.48,160],[0.58,190],[0.78,272],[1,360]],
);

export const free = (t: number, o: Options = {}): Pose => {
  const [l1, l2] = o.buoy || o.still ? two((): [number, number] => [180, 184]) : flutter(t);
  const d: Pose = {
    x: 112,
    y: o.up ? 68 : 65,
    t: o.up ? -9 : -3,
    h: o.up ? -34 : -2,
    l1,
    l2,
    a1: crawl(t),
    a2: o.single ? [2, 4] : crawl(t + (o.catch ? 0 : 0.5)),
  };
  if (o.catch) {
    d.a1 = t < 0.5 ? crawl(t * 2) : [0, 4];
    d.a2 = t >= 0.5 ? crawl((t - 0.5) * 2) : [0, 4];
  }
  return d;
};

export const back = (t: number): Pose => {
  const [l1, l2] = flutter(t, 3, 7, 176, -8);
  return { x: 112, y: 66, t: -2, h: -6, b: -1, l1, l2, a1: backarm(t), a2: backarm(t + 0.5) };
};

export const backkick = (t: number): Pose => ({ ...back(t), a1: [177, 181], a2: [180, 184] });

/** Half sitting on the back, eggbeater legs, looking ahead. */
export const backegg = (t: number): Pose => {
  const [l1, l2] = two((p): [number, number, number] => {
    const s = 122 - wave(t, 3, p + 0.25) * 30;
    return [186 + wave(t, 3, p) * 10, s, s + 50];
  });
  return { x: 106, y: 82, t: -27, h: -52, b: -1, l1, l2, a1: backarm(t), a2: backarm(t + 0.5) };
};

export const breast = (t: number): Pose => {
  // prettier-ignore
  const [u, f, th, sh, y, a] = [
    kf(t, [[0,0],[0.18,48],[0.34,70],[0.45,20],[0.55,0],[1,0]]),
    kf(t, [[0,0],[0.18,96],[0.34,-20],[0.45,0],[1,0]]),
    kf(t, [[0,177],[0.3,175],[0.48,122],[0.62,168],[0.72,177],[1,177]]),
    kf(t, [[0,177],[0.3,184],[0.48,226],[0.62,192],[0.72,177],[1,177]]),
    kf(t, [[0,68],[0.34,62],[0.55,69],[1,68]]),
    kf(t, [[0,0],[0.34,-22],[0.55,2],[1,0]]),
  ];
  const k = 40 * part(168 - th, 0, 20);
  return {
    x: 112,
    y,
    t: a,
    h: a - 6,
    a1: [u, f],
    a2: [u - 6, f - 6],
    l1: [th, sh, sh + k],
    l2: [th - 6, sh - 4, sh - 4 + k],
  };
};

/** Two kicks for one stroke: the knees bend first, then the feet whip down. */
export const fly = (t: number): Pose => {
  const a = swing(t);
  const w = wave(t, 2);
  const c = wave(t, 2, 0.25);
  const k = 10 - 9 * c;
  return {
    x: 112,
    y: 68 + c * 4,
    // prettier-ignore
    t: kf(t, [[0,6],[0.4,-14],[0.7,-8],[1,6]]),
    // prettier-ignore
    h: kf(t, [[0,8],[0.45,-28],[0.75,2],[1,8]]),
    a1: a,
    a2: [a[0] - 8, a[1] - 8],
    l1: [171 + w * 7, 171 + w * 7 + k],
    l2: [174 + w * 7, 174 + w * 7 + k],
  };
};

export const flykick = (t: number): Pose => {
  const w = wave(t, 2, 0.25);
  return {
    ...fly(t),
    y: 71 - w * 2,
    t: -1 + w * 2.5,
    h: 1 + w * 2,
    a1: [178, 180],
    a2: [182, 184],
  };
};

export const kick = (t: number): Pose => {
  const [l1, l2] = flutter(t, 3, 7, 173, 8);
  const P: Pose = { x: 74, y: 66, t: -5, h: -30, l1, l2, a1: [0, 0], a2: [0, 0] };
  const s = shoulder(P);
  return { ...P, a1: reach(s, [159, 52]), a2: reach(s, [163, 51]), board: true };
};

/** The arms on the board, the legs of breaststroke. */
export const breastkick = (t: number): Pose => {
  const { l1, l2 } = breast(t);
  return { ...kick(t), l1, l2 };
};

/** The board becomes the wall. */
export const wallkick = (t: number): Pose => {
  const [l1, l2] = flutter(t, 3, 7, 173, 8);
  const P: Pose = { x: 103, y: 66, t: -5, h: -30, l1, l2, a1: [0, 0], a2: [0, 0] };
  const s = shoulder(P);
  return { ...P, a1: reach(s, [188, 54]), a2: reach(s, [188, 49]), wall: true };
};

/**
 * On the side: the chest to us, the lower arm in front, the face down. The legs kick to us and
 * away, so they also get shorter.
 */
export const side = (t: number): Pose => {
  const k = wave(t, 3);
  const l = (d: number, q: number): [number, number, number, number] => [
    180 - d,
    180 - d + q * 7,
    180 - d + q * 7,
    0.9 + q * 0.1,
  ];
  return {
    front: true,
    look: -30,
    x: 106,
    y: 72,
    t: -2,
    h: 2,
    l1: l(k * 7, k),
    l2: l(-k * 7, -k),
    a1: [2, 0],
    a2: [177, 181],
  };
};

export const scull = (t: number): Pose => {
  const s = wave(t, 2) * 16;
  return {
    x: 112,
    y: 66,
    t: -2,
    h: -16,
    l1: [180, 182],
    l2: [178, 182],
    a1: [14, 24 + s],
    a2: [8, 18 - s],
  };
};

/** Where the knee of the first leg is, for a pull buoy. */
export const knee = (P: Pose) => at([P.x, P.y], P.l1[0], 17);
