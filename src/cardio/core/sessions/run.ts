/** Running from zero (topic 4) and the 5 km plan (topic 5). */
import { at } from "../at";
import type { Session, Speed, Step, StepKind, Who } from "../types";
import { FIVE_K, RUN, RUN_WORDS, STEP, type Title } from "../words";
import { ER, I4, JOG, rep, RS, session, st } from "./kit";

const list: Session[] = [];
const add = (...args: Parameters<typeof session>) => {
  const made = session(...args);
  list.push(made);
  return made;
};

const run = (m: number, v: number) => st(m, 3, STEP.run, "work", { speed: v, inc: 0, run: true });
const walk = (m: number, v = 4.5, e = 1, name: string = STEP.walk, kind: StepKind = "easy") =>
  st(m, e, name, kind, { speed: v, inc: 0 });
const rz = (id: string, name: Title, main: Step[], slow: boolean, who: Who = "beginner") =>
  add(id, "run", name, who, [
    walk(5, slow ? 4.5 : 5, 2, STEP.warmUpWalk, "warm"),
    ...main,
    walk(3, 4.5, 1, STEP.coolDownWalk, "cool"),
    walk(2, 3.5, 1, STEP.coolDownWalk, "cool"),
  ]);

/* "7x1.5/2" is 7 runs of 1.5 min with 2 min walks between; "15+5/2" two runs of different length */
function main(code: string, slow: boolean): Step[] {
  const [runs = "", gap = "0"] = code.split("/");
  const v = slow ? 6.5 : 7;
  const [count, each] = runs.split("x");
  const lengths =
    each !== undefined
      ? Array<number>(Number(count)).fill(Number(each))
      : runs.split("+").map(Number);
  return lengths.flatMap((m, i) => (i ? [walk(Number(gap)), run(m, v)] : [run(m, v)]));
}

rz("run-brisk", RUN.brisk!, [walk(20, 5, 2, STEP.briskWalk, "work")], false);
rz("run-first", RUN.first!, main("8x.5/2", false), false);
rz("run-ones", RUN.ones!, main("8x1/2", false), false);
rz("run-threes", RUN.threes!, main("5x3/2", false), false, "some");
rz(
  "run-updown",
  RUN.updown!,
  [run(2, 7), walk(1.5), run(3, 7), walk(1.5), run(4, 7), walk(2), run(3, 7), walk(1.5), run(2, 7)],
  false,
  "some",
);
rz("run-half", RUN.half!, main("3x8/2", false), false, "some");

function lineOf(code: string): string {
  const [r = "", g] = code.split("/");
  const [n = "", m] = r.split("x");
  const runs = m ? RUN_WORDS.runsOf(n, RUN_WORDS.duration(m)) : RUN_WORDS.joined(r.split("+"));
  return runs + (g ? RUN_WORDS.walks(RUN_WORDS.duration(g)) : RUN_WORDS.noWalk);
}
/** The three runs of each week of a plan from zero. "w20" is 20 minutes of walking only. */
function track(prefix: string, codes: string[], slow: boolean, offset = 0) {
  codes.forEach((week, i) =>
    week.split(" ").forEach((c, j) => {
      const n = i + 1;
      const id = `${prefix}-${n}${"abc"[j]}`;
      const label = RUN_WORDS.week(n + offset, at(["A", "B", "C"], j));
      if (c[0] === "w")
        add(id, "run", [RUN_WORDS.briskWalk, label + RUN_WORDS.walkingOnly], "beginner", [
          walk(Number(c.slice(1)), slow ? 4.5 : 5, 2, STEP.briskWalk, "work"),
        ]);
      else rz(id, [label, lineOf(c)], main(c, slow), slow);
    }),
  );
}

