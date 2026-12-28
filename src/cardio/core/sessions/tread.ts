/** Treadmill (topic 1) and the eight weeks of walking. */
import type { Session, SessionExtra, Speed, Step, Who } from "../types";
import { climbName, NEEDS, STEP, TREAD, WALK_PART, walkLine, type Title } from "../words";
import { at } from "../at";
import { between, E, E8, ER, FAST, I1, I4, JOG, rep, rn, RS, session, sp, ST, TE, w } from "./kit";

const list: Session[] = [];
const tr = (id: string, name: Title, who: Who, steps: Step[], extra?: SessionExtra) => {
  const made = session(id, "tread", name, who, steps, extra);
  list.push(made);
  return made;
};
const warm = (min: number, speed: Speed) => w(min, 2, STEP.warmUp, "warm", speed);
const cool = (min: number) => w(min, 1, STEP.coolDown, "cool", E);

tr(
  "tread-find",
  TREAD.find!,
  "beginner",
  [
    ...[3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5].map((v, i) =>
      w(2, i < 3 ? 1 : i < 6 ? 2 : 3, STEP.stage(i + 1), "work", v),
    ),
    w(4, 1, STEP.coolDown, "cool", 3),
  ],
  { test: true },
);
tr(
  "tread-findjog",
  TREAD.findjog!,
  "some",
  [
    w(4, 2, STEP.walk, "warm", ST),
    rn(3, 3, STEP.jog, "work", 7),
    w(2, 2, STEP.walk, "easy", ST),
    rn(3, 3, STEP.jog, "work", 8),
    w(2, 2, STEP.walk, "easy", ST),
    rn(3, 3, STEP.jog, "work", 9),
    w(3, 1, STEP.walk, "cool", E),
  ],
  { test: true, needs: { text: NEEDS.jog3 } },
);
tr("tread-easy10", TREAD.easy10!, "beginner", [
  w(2, 1, STEP.warmUp, "warm", E8),
  w(6, 2, STEP.easyWalk, "easy", E),
  w(2, 1, STEP.coolDown, "cool", E8),
]);
const HS = sp("steady", 1, 4);
tr(
  "tread-hill10",
  TREAD.hill10!,
  "beginner",
  [
    warm(3, E),
    w(2, 2, STEP.hillFirst, "work", HS, 2),
    w(2, 3, STEP.hillTop, "work", HS, 4),
    cool(3),
  ],
  { hill: true },
);
for (const [id, mid] of [
  ["tread-steady20", 14],
  ["tread-steady30", 24],
  ["tread-steady45", 39],
] as const)
  tr(id, TREAD.steady!, "beginner", [warm(3, E), w(mid, 3, STEP.steadyWalk, "work", ST), cool(3)]);
tr(
  "tread-fastslow",
  TREAD.fastslow!,
  "some",
  [
    warm(3, E),
    ...rep(4, () => [w(3, 4, STEP.fast, "work", FAST), w(3, 2, STEP.easy, "easy", E)]),
    cool(3),
  ],
  { needs: { text: NEEDS.fourWeeksWalking } },
);

/* A route is [minute it starts, incline]. One speed: steady x k / (1 + 0.09 x highest).
   Long climbs (k = 1) start and end at the Easy speed (topic 1, section 2). */
