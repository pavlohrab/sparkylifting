// One swimmer as paths, from back to front.
import type { Muscle } from "../../catalog/types";
import {
  apply,
  at,
  faded,
  ink,
  type Item,
  type Limb,
  LEN,
  type Matrix,
  moved,
  type Paint,
  type Point,
  type Pose,
  put,
  RAD,
  shift,
} from "./geom";
import { F, lens, S, type Shapes, T } from "./muscles";
import { O } from "./outlines";

/** The muscles that a drawing colors. `main` is red. */
export type Worked = Partial<Record<Muscle, "main" | "helping">>;

const HIP = 7.4;
const EDGE: Paint = { stroke: "line", width: 2.3 };
const SIDES =
  "M3.4 5.1C6 5.4 9 5 11 4.3C13.5 3.6 15 3.2 17 3M3.4 -5.1C6 -5.4 9 -5 11 -4.3C13.5 -3.6 15 -3.2 17 -3";
const LINES = {
  F: "M31.5 1.6Q28.6 6 30.4 11Q31.6 13.6 34.5 14.6M31.5 -1.6Q28.6 -6 30.4 -11Q31.6 -13.6 34.5 -14.6M38 0L31.5 0",
  T: "M50 0L10 0M43 5Q35 4.6 33 9.6M43 -5Q35 -4.6 33 -9.6",
};
const DELTS: Muscle[] = ["side-delts", "front-delts", "rear-delts"];

