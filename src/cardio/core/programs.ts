/** Every plan, by its id. The workouts themselves are in sessions.ts. */
import { EXT_CODES, FIVE, RUN_CODES, RUNS_CODES } from "./sessions/run";
import type { Machine, PlanRule, PlanWeek, Program, Start, StartOption } from "./types";
import {
  BIKE_PLAN,
  CLIMB_PLAN,
  ELLIP_PLAN,
  NEEDS,
  ROW_PLAN,
  RUN_PLAN,
  START_LABEL,
  WALK_PLAN,
  type Title,
} from "./words";

const list: Program[] = [];
function plan(
  id: string,
  machine: Machine,
  [name, line]: Title,
  weeks: PlanWeek[],
  rule: PlanRule = {},
) {
  list.push({ id, machine, name, line, weeks, rule });
}
/** The fourth week of most plans is a light one. */
const lightFourth = (s: string[], i: number): PlanWeek => (i === 3 ? { light: true, s } : { s });
const weeks = (prefix: string, codes: string[]) =>
  codes.map((week, i) =>
    lightFourth(
      week.split(" ").map((x) => prefix + x),
      i,
    ),
  );
const three = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ["a", "b", "c"].map((x) => `${prefix}${i + 1}${x}`));

plan(
  "walk",
  "tread",
  WALK_PLAN,
  three("walk-w", 8).map((s, i) =>
    lightFourth(
      s.map((id) => `${id.slice(0, -1)}-${id.slice(-1)}`),
      i,
    ),
  ),
);

plan(
  "ellip-1",
  "ellip",
  ELLIP_PLAN["ellip-1"]!,
  weeks("ellip-", [
    "first10 first10 easy12",
    "easy12 easy12 easy15",
    "find easy15 easy15",
    "easy15 easy15 easy20",
    "easy20 twohills easy20",
    "easy20 twohills threes",
    "easy25 sixhard sevens",
    "easy25 twohills steady30",
  ]),
);
plan(
  "ellip-2",
  "ellip",
  ELLIP_PLAN["ellip-2"]!,
  weeks("ellip-", [
    "find easy30 steady30",
    "steady30 sixhard easy35",
    "rolling easy30 easy40",
    "easy30 forwardback easy30",
    "fourbythree easy30 easy40",
    "climb easy30 easy45",
    "fourbythree easy30 easy45",
    "find easy30 mountains",
  ]),
);

const rows = (codes: string[]) => codes.map((s) => ({ s: s.split(" ").map((x) => "row-" + x) }));
plan(
  "row-learn",
  "row",
  ROW_PLAN["row-learn"]!,
  rows(["r1 r2 r3", "r5 r3 r6", "r6 r2 r7", "r7 r6 r8", "r8 r7 r10", "r6 r10 t1"]),
);
plan(
  "row-fit",
  "row",
  ROW_PLAN["row-fit"]!,
  rows([
    "r7 r8 r10",
    "r9 r8 r10",
    "r9 r10 r11",
    "r7 r3 r10",
    "r12 r8 r11",
    "r12 r10 r11",
    "r12 r7 r14a",
    "r9 r10 t1",
  ]),
);
plan(
  "row-2k",
  "row",
  ROW_PLAN["row-2k"]!,
  rows([
    "r13 r10 r11",
    "r12 r10 r11",
    "r13 r8 r14",
    "r7 r3 t1",
    "r12 r11 r14",
    "r13 r10 r15",
    "r12 r11 r10",
    "r7 r3 t2",
  ]),
);
plan(
  "row-5k",
  "row",
  ROW_PLAN["row-5k"]!,
  rows([
    "r12 r10 r11",
    "r11 r8 r14",
    "r12 r10 r14",
    "r7 r3 t1",
    "r12 r11 r15",
    "r11 r10 r15",
    "r12 r16 r11",
    "r7 r3 t3",
  ]),
);

