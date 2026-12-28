/** Elliptical (topic 2). */
import type { Ramp, Session, SessionExtra, Step, StepKind, Who } from "../types";
import { ELLIP, NEEDS, STEP, type Title } from "../words";
import { rep, session, st } from "./kit";

type More = Parameters<typeof st>[4];

export const el = (
  min: number,
  effort: number,
  name: string,
  kind: StepKind,
  lvl: number | null,
  spm: number,
  x?: More,
) => st(min, effort, name, kind, { lvl, spm, ...x });
export const ew = (m: number, x?: More) => el(m, 1, STEP.warmUp, "warm", -20, 110, x);
export const ec = (m: number, x?: More) => el(m, 1, STEP.coolDown, "cool", -20, 110, x);
export const ee = (m: number, x?: More) => el(m, 2, STEP.easy, "easy", -10, 120, x);
const es = (m: number) => el(m, 3, STEP.steady, "work", 0, 120);
const ramp = (r: Ramp) => ({ ramp: r });
const low = ramp("low");
const mid = ramp("mid");
const high = ramp("high");

const list: Session[] = [];
const ell = (id: string, name: Title, who: Who, steps: Step[], x?: SessionExtra) =>
  list.push(session(id, "ellip", name, who, steps, x));
const needs = (text: string) => ({ needs: { text } });

ell("ellip-first10", ELLIP.first10!, "beginner", [
  el(2, 1, STEP.getUsed, "warm", -20, 110),
  ...rep(2, () => [ee(3), el(1, 1, STEP.veryEasy, "easy", -20, 110)]),
]);
ell(
  "ellip-find",
  ELLIP.find!,
  "beginner",
  [
    ew(3),
    ...[10, 20, 30, 40, 50, 60].map((p, i) =>
      el(2, i < 2 ? 1 : i < 4 ? 2 : 3, STEP.stage(i + 1), "work", null, 120, { pct: p }),
    ),
    ec(5),
  ],
  { test: true },
);
for (const n of [12, 15, 20, 25, 30, 35, 40, 45])
  ell("ellip-easy" + n, ELLIP.easy!, "beginner", [ew(3), ee(n - 5), ec(2)]);
ell(
  "ellip-surges",
  ELLIP.surges!,
  "some",
  [ew(2), ...rep(4, () => [el(0.5, 4, STEP.fastFeet, "work", -10, 145), ee(1)]), ec(2)],
  needs(NEEDS.fourWeeks),
);
ell(
  "ellip-twohills",
  ELLIP.twohills!,
  "beginner",
  [
    ew(4, low),
    ...rep(2, () => [
      el(2, 3, STEP.up, "work", 0, 120, mid),
      el(1, 3, STEP.top, "work", 5, 120, high),
      ee(3, low),
    ]),
    ec(4, low),
  ],
  { hill: true },
);
ell(
  "ellip-forwardback",
  ELLIP.forwardback!,
  "some",
  [
    ew(4),
    ...rep(4, () => [
      el(2, 2, STEP.forward, "work", -10, 120),
      el(1, 2, STEP.backward, "work", -10, 100, { back: true }),
    ]),
    ec(4),
  ],
  needs(NEEDS.turnsBackward),
);
ell(
  "ellip-sixhard",
  ELLIP.sixhard!,
  "some",
  [ew(4), ...rep(6, () => [el(1, 4, STEP.hard, "work", 10, 120), ee(1)]), ec(4)],
  needs(NEEDS.easy20),
);
ell("ellip-arms", ELLIP.arms!, "beginner", [
  ew(3),
  ...rep(3, () => [
    el(2, 3, STEP.handles, "work", -10, 120, { arms: true }),
    el(2, 2, STEP.fixedBars, "easy", -10, 120),
  ]),
  el(2, 2, STEP.handsFree, "easy", -10, 120),
  ec(3),
]);
ell("ellip-steady30", ELLIP.steady30!, "some", [ew(4), es(22), ec(4)], needs(NEEDS.easy30));
ell(
  "ellip-rolling",
  ELLIP.rolling!,
  "some",
  [ew(4, low), ...rep(5, () => [el(2, 3, STEP.up, "work", 0, 120, mid), ee(2, low)]), ec(6, low)],
  { hill: true },
);
ell(
  "ellip-climb",
  ELLIP.climb!,
  "some",
  [
    ew(5, low),
    el(5, 2, STEP.footOfClimb, "work", -5, 120, low),
    el(5, 3, STEP.middle, "work", 0, 120, mid),
    el(5, 3, STEP.steeper, "work", 5, 120, high),
    el(3, 4, STEP.summit, "work", 10, 120, high),
    ee(3, low),
    ec(4, low),
  ],
  { hill: true, ...needs(NEEDS.steady30) },
);
ell(
  "ellip-fourbythree",
  ELLIP.fourbythree!,
  "fit",
  [ew(6), ...rep(4, () => [el(3, 4, STEP.hard, "work", 10, 120), ee(2)]), ec(4)],
  needs(NEEDS.min30),
);
ell(
  "ellip-mountains",
  ELLIP.mountains!,
  "fit",
  [
    ew(5, low),
    el(6, 3, STEP.firstMountain, "work", 0, 120, mid),
    ee(4, low),
    el(5, 3, STEP.secondLower, "work", 0, 120, mid),
    el(3, 4, STEP.secondTop, "work", 10, 120, high),
    ee(5, low),
    el(6, 3, STEP.thirdMountain, "work", 5, 120, high),
    ee(5, low),
    ec(6, low),
  ],
  { hill: true, ...needs(NEEDS.mountains) },
);
const hl = (effort: number, name: string, lvl: number, x: More) =>
  el(2, effort, name, "work", lvl, 120, x);
ell(
  "ellip-stairs",
  ELLIP.stairs!,
  "some",
  [
    ew(3, low),
    hl(2, STEP.up, -10, low),
    hl(2, STEP.up, -5, low),
    hl(3, STEP.up, 0, mid),
    hl(3, STEP.top, 5, high),
    hl(3, STEP.down, 0, mid),
    hl(2, STEP.down, -5, low),
    hl(2, STEP.downAndEasy, -10, low),
    ec(3, low),
  ],
  { hill: true, ...needs(NEEDS.twoHills) },
);
ell("ellip-threes", ELLIP.threes!, "some", [ew(4), ...rep(3, () => [es(3), ee(3)]), ec(3)]);
ell("ellip-sevens", ELLIP.sevens!, "some", [ew(4), ...rep(2, () => [es(7), ee(2)]), ec(3)]);

export const ellipSessions: readonly Session[] = list;