/** `mid` lies between the body and the near arm, such as a board or a ball. */
export function man(P: Pose, worked: Worked, mid: Item[] = []): Item[] {
  const front = !!P.front;
  const D = P.top ? T : front ? F : S;
  const hip: Point = [P.x, P.y];
  const sho = at(hip, P.t, LEN.t);
  const b = P.b ?? 1;
  const v = front ? "F" : "S";

  const colorOf = (m: Muscle | "delts") => {
    const names: Muscle[] =
      m === "delts" ? [...DELTS, ...(front ? (["rotator-cuff"] as const) : [])] : [m];
    if (names.some((name) => worked[name] === "main")) return "red";
    return names.some((name) => worked[name]) ? "orange" : null;
  };
  const one = (d: string | undefined, m: Muscle | "delts", far?: boolean): Item[] => {
    const c = colorOf(m);
    if (!c || !d) return [];
    return [ink(d, { fill: far ? (c === "red" ? "redDark" : "orangeDark") : c })];
  };
  const muscles = (set: Shapes, far?: boolean, not?: Muscle) =>
    (Object.keys(set) as (Muscle | "delts")[]).flatMap((m) =>
      m === not ? [] : one(set[m as Muscle], m, far),
    );
  const fill = (d: string, color: Paint["fill"]) => ink(d, { fill: color });
  const suit = (d: string, color: "suit" | "farSuit") =>
    ink(d, { fill: color, stroke: color, width: 0.7 });
  const from = (p: Point, off: number, d = 0) =>
    front ? at(at(p, P.t + 90, off), P.t + 180, d) : p;

  const leg = (L: Limb, far: boolean, s: number, y: number) => {
    const long = L[3] ?? 1;
    const h = from(hip, HIP * s);
    const knee = at(h, L[0], LEN.th * (front ? long : 1));
    const ankle = at(knee, L[1], LEN.sh * long);
    const k = far ? "far" : "skin";
    const t1 = put(h, L[0], y, front ? long : 1);
    const t2 = put(knee, L[1], y, long);
    const t3 = put(ankle, L[2] ?? L[1], y);
    const onThigh = front
      ? muscles(D.th, far, P.top ? undefined : "adductors")
      : far
        ? muscles(D.th, far)
        : [...muscles(D.th, far, "adductors"), ...one(D.rim, "adductors", far)];
    return {
      ink: [
        ...moved([ink(O[`ft${v}`], EDGE)], t3),
        ...moved([ink(O[`sh${v}`], EDGE)], t2),
        ...moved([ink(O[`th${v}`], EDGE)], t1),
      ],
      fill: [
        ...moved([fill(O[`ft${v}`], k)], t3),
        ...moved([fill(O[`sh${v}`], k), ...muscles(D.sh, far)], t2),
        ...moved(
          [fill(O[`th${v}`], k), suit(O[`suitT${v}`], far ? "farSuit" : "suit"), ...onThigh],
          t1,
        ),
      ],
      groin: !front || P.top ? [] : moved(one(D.th.adductors, "adductors", far), t1),
    };
  };

  const arm = (A: Limb, far: boolean, s: number) => {
    const p = from(sho, 15 * s, 2.5);
    const elbow = at(p, A[0], LEN.u * (A[2] ?? 1));
    const k = far ? "far" : "skin";
    const r = Math.max(-1, Math.min(1, Math.sin((A[1] - A[0]) * RAD) * 1.8));
    const t1 = put(p, A[0], front ? s : 1, A[2] ?? 1);
    const t2 = put(elbow, A[1], front ? s : 1, A[3] ?? 1);
    const thumb = front ? s : (b < 0 ? -1 : 1) * Math.max(0.3, Math.abs(b));
    const t3 = put(elbow, A[1], thumb, A[3] ?? 1);
    const upper = front
      ? muscles(D.up, far)
      : [
          ...moved(one(lens, "biceps", far), shift(0, r * 1.9)),
          ...moved(one(lens, "triceps", far), shift(0, r * -1.9)),
          ...one((D.up as { delts?: string }).delts, "delts", far),
        ];
    // The hand and the forearm lie over the upper arm, so a folded arm keeps its hand.
    return {
      cap: moved([ink(O.up, EDGE)], t1),
      low: moved([ink(O.fo, EDGE)], t2),
      fill: [
        ...moved([fill(O.up, k), ...upper], t1),
        ...moved([ink(O.hand, EDGE), fill(O.hand, k)], t3),
        ...moved(
          [fill(O.fo, k), ...muscles(D.fo, far), ink(SIDES, { stroke: "line", width: 1.15 })],
          t2,
        ),
      ],
    };
  };

  const ha = P.h ?? P.t;
  const hd = at(sho, ha, 14.5);
  const n0 = at(sho, P.t, -1);
  const nt = put(
    n0,
    Math.atan2(hd[1] - n0[1], hd[0] - n0[0]) / RAD,
    1,
    Math.hypot(hd[0] - n0[0], hd[1] - n0[1]),
  );
  const neck = (w: number, color: "line" | "skin") =>
    ink(apply(`M0 ${-w / 2}L1 ${-w / 2}L1 ${w / 2}L0 ${w / 2}Z`, nt), { fill: color });
  const width = front ? 8.6 : 8;
  const neckI = neck(width + 2.3, "line");
  const neckF = neck(width, "skin");
  const head = (y: number) =>
    moved(
      [
        ink(O[`head${v}`], EDGE),
        fill(O[`head${v}`], "skin"),
        ink(P.top ? O.capT : O[`cap${v}`], {
          fill: P.cap ?? "cap",
          stroke: "line",
          width: 0.8,
        }),
      ],
      put(hd, ha + (front ? (P.look ?? 0) : 0), y),
    );
  const a1 = arm(P.a1, false, 1);
  const a2 = arm(P.a2, !front, -1);
  const show = (A: Limb, items: Item[]) => (A[4] === undefined ? items : faded(items, A[4]));

  if (front) {
    const l1 = leg(P.l1, false, 1, 1);
    const l2 = leg(P.l2, false, -1, -1);
    const tt: Matrix = put(hip, P.t);
    const line = ink(LINES[P.top ? "T" : "F"], { stroke: "line", width: 0.7, soft: 0.45 });
    const trunk = moved(
      [
        fill(O.torsoF, "skin"),
        ...muscles(D.torso),
        line,
        suit(O.suitF, "suit"),
        ...one(D.glutes, "glutes"),
      ],
      tt,
    );
    const h = head(1);
    return [
      neckI,
      ...l2.ink,
      ...l1.ink,
      ...moved([ink(O.torsoF, EDGE)], tt),
      ...show(P.a2, a2.cap),
      ...show(P.a1, a1.cap),
      neckF,
      ...l2.fill,
      ...l1.fill,
      ...trunk,
      ...l2.groin,
      ...l1.groin,
      ...(P.top ? [] : h),
      ...mid,
      ...show(P.a2, [...a2.low, ...a2.fill]),
      ...show(P.a1, [...a1.low, ...a1.fill]),
      ...(P.top ? h : []),
    ];
  }
  // y is 1 or -1: which side the back is on.
  const body = (y: number) => {
    const l1 = leg(P.l1, false, 1, y);
    const l2 = leg(P.l2, true, -1, y);
    const tt = put(hip, P.t, y);
    return [
      ...l2.ink,
      ...l2.fill,
      neckI,
      ...moved([ink(O.torsoS, EDGE)], tt),
      ...l1.ink,
      neckF,
      ...moved([fill(O.torsoS, "skin"), suit(O.suitS, "suit"), ...muscles(S.torso)], tt),
      ...l1.fill,
      ...moved(one(S.glutes, "glutes"), tt),
      ...head(y),
    ];
  };
  // While the swimmer turns over, the new side comes up over the old one.
  return [
    ...show(P.a2, [...a2.low, ...a2.cap, ...a2.fill]),
    ...(Math.abs(b) > 0.99 ? body(b < 0 ? -1 : 1) : [...body(1), ...faded(body(-1), (1 - b) / 2)]),
    ...mid,
    ...show(P.a1, [...a1.low, ...a1.cap, ...a1.fill]),
  ];
}
