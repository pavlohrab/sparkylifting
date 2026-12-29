/** Where the clock is in the steps. */
import type { Running } from "./types";

export const total = (steps: readonly { sec: number }[]) => steps.reduce((a, s) => a + s.sec, 0);

/** A phone clock that was set back never takes time away. */
export const position = (r: Running, now: number): number =>
  Math.min(total(r.steps), r.at + (r.since === null ? 0 : Math.max(0, now - r.since) / 1000));

export function place(r: Running, at: number) {
  let start = 0;
  for (let i = 0; i < r.steps.length; i++) {
    const step = r.steps[i]!;
    if (at < start + step.sec) return { i, step, start };
    start += step.sec;
  }
  const i = r.steps.length - 1;
  return { i, step: r.steps[i]!, start: start - r.steps[i]!.sec };
}

/** Cuts the current part here, so that a change counts only from now on. */
export function split(r: Running, now: number): { r: Running; from: number } {
  const at = position(r, now);
  if (at <= 0) return { r, from: 0 };
  const { i, step, start } = place(r, at);
  const run = Math.round(at - start);
  if (run <= 0) return { r, from: i };
  if (run >= step.sec) return { r, from: i + 1 };
  const steps = [...r.steps];
  // What is behind has its length now
  const { open: _, ...behind } = step;
  steps.splice(i, 1, { ...behind, sec: run }, { ...step, sec: step.sec - run, same: true });
  const left = [...r.skipped];
  left.splice(i, 1, left[i] ?? 0, 0);
  return { r: { ...r, steps, skipped: left }, from: i + 1 };
}
