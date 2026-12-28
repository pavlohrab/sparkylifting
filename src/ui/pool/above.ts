// Players from above.
import {
  at,
  handOf,
  ink,
  type Item,
  kf,
  type Limb,
  moved,
  oval,
  part,
  type Point,
  type Pose,
  r2,
  RAD,
  scaled,
  shift,
  wave,
} from "./geom";
import { man } from "./man";
import type { Scene } from "./pairs";
import { ball, pool, ripples } from "./scenery";

/** How far the other lane lies. */
const LANE = 150;

/** The arm of a swimmer from above, angles away from the swim direction. */
const toparm = (t: number): [number, number, number, number, number] => {
  const q = ((t % 1) + 1) % 1;
  const times = [0, 0.2, 0.36, 0.5, 0.6, 0.76, 0.9, 1];
  const g = (...v: number[]) =>
    kf(
      q,
      times.map((x, i): [number, number] => [x, v[i]!]),
    );
  return [
    g(4, 16, 58, 140, 158, 106, 42, 4),
    g(2, 10, 96, 172, 174, 46, 10, 2),
    g(1, 0.9, 0.7, 0.8, 1, 1, 1, 1),
    g(1, 0.7, 0.45, 0.8, 1, 1, 1, 1),
    g(1, 0.7, 0.6, 0.6, 0.9, 1, 1, 1),
  ];
};

const above = (x: number, y: number, a: number, t: number, n = 3): Pose => {
  const s = wave(t, n);
  const L = (k: number): Limb => [a + 180 - k * 5, a + 180 - k * 2, a + 180, 0.9 + k * s * 0.1];
  const A = ([u, f, long, fore, o]: ReturnType<typeof toparm>, k: number): Limb => [
    a + u * k,
    a + f * k,
    long,
    fore,
    o,
  ];
  return {
    front: true,
    top: true,
    x,
    y,
    t: a,
    l1: L(1),
    l2: L(-1),
    a1: A(toparm(t), 1),
    a2: A(toparm(t + 0.5), -1),
  };
};

/** One of two who swim beside each other and pass. */
const one = (t: number): Pose => {
  const q = ((t % 1) + 1) % 1;
  const P = above(98 + wave(q, 1) * 5, 0, 0, q * 4);
  // prettier-ignore
  const w = kf(q, [[0,1],[0.06,0.4],[0.12,0],[0.16,0],[0.22,1],[0.36,1],[0.5,0],[0.8,0],[0.88,1],[1,1]]);
  // prettier-ignore
  const u = kf(q, [[0,30],[0.2,14],[0.26,48],[0.34,52],[0.5,40],[0.84,44],[0.94,42],[1,30]]);
  // prettier-ignore
  const f = kf(q, [[0,6],[0.2,2],[0.26,20],[0.34,46],[0.5,40],[0.84,40],[0.94,36],[1,6]]);
  const to = (x: number, goal: number) => x + (goal - x) * w;
  const [a, b, c = 1, d = 1, e = 1] = P.a1;
  P.a1 = [to(a, u), to(b, f), to(c, 1), to(d, 1), to(e, 1)];
  return P;
};
const neg = ([u, f, ...rest]: Limb): Limb => [-u, -f, ...rest];

/** Beside each other, the ball goes from one to the other. */
export const longpass: Scene = (t, mu) => {
  const A = one(t);
  const other = one(t + 0.5);
  const B: Pose = {
    ...other,
    y: LANE,
    a1: neg(other.a2),
    a2: neg(other.a1),
    l1: other.l2,
    l2: other.l1,
    cap: "white",
  };
  const half = t < 0.5;
  const q = half ? t : t - 0.5;
  const held = (x: number): Point => {
    const P = one(x);
    const h = handOf(P, P.a1, 15);
    const e: Point = [h[0] + 4, h[1] + 5];
    // prettier-ignore
    const k = kf(x, [[0,0.5],[0.06,1],[0.16,1],[0.22,0],[0.94,0],[1,0.5]]);
    return [e[0] + (P.x + 82 - e[0]) * k, e[1] - e[1] * k];
  };
  let c: Point;
  let r = 9;
  if (q < 0.27) c = held(q);
  else if (q < 0.44) {
    const k = part(q, 0.27, 0.44);
    const g = held(0.27);
    const e = held(0.94);
    c = [g[0] + (e[0] - g[0]) * k, g[1] + (LANE - e[1] - g[1]) * k];
    r = 9 + 4 * Math.sin(k * Math.PI);
  } else {
    const [x, y] = held(q + 0.5);
    c = [x, LANE - y];
  }
  if (!half) c = [c[0], LANE - c[1]];
  // prettier-ignore
  const drawn = [...ripples(t * 2, [[20,-34],[150,-28],[60,62],[200,82],[40,176],[190,172]], 280), ...man(A, mu), ...man(B, mu), ...ball(c, r)];
  return [null, [pool, ...scaled(drawn, 40, 10.5, 0.66)]];
};

/** The path turns at every marker, four strokes in between. */
export const zigzag: Scene = (t, mu) => {
  const [W, H, X0] = [228, 33, 112];
  const tri = (x: number) => {
    const p = (((x / W) % 1) + 1) % 1;
    return 60 + (p < 0.5 ? -H + p * 4 * H : H * 3 - p * 4 * H);
  };
  const off = (t + 0.25) * W - X0;
  // prettier-ignore
  const a = (Math.atan2(4 * H, W) / RAD) * kf(t, [[0,1],[0.15,1],[0.31,-1],[0.65,-1],[0.81,1],[1,1]]);
  const d = `M${[-1, 0, 1, 2, 3, 4].map((k) => `${(k * W) / 2} ${tri((k * W) / 2)}`).join("L")}`;
  const dash = (Math.hypot(W / 2, 2 * H) * 2) / 18;
  const path = ink(d, { stroke: "white", width: 4, dash: [dash * 0.55, dash * 0.45] }, 0.9);
  const markers = [-1, 0, 1, 2, 3, 4].flatMap((n): Item[] => {
    const x = (n * W) / 2 - off;
    const v = tri(x + off);
    const y = v > 60 ? v + 42 : v - 42;
    const o = Math.max(0, Math.min(1, (x - 8) / 16, (232 - x) / 16));
    return [
      ink(oval(r2(x), r2(y), 6.5), { fill: "board", stroke: "line", width: 1.2 }, o),
      ink(oval(r2(x), r2(y), 2.4), { fill: "white" }, o),
    ];
  });
  const m = at([0, 0], a, -23);
  const swimmer = scaled(man(above(m[0], m[1], a, t * 4 + 0.2), mu), X0, tri(X0 + off), 0.7);
  return [null, [pool, ...moved([path], shift(r2(-off))), ...markers, ...swimmer]];
};
