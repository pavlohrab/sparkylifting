/** A start for everyone (9-start.md, section 2): the one-minute ladder and the free workouts. */
import type { Machine, Session, Step, Who } from "../types";
import { BIKE, FREE_WORDS, LADDER_NAMES, LADDER_WORDS, STEP } from "../words";
import { bc, be, bk, bw, cl, rung } from "./other";
import { el, ec, ee, ew } from "./ellip";
import { between, E, E8, ER, JOG, rn, session, st, ST, w } from "./kit";
import { rc, re, rw } from "./row";

const list: Session[] = [];
type LadderMachine = Exclude<Machine, "run">;
const ONE: Record<LadderMachine, (sec: number) => Step> = {
  row: (sec) => st(sec / 60, 2, STEP.easyRow, "work", { rate: [18, 20], split: null }),
  tread: (sec) => w(sec / 60, 2, STEP.walk, "easy", E),
  ellip: (sec) => el(sec / 60, 2, STEP.easy, "work", -10, 120),
  bike: (sec) => bk(sec / 60, 2, STEP.easy, "work", -10, 70),
  climb: rung,
};
/* L1 to L8: work (s), rest (s), bouts. No rest after the last one and no warm-up */
const ONES = [
  [60, 60, 5],
  [60, 60, 6],
  [60, 60, 8],
  [60, 60, 10],
  [120, 60, 5],
  [180, 60, 4],
  [300, 60, 2],
  [600, 0, 1],
] as const;
const MACHINES: LadderMachine[] = ["row", "tread", "ellip", "bike", "climb"];
for (const machine of MACHINES)
  ONES.forEach(([work, gap, n], i) => {
    const name = LADDER_NAMES[i] ?? "";
    list.push(
      session(
        i ? `${machine}-mini-${i + 1}` : `${machine}-mini`,
        machine,
        [
          machine === "tread"
            ? LADDER_WORDS.walkPrefix + name.charAt(0).toLowerCase() + name.slice(1)
            : machine === "climb" && !i
              ? LADDER_WORDS.firstSteps
              : name,
          gap ? LADDER_WORDS.withRests : LADDER_WORDS.noStop,
        ],
        "beginner",
        between(n, ONE[machine](work), st(gap / 60, 0, STEP.restShort, "rest")),
      ),
    );
  });

/* one workout for each step of the free workouts. The ids end in a number and a letter, so no list shows them */
const STEPS = [10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 33, 36, 39, 42, 46, 50, 55, 60];
/* minutes that have a workout of their own in the lists above */
const STEADY_IN_LIST = [20, 30, 45];
const EASY_ELLIP_IN_LIST = [12, 15, 20, 25, 30, 35, 40, 45];
const hidden = (
  id: string,
  machine: Machine,
  name: string,
  steps: Step[],
  line: string = FREE_WORDS.line,
  who: Who = "beginner",
) => list.push(session(id, machine, [name, line], who, steps, { hide: true }));

for (const n of STEPS) {
  if (n <= 20)
    hidden(`tread-walk-${n}m`, "tread", FREE_WORDS.walk, [
      w(2, 1, STEP.warmUp, "warm", E8),
      w(n - 4, 2, STEP.easyWalk, "easy", E),
      w(2, 1, STEP.coolDown, "cool", E8),
    ]);
  else if (!STEADY_IN_LIST.includes(n))
    hidden(`tread-steady-${n}m`, "tread", FREE_WORDS.steadyWalk, [
      w(3, 2, STEP.warmUp, "warm", E),
      w(n - 6, 3, STEP.steadyWalk, "work", ST),
      w(3, 1, STEP.coolDown, "cool", E),
    ]);
  if (n > 10 && !EASY_ELLIP_IN_LIST.includes(n))
    hidden(`ellip-easy-${n}m`, "ellip", FREE_WORDS.easy, [ew(3), ee(n - 5), ec(2)]);
  if (n > 10) {
    const parts = Math.ceil((n - 6) / 15);
    const len = (n - 6 - (parts - 1)) / parts;
    hidden(`row-easy-${n}m`, "row", FREE_WORDS.easyRow, [
      rw(4),
      ...between(parts, re(len), st(1, 0, STEP.rest, "rest")),
      rc(2),
    ]);
  }
}

/* the easy lengths of the machine page that no workout has yet. A longer walk stays an easy one */
for (const n of [22, 24, 26, 28, 30, 33, 36, 39, 42, 45])
  hidden(`tread-walk-${n}m`, "tread", FREE_WORDS.walk, [
    w(2, 1, STEP.warmUp, "warm", E8),
    w(n - 4, 2, STEP.easyWalk, "easy", E),
    w(2, 1, STEP.coolDown, "cool", E8),
  ]);
/* the rides between those in the list, so that none is much longer than the one before */
for (const n of [14, 16, 18, 22, 24, 26, 28, 33, 36, 39, 42])
  hidden(`bike-easy-${n}m`, "bike", BIKE.easy![0], [bw(3), be(n - 5), bc(2)]);
for (const n of [10, 18, 20, 30])
  hidden(
    `climb-easy-${n}m`,
    "climb",
    FREE_WORDS.easyStairs,
    [
      cl(2, 1, STEP.warmUp, "warm"),
      cl(n - 4, 2, STEP.easyClimb, "easy"),
      cl(2, 1, STEP.coolDown, "cool"),
    ],
    FREE_WORDS.oneEasySpeed,
  );

/* for running after a plan, up to 45 minutes */
for (const n of [33, 36, 39, 42, 45])
  hidden(
    `run-easy-${n}m`,
    "run",
    FREE_WORDS.easyRun,
    [
      st(5, 1, STEP.easyStart, "warm", { speed: JOG, inc: 0, run: true }),
      st(n - 5, 2, STEP.easyRun, "work", { speed: ER, inc: 0, run: true }),
    ],
    FREE_WORDS.oneEasyRunLine,
    "some",
  );

/* runs on the treadmill between the 30 and the 45 minute one */
for (const n of [33, 36, 39, 42])
  hidden(
    `tread-run-${n}m`,
    "tread",
    FREE_WORDS.easyRun,
    [
      w(4, 2, STEP.warmUpWalk, "warm", ST),
      rn(n - 8, 2, STEP.easyRun, "work", ER),
      w(4, 1, STEP.walk, "cool", E),
    ],
    FREE_WORDS.treadRun,
    "some",
  );

export const ladderSessions: readonly Session[] = list;
