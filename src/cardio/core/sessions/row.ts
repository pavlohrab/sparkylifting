/** Rower (topic 3). */
import type { Rate, Session, SessionExtra, Step, StepKind, Who } from "../types";
import { NEEDS, ROW, PAUSE_CHECK, STEP, type Title } from "../words";
import { between, rep, rest, session, st } from "./kit";

const ro = (
  min: number,
  effort: number,
  name: string,
  kind: StepKind,
  rate: Rate | null,
  split: number | null,
) => st(min, effort, name, kind, { rate, split });
export const rw = (m: number) => ro(m, 1, STEP.drillWarmUp, "warm", [18, 20], null);
export const rc = (m: number) => ro(m, 1, STEP.strokesFinish, "cool", [18, 18], null);
export const re = (
  m: number,
  name: string = STEP.easyRow,
  rate: Rate = [20, 20],
  split: number | null = 1,
) => ro(m, 2, name, "work", rate, split);
const r3 = (m: number, name: string, rate: Rate = [22, 22]) => ro(m, 3, name, "work", rate, 0.95);
const rh = (m: number, name: string = STEP.hard) => ro(m, 4, name, "work", [24, 26], 0.91);
const rl = (m: number) => ro(m, 1, STEP.easyStrokes, "easy", [18, 18], null);
/* meters: seconds estimated from an easy split of 2:40, as topic 3 does */
const meters = (m: number, effort: number, name: string, rate: Rate, split: number): Step => ({
  sec: Math.round((m / 500) * 160 * split),
  effort,
  name,
  kind: "work",
  rate,
  split,
  m,
});
const dr = (min: number, effort: number, name: string, rate: Rate | null) =>
  ro(min, effort, name, "drill", rate, null);

const list: Session[] = [];
const row = (id: string, name: Title, who: Who, steps: Step[], x?: SessionExtra, min?: number) => {
  const made = session(id, "row", name, who, steps, x);
  if (min) made.min = min;
  list.push(made);
};
const needs = (text: string) => ({ needs: { text } });
const FIT = needs(NEEDS.rowForFitness);

row(
  "row-r1",
  ROW.r1!,
  "beginner",
  [
    dr(1, 1, STEP.armsStraight, null),
    dr(1, 1, STEP.armsBody, null),
    rest(1),
    dr(1, 1, STEP.halfSlide, null),
    dr(1, 1, STEP.slowStrokes, [18, 18]),
    rest(1),
    ro(3, 2, STEP.fullStrokes, "work", [18, 20], null),
    rc(1),
  ],
  { lesson: true },
);
row(
  "row-r2",
  ROW.r2!,
  "beginner",
  [
    rw(2),
    ...rep(4, (i) => [
      { ...dr(1, 1, STEP.pause, null), ...(i ? {} : { say: PAUSE_CHECK }) },
      ro(0.5, 2, STEP.normalStrokes, "work", [18, 20], null),
    ]),
    rc(2),
  ],
  { lesson: true },
);
row("row-r3", ROW.r3!, "beginner", [rw(2), re(6, STEP.steadyEasyRow, [18, 20]), rc(2)]);
row(
  "row-r5",
  ROW.r5!,
  "beginner",
  [
    rw(3),
    re(2, STEP.talkPace, [20, 20], null),
    rest(1),
    re(10, STEP.tenMinutes, [20, 20], null),
    rest(1),
    rc(3),
  ],
  { test: true },
);
row("row-r6", ROW.r6!, "beginner", [rw(3), ...rep(5, () => [re(2, STEP.row), rest(1)]), rc(2)]);
row(
  "row-r7",
  ROW.r7!,
  "beginner",
  [rw(4), ...rep(3, () => [re(2, STEP.easy), r3(2, STEP.pushLegs, [20, 20])]), rest(1), rc(3)],
  needs(NEEDS.week3),
);
row(
  "row-r8",
  ROW.r8!,
  "beginner",
  [
    rw(4),
    re(2, STEP.ladder(1), [18, 18]),
    re(2, STEP.ladder(2)),
    r3(2, STEP.ladder(3)),
    r3(2, STEP.ladder(4), [24, 24]),
    r3(2, STEP.ladder(5)),
    re(2, STEP.ladder(6)),
    rest(1),
    rc(3),
  ],
  needs(NEEDS.week4),
);
row(
  "row-r9",
  ROW.r9!,
  "some",
  [rw(5), ...rep(6, () => [rh(1), rl(1)]), rc(3)],
  needs(NEEDS.learnToRow),
);
row(
  "row-r10",
  ROW.r10!,
  "beginner",
  [rw(4), re(10), rest(2), re(10), rest(1), rc(3)],
  needs(NEEDS.week5),
);
row(
  "row-r11",
  ROW.r11!,
  "some",
  [rw(4), ...between(3, r3(7, STEP.steadyRow), rest(1)), rc(3)],
  needs(NEEDS.learnToRow),
);
const threes = () => rep(2, () => [rh(3), rl(2)]);
row(
  "row-r12",
  ROW.r12!,
  "some",
  [rw(6), ...threes(), rest(1), ...threes(), rc(3)],
  needs(NEEDS.learnToRow),
);
row(
  "row-r13",
  ROW.r13!,
  "fit",
  [rw(6), ...rep(4, () => [meters(500, 4, STEP.hard500, [26, 26], 0.91), rest(2)]), rc(4)],
  FIT,
  28,
);
const long = () => re(11, STEP.easyRow, [18, 20]);
row(
  "row-r14a",
  ROW.r14a!,
  "fit",
  [rw(4), long(), rest(2), long(), rest(2), re(5, STEP.easyRow, [18, 20]), rc(2)],
  needs(NEEDS.fitnessWeek7),
);
row("row-r14", ROW.r14!, "fit", [rw(4), ...between(3, long(), rest(2)), rest(1), rc(3)], FIT);
row(
  "row-r15",
  ROW.r15!,
  "fit",
  [
    rw(5),
    ...rep(4, (i) => [re(5, STEP.easy), r3(3, STEP.steady), ...(i < 3 ? [rest(2)] : [])]),
    rc(2),
  ],
  FIT,
);
row(
  "row-r16",
  ROW.r16!,
  "fit",
  [rw(5), rest(1), r3(15, STEP.steadyRow), rest(1), rc(3)],
  needs(NEEDS.week7of5k),
);
row("row-t1", ROW.t1!, "beginner", [rw(5), rest(1), r3(10, STEP.holdThree), rest(1), rc(3)], {
  test: true,
  ...needs(NEEDS.fiveWeeks),
});
row(
  "row-t2",
  ROW.t2!,
  "fit",
  [
    rw(5),
    ...rep(3, () => [rh(1 / 3, STEP.fasterStrokes), rl(2 / 3)]),
    rest(2),
    meters(2000, 5, STEP.row2000, [24, 30], 0.8),
    rc(5),
  ],
  { test: true, ...needs(NEEDS.eightWeeks) },
  24,
);
row(
  "row-t3",
  ROW.t3!,
  "fit",
  [rw(8), rest(2), meters(5000, 4, STEP.row5000, [22, 26], 0.93), rc(5)],
  { test: true, ...needs(NEEDS.fiveKm25) },
  40,
);
row("row-30", ROW["30"]!, "some", [
  r3(10, STEP.steady),
  rest(1),
  r3(9, STEP.steady),
  rest(1),
  r3(9, STEP.steady),
]);

export const rowSessions: readonly Session[] = list;