type Point = readonly [from: number, inc: number];
function route(
  id: string,
  name: Title,
  who: Who,
  total: number,
  points: Point[],
  effort: number[],
  { k = 1.15, ends, needs }: { k?: number; ends?: boolean; needs?: string } = {},
) {
  const one = sp("steady", k, Math.max(...points.map((p) => p[1])));
  tr(
    id,
    name,
    who,
    points.map(([from, inc], i) => {
      const next = points[i + 1];
      const min = (next ? next[0] : total) - from;
      const first = !i;
      const last = i === points.length - 1;
      const nm = first
        ? STEP.warmUp
        : last
          ? STEP.coolDown
          : inc > at(points, i - 1)[1]
            ? STEP.up
            : STEP.downALittle;
      return w(
        min,
        at(effort, i),
        nm,
        first ? "warm" : last ? "cool" : "work",
        ends && (first || last) ? E : one,
        inc,
      );
    }),
    { hill: true, ...(needs ? { needs: { text: needs } } : {}) },
  );
}
route(
  "stairs",
  TREAD.stairs!,
  "some",
  20,
  [
    [0, 0],
    [3, 2],
    [5, 4],
    [7, 6],
    [9, 8],
    [11, 6],
    [13, 4],
    [15, 2],
    [17, 0],
  ],
  [2, 2, 3, 3, 4, 3, 3, 2, 1],
);
route(
  "tread-rolling",
  TREAD.rolling!,
  "some",
  30,
  [
    [0, 0],
    [4, 3],
    [7, 1],
    [9, 5],
    [12, 1],
    [14, 4],
    [17, 1],
    [19, 6],
    [23, 1],
    [25, 0],
  ],
  [2, 3, 2, 4, 2, 3, 2, 4, 2, 1],
);
route(
  "tread-waves",
  TREAD.waves!,
  "beginner",
  20,
  [
    [0, 0],
    [3, 2],
    [6, 1],
    [8, 3],
    [11, 1],
    [13, 4],
    [16, 0],
  ],
  [2, 2, 2, 3, 2, 3, 1],
);
route(
  "tread-longclimb",
  TREAD.longclimb!,
  "some",
  30,
  [
    [0, 0],
    [4, 3],
    [8, 5],
    [12, 7],
    [22, 5],
    [26, 0],
  ],
  [2, 2, 3, 3, 3, 1],
  { k: 1, ends: true },
);
route(
  "tread-provence",
  TREAD.provence!,
  "fit",
  30,
  [
    [0, 0],
    [4, 2.5],
    [6, 5],
    [8, 4.5],
    [10, 9],
    [12, 10.5],
    [14, 9.5],
    [18, 8],
    [20, 6.5],
    [22, 8],
    [24, 9.5],
    [26, 0],
  ],
  [2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 1],
  { k: 1, ends: true, needs: NEEDS.walked },
);
route(
  "tread-bends",
  TREAD.bends!,
  "fit",
  30,
  [
    [0, 0],
    [4, 8],
    [7, 9],
    [10, 7],
    [13, 9],
    [16, 8],
    [19, 7],
    [22, 9],
    [25, 0],
  ],
  [2, 3, 3, 3, 3, 3, 3, 3, 1],
  { k: 1, ends: true, needs: NEEDS.walked },
);
route(
  "tread-newton",
  TREAD.newton!,
  "some",
  30,
  [
    [0, 0],
    [6, 3],
    [9, 0],
    [12, 3],
    [14, 0],
    [16, 3.5],
    [18, 0],
    [21, 4.5],
    [25, 0],
  ],
  [2, 3, 2, 3, 2, 3, 2, 3, 1],
);

for (const [id, top] of [
  ["tread-climb4", 4],
  ["tread-climb", 6],
  ["tread-climb8", 8],
  ["tread-climb12", 12],
] as const) {
  const h = sp("steady", 1, top);
  tr(
    id,
    climbName(top),
    top > 6 ? "some" : "beginner",
    [
      warm(4, E),
      w(3, 2, STEP.firstPartOfHill, "work", h, top / 2),
      w(18, 3, STEP.theClimb, "work", h, top),
      w(5, 1, STEP.coolDown, "cool", E),
    ],
    { hill: true, ...(top === 12 ? { needs: { text: NEEDS.walked } } : {}) },
  );
}
tr(
  "tread-walkjog",
  TREAD.walkjog!,
  "some",
  [
    w(4, 2, STEP.briskEnd, "warm", ST),
    ...rep(4, () => [rn(1, 3, STEP.easyJog, "work", ER), w(2, 2, STEP.walk, "easy", E)]),
    cool(4),
  ],
  { needs: { text: NEEDS.jog2 } },
);
const walkUp = () => w(4, 2, STEP.warmUpWalk, "warm", ST);
for (const [id, mid] of [
  ["tread-easyrun", 22],
  ["tread-easyrun45", 37],
] as const)
  tr(id, TREAD.easyrun!, "some", [
    walkUp(),
    rn(mid, 2, STEP.easyRun, "work", ER),
    w(4, 1, STEP.walk, "cool", E),
  ]);
tr("tread-progression", TREAD.progression!, "some", [
  walkUp(),
  rn(9, 2, STEP.easy, "work", ER),
  rn(7, 3, STEP.steady, "work", RS),
  rn(5, 3, STEP.comfortablyHard, "work", TE),
  rn(2.5, 1, STEP.slowJog, "cool", JOG),
  w(2.5, 1, STEP.walk, "cool", E),
]);
const fast = (m: number) => rn(m, 4, STEP.fast, "work", I4);
const easy = (m: number) => rn(m, 2, STEP.easy, "easy", ER);
const steady = (m: number) => rn(m, 3, STEP.steady, "work", RS);
const warmRun = (walk: number, run: number) => [
  w(walk, 2, STEP.walk, "warm", ST),
  rn(run, 2, STEP.easyRun, "warm", ER),
];
const coolRun = (jog: number, walk: number) => [
  rn(jog, 1, STEP.slowJog, "cool", JOG),
  w(walk, 1, STEP.walk, "cool", E),
];
tr("tread-fartlek", TREAD.fartlek!, "some", [
  ...warmRun(3, 5),
  fast(1),
  easy(2),
  steady(3),
  easy(2),
  fast(2),
  easy(2),
  fast(1),
  easy(2),
  steady(2),
  ...coolRun(2.5, 2.5),
]);
tr("tread-tempo", TREAD.tempo!, "fit", [
  ...warmRun(3, 7),
  rn(10, 4, STEP.tempo, "work", TE),
  rn(4, 2, STEP.slowJog, "easy", JOG),
  rn(10, 4, STEP.tempo, "work", TE),
  rn(7, 2, STEP.easyRun, "cool", ER),
  w(4, 1, STEP.walk, "cool", E),
]);
tr("tread-4x4", TREAD.fourByFour!, "fit", [
  ...warmRun(3, 7),
  ...between(4, fast(4), rn(3, 2, STEP.slowJog, "easy", JOG)),
  ...coolRun(5, 5),
]);
tr("tread-minutes", TREAD.minutes!, "some", [
  ...warmRun(3, 5),
  ...rep(8, () => [rn(1, 4, STEP.fast, "work", I1), rn(1, 2, STEP.slowJog, "easy", JOG)]),
  ...coolRun(3, 3),
]);
tr(
  "tread-hillrepeats",
  TREAD.hillrepeats!,
  "some",
  [
    ...warmRun(3, 5),
    ...rep(4, () => [rn(2, 4, STEP.runUphill, "work", TE, 5), w(2, 2, STEP.walk, "easy", E)]),
    ...coolRun(3, 3),
  ],
  { hill: true },
);

