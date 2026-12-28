// Two players, seen from the side. A scene draws what is behind the water and what is in it.
import { type Item, type Point, type Pose, kf, mirror, part, reach, shoulder, wave } from "./geom";
import { onhand } from "./ball";
import { eggLegs } from "./egg";
import { man, type Worked } from "./man";
import { ball, sideGoal } from "./scenery";

export type Scene = (t: number, worked: Worked) => [behind: Item[] | null, front: Item[]];

const CATCH = 0.4;
/** Both arms reach for points beside the other one. */
const grip = (
  s: Point,
  to: Point,
  near: Point,
  far: Point,
  bend?: number,
): [Pose["a1"], Pose["a2"]] => [
  reach(s, [to[0] + near[0], to[1] + near[1]], bend),
  reach(s, [to[0] + far[0], to[1] + far[1]], bend),
];

export const press: Scene = (t, mu) => {
  const p = wave(t, 1) * 7;
  const f = (x: number, d: number): Pose => {
    const [l1, l2] = eggLegs(t + d, 3, 0, 52);
    return { x, y: 88 + wave(t, 3, d) * 1.4, t: -74, h: -82, l1, l2, a1: [0, 0], a2: [0, 0] };
  };
  const a = f(88 + p, 0);
  const b = mirror(f(90 - p, 0.3));
  const A = shoulder(a);
  const B = shoulder(b);
  b.cap = "white";
  [b.a1, b.a2] = grip(B, A, [3, 7], [1, 2], 1);
  [a.a1, a.a2] = grip(A, B, [-3, 7], [-1, 2]);
  return [[], [...man(b, mu), ...man(a, mu)]];
};

/** The one in front sits against the other with the hips, both look away from the goal. */
export const post: Scene = (t, mu) => {
  const p = wave(t, 1) * 8;
  const g = eggLegs(t, 3, 0, -6);
  const h = eggLegs(t + 0.3, 3, 0, 58);
  const s = wave(t, 2) * 7;
  const a = mirror({
    x: 122 - p,
    y: 88 + wave(t, 3) * 1.3,
    t: -103,
    h: -90,
    l1: g[0],
    l2: g[1],
    a1: [30 + s, -8],
    a2: [10 - s, -20],
  });
  const b = mirror({
    x: 94 - p,
    y: 86,
    t: -82,
    h: -84,
    l1: h[0],
    l2: h[1],
    a1: [0, 0],
    a2: [0, 0],
  });
  const S = shoulder(a);
  const B = shoulder(b);
  b.cap = "white";
  b.a1 = reach(B, [S[0] + 8, S[1] + 20], 1);
  b.a2 = reach(B, [S[0] + 4, S[1] + 6], 1);
  return [sideGoal, [...man(b, mu), ...man(a, mu)]];
};

export const oneone: Scene = (t, mu) => {
  // prettier-ignore
  const z = kf(t, [[0,0],[0.22,1],[0.42,0],[0.6,0],[0.78,1],[1,0]]);
  const p = wave(t, 1) * 5;
  const g = eggLegs(t, 4);
  const h = eggLegs(t + 0.2, 4, 0, 18);
  const a: Pose = {
    x: 70 + p,
    y: 84 - z * 5,
    t: -97 + z * 12,
    h: -86,
    l1: g[0],
    l2: g[1],
    a1: [-156 + z * 50, -98 + z * 24],
    a2: [8 + z * 8, -4],
  };
  const b = mirror({
    x: 82 - p * 1.4,
    y: 85 - z * 7,
    t: -82 + z * 3,
    h: -88,
    l1: h[0],
    l2: h[1],
    a1: [-74 + z * 10, -84 + z * 22],
    a2: [42, 4 + wave(t, 2) * 10],
  });
  b.cap = "white";
  return [[], [...man(b, mu), ...man(a, mu), ...ball(onhand(a, a.a1[1]))]];
};

/** One passer. The other one is the same half a loop later. */
const passer = (t: number): Pose => {
  // prettier-ignore
  const up = kf(t, [[0,0.2],[0.18,0.8],[0.34,0],[0.74,0],[0.9,0.5],[1,0.2]]) * 0.6;
  const [l1, l2] = eggLegs(t, 4, up);
  // prettier-ignore
  return {
    x: 49, y: 88 - up * 13,
    t: kf(t, [[0,-99],[0.06,-101],[0.18,-77],[0.28,-74],[0.5,-86],[0.8,-84],[0.9,-88],[1,-99]]),
    h: -86, l1, l2,
    a1: [
      kf(t, [[0,-154],[0.06,-162],[0.18,-48],[0.27,22],[0.44,40],[0.74,-44],[0.9,-62],[1,-154]]),
      kf(t, [[0,-98],[0.06,-108],[0.18,-40],[0.27,22],[0.44,14],[0.74,-58],[0.9,-76],[1,-98]]),
    ],
    a2: [
      kf(t, [[0,-4],[0.18,50],[0.5,50],[0.9,-2],[1,-4]]),
      kf(t, [[0,-6],[0.18,12],[0.5,12],[0.9,-6],[1,-6]]),
    ],
  };
};

export const pass: Scene = (t, mu) => {
  const f = (q: number) => passer(((q % 1) + 1) % 1);
  const hand = (q: number): Point => {
    const P = f(q);
    return onhand(P, P.a1[1]);
  };
  const a = f(t);
  const b = mirror(f(t + 0.5));
  const half = t < 0.5;
  const q = half ? t : t - 0.5;
  const G = hand(0.18);
  const C = hand(0.9);
  const R: Point = [240 - C[0], C[1]];
  b.cap = "white";
  let c: Point;
  if (q < 0.18) c = hand(q);
  else if (q < CATCH) {
    const k = part(q, 0.18, CATCH);
    c = [G[0] + (R[0] - G[0]) * k, G[1] + (R[1] - G[1]) * k - 16 * Math.sin(k * Math.PI)];
  } else {
    const h = hand(q + 0.5);
    c = [240 - h[0], h[1]];
  }
  if (!half) c = [240 - c[0], c[1]];
  return [[], [...man(b, mu), ...man(a, mu), ...ball(c)]];
};
