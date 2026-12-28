// The drills with a ball.
import {
  type Ball,
  handOf,
  at,
  kf,
  mirror,
  type Point,
  type Pose,
  part,
  reach,
  row,
  shoulder,
  wave,
} from "./geom";
import { eggLegs, stand } from "./egg";
import type { Options } from "./options";
import { free } from "./swim";

/** The ball lies at BALL from the hip when it is picked up. */
const BALL: Point = [42, 56];
/** When the ball leaves the hand. */
const OUT = 0.24;
export const onhand = (P: Pose, a = -90): Point => at(handOf(P, P.a1), a, 7);
const under = (P: Pose) => reach(shoulder(P), [P.x + BALL[0], BALL[1] + 7]);
const ballAt = ([x, y]: Point, r?: number, o?: number): Ball => [x, y, r, o];

/** The throwing arm. */
export function thr(t: number, o: Options = {}): Pose {
  const s = o.soft;
  // prettier-ignore
  const up = kf(t, [[0,0],[0.12,0.7],[0.24,1],[0.42,0.1],[0.5,0],[1,0]]) * (s ? 0.6 : 1);
  const [l1, l2] = eggLegs(t, 3, up);
  // prettier-ignore
  const P: Pose = {
    x: o.x ?? 92,
    y: kf(t, [[0,88],[0.12,s ? 80 : 75],[0.24,s ? 78 : 72],[0.36,s ? 80 : 76],[0.52,88],[1,88]]),
    t: kf(t, [[0,-97],[0.12,-103],[0.24,-76],[0.34,-70],[0.52,-80],[0.7,-80],[0.92,-97],[1,-97]]),
    h: -86, l1, l2, a1: [0, 0], a2: [0, 0],
  };
  const g = under({ ...P, y: 88, t: -80 });
  // prettier-ignore
  P.a1 = [
    kf(t, [[0,-156],[0.12,-166],[0.24,-48],[0.33,26],[0.46,60],[0.6,g[0]],[0.7,g[0]],[0.92,-156],[1,-156]]),
    kf(t, [[0,-98],[0.12,-112],[0.24,-40],[0.33,24],[0.46,34],[0.6,g[1]],[0.7,g[1]],[0.92,-98],[1,-98]]),
  ];
  // prettier-ignore
  P.a2 = [
    kf(t, [[0,-4],[0.12,-22],[0.3,54],[0.5,54],[0.9,-4],[1,-4]]),
    kf(t, [[0,-6],[0.12,-24],[0.3,16],[0.5,16],[0.9,-6],[1,-6]]),
  ];
  // prettier-ignore
  const hold = t < OUT ? P.a1[1] : kf(t, [[0.7,-90],[0.92,-98],[1,-98]]);
  const B: Ball[] = [];
  if (t < OUT || t >= 0.68) B.push(ballAt(onhand(P, hold)));
  else if (!o.released) {
    const Q = onhand(thr(OUT, { ...o, released: true }), -40);
    const n = o.net || [221, 38];
    const q = part(t, OUT, s ? 0.44 : 0.35);
    const d = part(t, s ? 0.44 : 0.35, s ? 0.54 : 0.45);
    const f = 1 - part(t, s ? 0.47 : 0.39, s ? 0.54 : 0.45);
    if (f > 0) {
      const x = Q[0] + (n[0] - Q[0]) * q;
      const flight = Q[1] + (n[1] - Q[1]) * q - (s ? 22 : 3) * Math.sin(q * Math.PI);
      B.push([x, flight + (56 - n[1]) * d * (0.5 + 0.5 * d), 9, f]);
    }
  }
  if (t > 0.57 && t < 0.68) B.push([P.x + BALL[0], BALL[1], 9, part(t, 0.57, 0.65)]);
  P.balls = B;
  return P;
}