/* ---- walking plan (topic 1, section 3) ---- */
const K: Record<number, number> = { 2: 0.8, 2.5: 0.9, 3: 1, 3.5: 1.08 };
type Part = readonly [name: string, steps: Step[], hill?: boolean];
type Climb = readonly [min: number, inc: number];
const slow = (min: number) => w(min, 2, STEP.easy, "easy", E);
const keep = (min: number) => w(min, 3, STEP.steady, "work", ST);
const wk = {
  easy: (m: number): Part => [WALK_PART.easy, [slow(m)]],
  steady: (m: number): Part => [WALK_PART.steady, [keep(m)]],
  mix: (a: number, m: number, b: number): Part => [WALK_PART.mix, [slow(a), keep(m), slow(b)]],
  st: (n: number, s: number, tail?: number): Part => [
    WALK_PART.parts,
    [...rep(n, () => [keep(s), slow(2)]), ...(tail ? [slow(tail)] : [])],
  ],
  fs: (n: number, m = 3, tail?: number): Part => [
    WALK_PART.fast,
    [...rep(n, () => [w(m, 4, STEP.fast, "work", FAST), slow(3)]), ...(tail ? [slow(tail)] : [])],
  ],
  hill: (k: number, parts: Climb[]): Part => {
    const one = sp("steady", K[k], Math.max(...parts.map((p) => p[1])));
    return [
      WALK_PART.hills,
      parts.map(([m, inc]) => w(m, Math.floor(k), inc ? STEP.up : STEP.flat, "work", one, inc)),
      true,
    ];
  },
};
const WALK: Part[][] = [
  [
    wk.easy(14),
    wk.st(4, 1, 2),
    wk.hill(2, [
      [5, 0],
      [4, 2],
      [5, 0],
    ]),
  ],
  [
    wk.mix(4, 8, 4),
    wk.st(5, 1),
    wk.hill(2.5, [
      [4, 0],
      [4, 2],
      [4, 0],
      [4, 2],
    ]),
  ],
  [
    wk.mix(3, 13, 3),
    wk.st(5, 2),
    wk.hill(2.5, [
      [5, 0],
      [5, 3],
      [5, 0],
      [5, 3],
    ]),
  ],
  [wk.mix(3, 10, 3), wk.st(4, 2), wk.easy(20)],
  [
    wk.mix(4, 16, 4),
    wk.fs(3, 2, 9),
    wk.hill(
      3,
      rep<Climb>(3, () => [
        [4, 1],
        [4, 3],
      ]),
    ),
  ],
  [
    wk.steady(24),
    wk.fs(5),
    wk.hill(
      3,
      rep<Climb>(2, () => [
        [6, 2],
        [6, 3],
      ]),
    ),
  ],
  [
    wk.steady(34),
    wk.fs(5),
    wk.hill(
      3.5,
      rep<Climb>(3, () => [
        [4, 2],
        [4, 5],
      ]),
    ),
  ],
  [
    wk.steady(39),
    wk.fs(5),
    wk.hill(3.5, [
      [8, 3],
      [8, 5],
      [8, 6],
    ]),
  ],
];
WALK.forEach((week, i) =>
  week.forEach(([name, mid, hill], j) =>
    tr(
      `walk-w${i + 1}-${"abc"[j]}`,
      [name, walkLine(i + 1)],
      "beginner",
      [warm(3, E), ...mid.map((x) => ({ ...x })), cool(3)],
      hill ? { hill: true } : {},
    ),
  ),
);

export const treadSessions: readonly Session[] = list;
