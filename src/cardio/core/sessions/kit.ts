/**
 * What the lists of workouts are made of. Repeats are written out as steps, and an effort that the
 * research gives as "2 to 3" is stored as the lower number.
 */
import type { Session, SessionExtra, SessionMachine, Speed, Step, StepKind, Who } from "../types";
import { KIND_OF, STEP, type Title } from "../words";

type More = Omit<Step, "sec" | "effort" | "name" | "kind">;

export const st = (min: number, effort: number, name: string, kind: StepKind, x?: More): Step => ({
  sec: Math.round(min * 60),
  effort,
  name,
  kind,
  ...x,
});
export const rest = (min: number) => st(min, 0, STEP.rest, "rest");
export const rep = <T>(n: number, make: (i: number) => T[]): T[] =>
  Array.from({ length: n }, (_, i) => make(i)).flat();
export const between = (n: number, work: Step, easy: Step): Step[] =>
  rep(n, (i) => (i < n - 1 ? [work, easy] : [work])).map((s) => ({ ...s }));

export function session(
  id: string,
  machine: SessionMachine,
  [name, line]: Title,
  who: Who,
  steps: Step[],
  extra?: SessionExtra,
): Session {
  const min = Math.round(steps.reduce((a, s) => a + s.sec, 0) / 0.6) / 100;
  const full = name === "Easy" || name === "Steady" ? `${name} ${KIND_OF[machine]}` : name;
  return { id, machine, name: full, line, min, who, ...extra, steps };
}

/* Speeds of the treadmill and of running, as a share of the person's own. */
export const sp = (of: Speed["of"], x = 1, at?: number): Speed =>
  at === undefined ? { of, x } : { of, x, at };
export const E = sp("easy");
export const E8 = sp("easy", 0.8);
export const ST = sp("steady");
export const FAST = sp("steady", 1.15);
export const JOG = sp("easyrun", 0.85);
export const ER = sp("easyrun");
export const RS = sp("easyrun", 1.1);
export const TE = sp("easyrun", 1.18);
export const I4 = sp("easyrun", 1.25);
export const I1 = sp("easyrun", 1.35);

/** A walking step on the belt. */
export const w = (
  min: number,
  effort: number,
  name: string,
  kind: StepKind,
  speed: Speed | number,
  inc = 0,
) => st(min, effort, name, kind, { speed, inc });
/** A running step on the belt. */
export const rn = (
  min: number,
  effort: number,
  name: string,
  kind: StepKind,
  speed: Speed | number,
  inc = 0,
) => st(min, effort, name, kind, { speed, inc, run: true });