/** The ball lies on the water. First the hand goes under it, the second time on top of it. */
export const pickup = (T: number): Pose => {
  const top = T >= 0.5;
  const t = (T * 2) % 1;
  const [l1, l2] = eggLegs(T, 6);
  // prettier-ignore
  const P: Pose = {
    x: 102, y: 86, t: kf(t, [[0,-78],[0.3,-78],[0.52,-98],[0.66,-98],[0.84,-78],[1,-78]]),
    h: -84, l1, l2, a1: [0, 0], a2: [0, 0],
  };
  const Q = { ...P, t: -78 };
  const g = top ? reach(shoulder(Q), [P.x + BALL[0], BALL[1] - 7]) : under(Q);
  const k = (i: 0 | 1) => {
    const start = [82, 30][i]!;
    const over = [110, -70][i]!;
    // prettier-ignore
    return kf(t, [
      [0, start], top ? [0.1, over] : [0.12, start], [0.25, g[i]], [0.3, g[i]],
      [0.54, [-154, -96][i]!], [0.64, [-154, -96][i]!], [0.84, g[i]], [0.88, g[i]],
      ...(top ? ([[0.95, over]] as [number, number][]) : []), [1, start],
    ]);
  };
  P.a1 = [k(0), k(1)];
  P.a2 = [98 + wave(T, 4) * 9, 48 - wave(T, 4) * 9];
  // prettier-ignore
  const turned = top ? kf(t, [[0,90],[0.32,90],[0.52,-90],[0.66,-90],[0.82,90],[1,90]]) : -90;
  P.balls = [t > 0.28 && t < 0.86 ? ballAt(onhand(P, turned)) : [P.x + BALL[0], BALL[1]]];
  P.ballBehind = top;
  return P;
};

/** Up, and the ball goes forward and back without leaving the hand. */
export const fake = (t: number): Pose => {
  // prettier-ignore
  const up = kf(t, [[0,0],[0.16,1],[0.84,1],[1,0]]);
  const [l1, l2] = eggLegs(t, 5, up * 0.35);
  // prettier-ignore
  const z = kf(t, [[0,0],[0.18,0],[0.32,1],[0.44,0],[0.52,0],[0.66,1],[0.78,0],[1,0]]);
  const P: Pose = {
    x: 108,
    y: 90 - up * 14,
    t: -98 + z * 18,
    h: -86,
    l1,
    l2,
    a1: [-156 + z * 76, -98 + z * 40],
    a2: [-4 + z * 46, -6 + z * 18],
  };
  P.balls = [ballAt(onhand(P, P.a1[1]))];
  return P;
};

/** Swim with the ball, sit up, shoot. With `home`, swim back too. */
export const drive = (t: number, o: Options = {}): Pose => {
  const swim = (q: number): Pose => ({
    ...free(q * 2, { up: true }),
    x: 88 + q * 14,
    ballBehind: true,
  });
  const shot = (q: number): Pose => ({
    ...thr((0.66 + q * 0.885) % 1, { x: 92, net: [221, 40] }),
    ballBehind: false,
  });
  const home = (q: number): Pose => ({
    ...mirror(free(q * 2, { up: true })),
    x: 148 - q * 8,
    ballBehind: false,
  });
  const L = (o.home ? [0.22, 0.29, 0.57, 0.65, 0.85] : [0.36, 0.45, 0.88]) as number[];
  const [swum, from, to, turned = 0, done = 0] = L;
  const P = row(t, [
    [0, swum!, swim],
    [from!, to!, shot],
    ...(o.home
      ? ([
          [turned, done, home],
          [0.91, 0.95, (q) => ({ ...mirror(stand(q * 0.33, { x: 122 })), ballBehind: false })],
        ] as [number, number, (q: number) => Pose][])
      : []),
  ]);
  const z = o.home ? 0.93 : 0.92;
  if (t <= swum!) P.balls = [[P.x + 80, 57, 8]];
  else if (t < from!) {
    const k = part(t, swum!, from!);
    const a = swim(1).x + 80;
    P.balls = [[a + (92 + BALL[0] - a) * k, 57 + (BALL[1] - 57) * k, 8 + k]];
  } else if (t > z) {
    P.ballBehind = true;
    P.balls = [[168, 57, 8, part(t, z, 0.99)]];
  }
  return P;
};
