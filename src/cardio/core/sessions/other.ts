/** Bike (12-bike.md) and stair climber (13-other-cardio.md). */
import type { Gate, Session, SessionExtra, Step, StepKind, Who } from "../types";
import { BIKE, CLIMB, NEEDS, STEP, type Title } from "../words";
import { between, rep, session, st } from "./kit";

const list: Session[] = [];
const add = (
  id: string,
  machine: "bike" | "climb",
  name: Title,
  who: Who,
  steps: Step[],
  x?: SessionExtra,
) => list.push(session(id, machine, name, who, steps, x));
/* gate is what CR.met reads: easy (minutes), one (minutes in one go), rides, after [ids] each times */
const after = (text: string, gate: Gate) => ({ needs: { text, gate } });

export const bk = (
  min: number,
  effort: number,
  name: string,
  kind: StepKind,
  lvl: number | null,
  rpm: number,
  x?: Parameters<typeof st>[4],
) => st(min, effort, name, kind, { lvl, rpm, ...x });
export const bw = (m: number) => bk(m, 1, STEP.warmUp, "warm", -20, 65);
export const bc = (m: number) => bk(m, 1, STEP.coolDown, "cool", -20, 65);
export const be = (m: number, k: StepKind = "easy") => bk(m, 2, STEP.easy, k, -10, 70);
const bs = (m: number, k: StepKind = "work") => bk(m, 3, STEP.steady, k, 0, 70);
const bh = (m: number) => bk(m, 3, STEP.up, "work", 5, 60);
const b4 = (m: number) => bk(m, 4, STEP.hard, "work", 10, 75);
const stage = (p: number, i: number, e: number) =>
  bk(2, e, STEP.stage(i + 1), "work", null, 70, { pct: p });
const bike = (id: string, name: Title, who: Who, steps: Step[], x?: SessionExtra) =>
  add("bike-" + id, "bike", name, who, steps, x);

bike(
  "first",
  BIKE.first!,
  "beginner",
  [bw(3), ...[10, 20, 30, 40].map((p, i) => stage(p, i, i < 3 ? 2 : 3)), be(2), bc(2)],
  { test: true },
);
bike(
  "find",
  BIKE.find!,
  "beginner",
  [bw(3), ...[10, 20, 30, 40, 50, 60].map((p, i) => stage(p, i, i < 2 ? 1 : i < 4 ? 2 : 3)), bc(5)],
  { test: true },
);
for (const n of [10, 12, 15, 20, 25, 30, 35, 40, 45])
  bike("easy" + n, BIKE.easy!, "beginner", [bw(3), be(n - 5), bc(2)]);
bike(
  "twohills",
  BIKE.twohills!,
  "beginner",
  [bw(4), ...rep(2, () => [bs(2), bh(1), be(3)]), bc(4)],
  {
    hill: true,
    ...after(NEEDS.easy20, { easy: 20 }),
  },
);
bike(
  "quickfeet",
  BIKE.quickfeet!,
  "beginner",
  [bw(4), ...rep(6, () => [bk(0.5, 3, STEP.quickFeet, "work", -10, 90), be(1.5)]), bc(4)],
  after(NEEDS.easy20, { easy: 20 }),
);
bike(
  "threes",
  BIKE.threes!,
  "some",
  [bw(4), ...rep(3, () => [bs(3), be(3)]), bc(3)],
  after(NEEDS.easy20, { easy: 20 }),
);
bike(
  "sevens",
  BIKE.sevens!,
  "some",
  [bw(4), ...rep(2, () => [bs(7), be(2)]), bc(3)],
  after(NEEDS.afterThrees, { after: ["bike-threes"] }),
);
bike("steady30", BIKE.steady30!, "some", [bw(4), bs(22), bc(4)], after(NEEDS.easy30, { easy: 30 }));
bike("rolling", BIKE.rolling!, "some", [bw(4), ...rep(5, () => [bh(2), be(2)]), bc(6)], {
  hill: true,
  ...after(NEEDS.twoHillsAnd30, { after: ["bike-twohills"], easy: 30 }),
});
const PYRAMID = [
  [1, 1],
  [2, 1],
  [3, 2],
  [2, 1],
  [1, 1],
] as const;
bike(
  "pyramid",
  BIKE.pyramid!,
  "some",
  [bw(5), ...PYRAMID.flatMap(([a, b]) => [bk(a, 3, STEP.up, "work", 5, 70), be(b)]), bc(5)],
  { hill: true, ...after(NEEDS.afterTwoHills, { after: ["bike-twohills"] }) },
);
bike(
  "stand",
  BIKE.stand!,
  "some",
  [
    bw(5),
    ...rep(5, () => [bk(0.5, 3, STEP.standUp, "work", 10, 60, { stand: true }), be(1.5)]),
    bc(5),
  ],
  after(NEEDS.sixRides, { rides: 6 }),
);
const hardWarm = (e: number, s: number) => [bw(5), be(e, "warm"), bs(s, "warm")];
bike(
  "ones",
  BIKE.ones!,
  "some",
  [...hardWarm(2, 1), ...rep(6, () => [b4(1), be(1)]), bc(5)],
  after(NEEDS.easy30, { easy: 30 }),
);
bike(
  "threefours",
  BIKE.threefours!,
  "some",
  [...hardWarm(2, 1), ...between(3, b4(4), be(3)), bc(4)],
  after(NEEDS.onesTwice, { after: ["bike-ones"], times: 2 }),
);
bike(
  "fourfours",
  BIKE.fourfours!,
  "fit",
  [...hardWarm(3, 2), ...between(4, b4(4), be(3)), bc(5)],
  after(NEEDS.threeByFour, { after: ["bike-threefours"] }),
);

