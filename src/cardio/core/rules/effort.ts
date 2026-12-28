/** Minutes at each effort, what counts as hard, and the log in order. */
import type { CardioEntry, Entry, MuscleSource } from "../types";

type Part = { sec: number; effort: number };
/** A timer entry is its work only. */
const parts = (e: MuscleSource | { steps?: Part[] }): readonly Part[] =>
  "kind" in e && e.kind === "timer"
    ? [{ sec: e.sec, effort: e.effort || 3 }]
    : ("steps" in e && e.steps) || [];

export const mins = (e: MuscleSource | { steps?: Part[] }, counts: (effort: number) => boolean) =>
  parts(e).reduce((a, s) => a + (counts(s.effort) ? s.sec / 60 : 0), 0);

/** Minutes at 2 or 3, and twice the minutes at 4 or 5. */
export const weekMinutes = (log: Entry | readonly Entry[]) =>
  ([] as Entry[])
    .concat(log)
    .reduce((a, e) => a + mins(e, (x) => x === 2 || x === 3) + 2 * mins(e, (x) => x >= 4), 0);

export const isHard = (e: MuscleSource | { steps?: Part[]; feel?: string | null }) =>
  mins(e, (x) => x === 4) >= 5 - 1e-9 ||
  mins(e, (x) => x === 5) >= 3 - 1e-9 ||
  ("feel" in e && e.feel === "hard");

export const sorted = <T extends Entry>(log: readonly T[] | undefined): T[] =>
  [...(log || [])].sort((a, b) => a.day - b.day);

export const isCardio = (e: Entry): e is CardioEntry => e.kind === undefined;
export const idOf = (e: Entry): string => (isCardio(e) ? e.id : "");