const runWeeks: PlanWeek[] = three("run-", RUN_CODES.length).map((s) => ({ s }));
runWeeks[11] = { ...runWeeks[11]!, all: true };
plan("run", "run", RUN_PLAN.run!, runWeeks, { must: 1 });
plan(
  "runs",
  "run",
  RUN_PLAN.runs!,
  three("runs-", RUNS_CODES.length).map((s) => ({ s })),
  {
    must: 1,
  },
);
plan(
  "run-ext",
  "run",
  RUN_PLAN["run-ext"]!,
  three("run-ext-", EXT_CODES.length).map((s) => ({ s })),
  {
    must: 1,
  },
);
/* topic 5 names no run that has to be done. With two runs a week run A is left out, so the long run is it. */
plan(
  "run-5k",
  "run",
  RUN_PLAN["run-5k"]!,
  FIVE.map((_, i) =>
    lightFourth(
      ["a", "b", "c"].map((x) => `run-5k-w${i + 1}-${x}`),
      i,
    ),
  ),
  { must: 2 },
);

plan(
  "bike-1",
  "bike",
  BIKE_PLAN["bike-1"]!,
  weeks("bike-", [
    "first easy10 easy10",
    "easy12 easy12 easy15",
    "easy15 easy15 easy20",
    "easy15 easy15 easy15",
    "easy20 quickfeet easy20",
    "easy20 twohills threes",
    "easy25 twohills sevens",
    "easy25 quickfeet steady30",
  ]),
);
plan(
  "bike-2",
  "bike",
  BIKE_PLAN["bike-2"]!,
  weeks("bike-", [
    "find easy30",
    "ones easy30",
    "ones steady30",
    "quickfeet easy30",
    "threefours easy35",
    "ones easy40",
    "fourfours easy30",
    "find steady30",
  ]),
);

/** Weeks of the stair plan. A number is a step of the one-minute ladder. */
const STAIRS: (number | string)[][] = [
  [1, 1, 2],
  [2, 3, 3],
  [4, 4, 5],
  [4, 5, 4],
  [6, 6, 7],
  ["find", 7, 8],
  [8, "easy12", "easy12"],
  ["easy12", "easy14", "easy16"],
];
const rungId = (n: number) => (n === 1 ? "climb-mini" : `climb-mini-${n}`);
plan(
  "climb-16",
  "climb",
  CLIMB_PLAN,
  STAIRS.map((week, i) =>
    lightFourth(
      week.map((x) => (typeof x === "number" ? rungId(x) : "climb-" + x)),
      i,
    ),
  ),
);

export const PROGRAMS: Readonly<Record<string, Program>> = Object.fromEntries(
  list.map((p) => [
    p.id,
    p.id === "bike-2" ? { ...p, needs: { text: NEEDS.easy30, gate: { easy: 30 } } } : p,
  ]),
);

export function programById(id: string): Program {
  const found = PROGRAMS[id];
  if (!found) throw new Error(`No plan ${id}`);
  return found;
}

/* ---- the answers to "How long can you go", and what fits each ---- */
const options = (...keys: Start["key"][]): StartOption[] =>
  keys.map((key) => ({ key, label: START_LABEL[key as keyof typeof START_LABEL] }));
const foot = () => options("short", "mid", "long", "run30");
export const STARTS_OF: Readonly<Record<Machine, StartOption[]>> = {
  row: options("never", "short", "mid", "long"),
  tread: foot(),
  ellip: options("short", "mid", "long"),
  run: foot(),
  bike: options("short", "mid", "long"),
  climb: options("short", "mid", "long"),
};

/** For the suggestions: what fits each answer, and what is offered when the length stays. */
export const SHOWN: Readonly<Partial<Record<Machine, Record<string, string[]>>>> = {
  bike: {
    mid: ["bike-first", "bike-easy10", "bike-twohills"],
    long: ["bike-easy20", "bike-easy30", "bike-twohills"],
  },
  climb: {
    mid: ["climb-find", "climb-easy12", "climb-mini-5"],
    long: ["climb-easy12", "climb-find", "climb-steady"],
  },
};
export const HARDER: Readonly<Partial<Record<Machine, string[]>>> = {
  bike: ["bike-twohills", "bike-rolling", "bike-steady30"],
  climb: ["climb-floors", "climb-steady"],
};
export const PLAN_OF: Readonly<Partial<Record<Machine, string>>> = {
  bike: "bike-1",
  climb: "climb-16",
};