/* ---- stair climber. Speeds are a share of Steady, made by CR.settings ---- */
export const cl = (
  min: number,
  effort: number,
  name: string,
  kind: StepKind,
  x?: Parameters<typeof st>[4],
) => st(min, effort, name, kind, { stair: true, ...x });
export const rung = (sec: number) => cl(sec / 60, 2, STEP.climb, "work", { slow: true });
const climb = (id: string, name: Title, who: Who, steps: Step[], x?: SessionExtra) =>
  add("climb-" + id, "climb", name, who, steps, x);

climb(
  "find",
  CLIMB.find!,
  "beginner",
  [
    ...[1, 2, 2, 3, 3, 3].map((e, i) => cl(2, e, STEP.stage(i + 1), "work", { stage: i + 1 })),
    cl(2, 1, STEP.coolDown, "cool", { slow: true }),
  ],
  { test: true, ...after(NEEDS.fiveMinutes, { one: 5 }) },
);
for (const n of [12, 14, 16])
  climb(
    "easy" + n,
    CLIMB.easy!,
    "beginner",
    [
      cl(2, 1, STEP.warmUp, "warm"),
      cl(n - 4, 2, STEP.easyClimb, "easy"),
      cl(2, 1, STEP.coolDown, "cool"),
    ],
    after(NEEDS.tenMinutes, { one: 10 }),
  );
climb(
  "floors",
  CLIMB.floors!,
  "some",
  [
    cl(3, 2, STEP.warmUp, "warm"),
    ...rep(4, () => [cl(2, 3, STEP.steady, "work"), cl(1.5, 2, STEP.easy, "easy")]),
    cl(3, 1, STEP.coolDown, "cool"),
  ],
  after(NEEDS.easyStairs16, { after: ["climb-easy16"] }),
);
climb(
  "steady",
  CLIMB.steady!,
  "some",
  [cl(3, 2, STEP.warmUp, "warm"), cl(14, 3, STEP.steady, "work"), cl(3, 1, STEP.coolDown, "cool")],
  after(NEEDS.fourFloors, { after: ["climb-floors"] }),
);
climb(
  "six",
  CLIMB.six!,
  "some",
  [
    cl(4, 2, STEP.warmUp, "warm"),
    cl(4, 3, STEP.warmUpSteady, "warm"),
    ...rep(6, () => [cl(1, 4, STEP.fastSteps, "work"), cl(1, 2, STEP.easy, "easy")]),
    cl(3, 1, STEP.coolDown, "cool"),
  ],
  after(NEEDS.steadyStairs, { after: ["climb-steady"] }),
);

export const bikeAndClimbSessions: readonly Session[] = list;
