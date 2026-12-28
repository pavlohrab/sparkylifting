// Parts that change from one movement into another.
import {
  kf,
  mirror,
  mix,
  part,
  type Pose,
  reach,
  row,
  shoulder,
  soft,
  type Step,
  turn1,
  wave,
} from "./geom";
import { back, breast, fly, flykick, free } from "./swim";
import { stand } from "./egg";
import type { Options } from "./options";

const STROKES = { fly, flykick, back, breast, free };

/** The medley goes from one stroke into the next without a jump. */
export const medley = (t: number, o: Options = {}) =>
  row(
    t,
    (o.l || ["fly", "back", "breast", "free"]).map((k, i): Step => [
      i / 4,
      i / 4 + 0.215,
      (q) => STROKES[k](q),
    ]),
  );

export const roll = (t: number) =>
  row(t, [
    [0, 0.4, (q) => free(q * 3)],
    [0.5, 0.9, (q) => back(q * 3)],
  ]);

export const stopgo = (t: number) =>
  row(t, [
    [0, 0.42, (q) => ({ ...free(q * 2, { up: true }), x: 100 + q * 12 })],
    [0.54, 0.88, (q) => stand(q, { x: 112 })],
  ]);

/** There, stop, turn, and back. */
export const turn = (t: number) => {
  const there: Step[] = [
    [0, 0.27, (q) => ({ ...free(q * 2, { up: true }), x: 96 + q * 18 })],
    [0.35, 0.42, (q) => stand(q * 0.33, { x: 118, n: 3 })],
  ];
  const home = there.map(([a, b, f]): Step => [a + 0.5, b + 0.5, (q) => mirror(f(q))]);
  return row(t, [...there, ...home]);
};

const wake = (q: number, from: number) => part(q, 0, from) * (1 - part(q, 1 - from, 1));

/** From a float, then one hard kick and fast strokes. */
export const sprint = (t: number) => {
  const float = (q: number): Pose => ({
    x: 94,
    y: 78,
    t: -24,
    h: -50,
    l1: [138 + wave(q, 1) * 8, 176 + wave(q, 1, 0.25) * 16],
    l2: [122 - wave(q, 1) * 8, 168 - wave(q, 1, 0.25) * 16],
    a1: [40 + wave(q, 2) * 10, 16 - wave(q, 2) * 10],
    a2: [34 - wave(q, 2) * 10, 10 + wave(q, 2) * 10],
  });
  return row(t, [
    [0, 0.2, float],
    [0.3, 0.92, (q) => ({ ...free(q * 4, { up: true }), x: 104 + q * 14, wake: wake(q, 0.1) })],
  ]);
};

/** Head up, five strokes on the back, then faster with the head up. */
export const headback = (t: number) =>
  row(t, [
    [0, 0.24, (q) => free(q * 2, { up: true })],
    [0.32, 0.6, (q) => back(q * 2.5)],
    [0.68, 1, (q) => ({ ...free(0.5 + q * 3.5, { up: true }), wake: wake(q, 0.12) })],
  ]);

/**
 * Two lengths in one loop. The picture follows the swimmer: cam is how far the pool has moved
 * past, `far` is a whole length. The swimmer sits up facing the wall, turns, swims away and comes
 * to the other wall. The second length is the first one in a mirror.
 */
export const lengths = (t: number, o: Options = {}): Pose => {
  const q = (t * 2) % 1;
  const [a, a2, b, c, d] = o.at!;
  const [X, k, far, n, fast] = [138, o.sit!, o.far!, o.n!, o.fast as number];
  const sit = (p: number) => stand(p, { x: X });
  const swim = (p: number): Pose => ({
    ...free(Math.ceil(n) - n * (1 - p) * (1 - p * fast), { up: true }),
    x: 112 + p * 8,
    wake: part(p, 0, 0.08) * (1 - part(p, 0.35, 0.6)),
  });
  const go = part(q, (a + a2) / 2, d);
  const cam = far * go * go * (3 - 2 * go);
  const left = far - cam;
  // The hand in front reaches the wall, stays there while the body comes up, and lets go.
  const come = (p: number) => {
    const P = mix(swim(1), sit(-(1 - d) * k), soft(p));
    const h: [number, number] = [
      184 + left,
      kf(p, [
        [0, 60],
        [0.5, 50],
        [1, 56],
      ]),
    ];
    const A = reach(shoulder(P), h);
    const w = soft(part(p, 0, 0.2)) * (1 - soft(part(p, 0.6, 1)));
    P.wake = 0;
    P.a1 = [P.a1[0] + turn1(A[0] - P.a1[0]) * w, P.a1[1] + turn1(A[1] - P.a1[1]) * w];
    return P;
  };
  const P = row(q, [
    [0, a, (p) => sit(p * a * k)],
    [
      a,
      a2,
      (p) => {
        const Q = mix(sit(a * k), mirror(sit(a * k)), soft(p));
        Q.b = 1 - 2 * part(p, 0.3, 0.7);
        Q.y -= 9 * Math.sin(p * Math.PI);
        return Q;
      },
    ],
    [b, c, (p) => mirror(swim(p))],
    [c, d, (p) => mirror(come(p))],
    [d, 1, (p) => mirror(sit((p - 1) * (1 - d) * k))],
  ]);
  const edges = [190 + cam, 50 - left];
  const z = (((t - o.swap!) % 1) + 1) % 1;
  const sign = part(z, 0, 0.03) * (1 - part(z, 0.5, 0.53));
  return t < 0.5
    ? { ...P, edges, cam, sign }
    : { ...mirror(P), edges: [240 - edges[1]!, 240 - edges[0]!], cam: left, sign };
};