export const RUN_CODES = [
  "8x1/2 8x1/2 8x1/2",
  "9x1/1.5 7x1.5/2 9x1/1.5",
  "7x1.5/1.5 6x2/2 7x1.5/1.5",
  "6x2/1.5 7x2/1.5 6x2/1.5",
  "5x3/2 4x4/2 7x2/1.5",
  "4x4/2 6x3/1.5 5x3/1.5",
  "3x6/2 4x5/2 4x4/2",
  "3x6/2 3x7/2 4x4/2",
  "2x10/2 3x8/2 3x6/2",
  "15+5/2 2x13/2 2x10/2",
  "20 2x14/2 2x10/2",
  "20 25 30",
];
export const RUNS_CODES = [
  "w20 w20 w20",
  "w25 w30 w25",
  "8x.5/2 8x.5/2 w30",
  "10x.5/1.5 10x.5/1.5 w30",
  "6x1/2 7x1/2 w30",
  "7x1/2 8x1/2 w30",
  "8x1/1.5 6x1.5/2 w30",
  "6x1.5/2 5x2/2 w30",
  "5x2/2 6x2/2 w30",
  "6x2/2 7x2/2 w30",
  "6x2/1.5 5x3/2 w30",
  "5x3/2 4x4/2 w30",
  "4x4/2 6x3/1.5 w30",
  "4x4/2 4x5/2 w30",
  "3x6/2 3x7/2 w30",
  "2x10/3 3x8/2 w30",
  "15+5/2 2x13/2 w30",
  "20 2x14/2 w30",
  "20 25 w30",
  "20 30 w30",
];
/* weeks 13 to 17 of the main way, 21 to 25 of the slower one */
export const EXT_CODES = ["20 33 25", "20 36 25", "20 39 25", "20 42 25", "20 45 25"];
track("run", RUN_CODES, false);
track("runs", RUNS_CODES, true);
track("run-ext", EXT_CODES, false, 12);

/* ---- 5 km plan (topic 5) ---- */
const r5 = (min: number, effort: number, name: string, kind: StepKind, speed: Speed = ER) =>
  st(min, effort, name, kind, { speed, inc: 0, run: true });
const easyRun = (n: number) => [
  r5(5, 1, STEP.easyStart, "warm", JOG),
  r5(n - 5, 2, STEP.easyRun, "work"),
];
const reps = (n: number, len: number, cool: number) => [
  r5(10, 2, STEP.easyRun, "warm"),
  ...rep(n, () => [r5(len, 4, STEP.fast, "work", I4), r5(2, 1, STEP.walkOrJog, "easy", JOG)]),
  r5(cool, 1, STEP.easy, "cool", JOG),
];
/* week 4: topic 5 asks for 10 min before and 4 to 8 after run B, but gives 20 min in total. 20 is kept. */
const strides = [
  r5(10, 2, STEP.easyRun, "warm"),
  ...rep(4, () => [r5(1 / 3, 4, STEP.quickRelaxed, "work", I4), r5(5 / 3, 2, STEP.easy, "easy")]),
  r5(2, 1, STEP.easy, "cool", JOG),
];
/** Minutes of run A, the steps of run B and minutes of run C. 0 is the whole 5 km. */
export const FIVE: readonly (readonly [a: number, b: Step[], far: number])[] = [
  [30, reps(4, 1, 8), 30],
  [30, reps(5, 1, 5), 33],
  [30, reps(6, 1, 5), 36],
  [25, strides, 30],
  [35, reps(5, 2, 5), 39],
  [35, reps(6, 2, 5), 42],
  [35, reps(4, 3, 5), 45],
  [25, reps(3, 1, 6), 0],
];
FIVE.forEach(([a, b, far], i) => {
  const n = i + 1;
  const id = (x: string) => `run-5k-w${n}-${x}`;
  const line = FIVE_K.line(n);
  add(id("a"), "run", [FIVE_K.easyRun, line], "some", easyRun(a));
  add(id("b"), "run", [n === 4 ? FIVE_K.strides : FIVE_K.repeats, line], "some", b);
  if (far) add(id("c"), "run", [FIVE_K.longRun, line], "some", easyRun(far));
  else
    add(
      id("c"),
      "run",
      [FIVE_K.whole, line],
      "some",
      [
        {
          sec: 2100,
          effort: 4,
          name: STEP.fiveKm,
          kind: "work",
          speed: RS,
          inc: 0,
          run: true,
          m: 5000,
        },
      ],
      { test: true },
    );
});

export const runSessions: readonly Session[] = list;
