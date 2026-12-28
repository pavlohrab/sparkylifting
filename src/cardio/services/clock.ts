/** The running workout as pure functions of saved timestamps. */
import { adjust, little, logSteps, type CardioEntry } from "../core";
import type { Running, RunStep, RunView } from "./types";

export const total = (steps: readonly { sec: number }[]) => steps.reduce((a, s) => a + s.sec, 0);

/** A phone clock that was set back never takes time away. */
export const position = (r: Running, now: number): number =>
  Math.min(total(r.steps), r.at + (r.since === null ? 0 : Math.max(0, now - r.since) / 1000));

function place(r: Running, at: number) {
  let start = 0;
  for (let i = 0; i < r.steps.length; i++) {
    const step = r.steps[i]!;
    if (at < start + step.sec) return { i, step, start };
    start += step.sec;
  }
  const i = r.steps.length - 1;
  return { i, step: r.steps[i]!, start: start - r.steps[i]!.sec };
}

/** Seconds done of each step. */
export function doneSteps(r: Running, now: number): number[] {
  const at = position(r, now);
  let start = 0;
  return r.steps.map((s, i) => {
    const run = Math.max(0, Math.min(s.sec, at - start));
    start += s.sec;
    return Math.max(0, Math.round(run - (r.skipped[i] ?? 0)));
  });
}

export function view(r: Running, now: number): RunView {
  const at = position(r, now);
  const { i, step, start } = place(r, Math.max(0, at));
  const over = r.over || at >= total(r.steps);
  return {
    running: r,
    position: at,
    paused: r.since === null,
    over,
    step,
    part: r.steps.slice(0, i + 1).filter((s) => !s.same).length,
    parts: r.steps.filter((s) => !s.same).length,
    left: Math.max(0, start + step.sec - Math.max(start, at)),
    done: doneSteps(r, now).reduce((a, b) => a + b, 0),
  };
}

export const paused = (r: Running, now: number): Running => ({
  ...r,
  at: position(r, now),
  since: null,
});
export const goingOn = (r: Running, now: number): Running =>
  r.over || r.since !== null ? r : { ...r, since: now };

export function skipped(r: Running, now: number): Running {
  const at = position(r, now);
  if (at >= total(r.steps)) return r;
  const { i, step, start } = place(r, at);
  const left = [...r.skipped];
  left[i] = (left[i] ?? 0) + start + step.sec - at;
  return { ...r, skipped: left, at: start + step.sec, since: now };
}

/** Cuts the current part here, so that a change counts only from now on. */
function split(r: Running, now: number): { r: Running; from: number } {
  const at = position(r, now);
  if (at <= 0) return { r, from: 0 };
  const { i, step, start } = place(r, at);
  const run = Math.round(at - start);
  if (run <= 0) return { r, from: i };
  if (run >= step.sec) return { r, from: i + 1 };
  const steps = [...r.steps];
  steps.splice(i, 1, { ...step, sec: run }, { ...step, sec: step.sec - run, same: true });
  const left = [...r.skipped];
  left.splice(i, 1, left[i] ?? 0, 0);
  return { r: { ...r, steps, skipped: left }, from: i + 1 };
}

/** One notch easier or harder, from now on. */
export function notched(given: Running, by: -1 | 1, now: number): Running {
  const notch = Math.max(-4, Math.min(4, given.notch + by));
  if (notch === given.notch || given.session.machine === "timer") return given;
  const { r, from } = split(given, now);
  /* from the start values: a number that was clamped would not come back step by step */
  const bases = r.steps.map((s) => s.base ?? s);
  const baseMe = r.baseMe ?? r.me;
  const [changed, me] = adjust({ ...r.session, steps: bases }, baseMe, notch);
  const steps = r.steps.map((s, i): RunStep => {
    if (i < from || !s.effort) return s;
    const { sec, same } = s;
    return { ...changed.steps[i]!, sec, ...(same ? { same } : {}), base: bases[i] };
  });
  return { ...r, steps, me, baseMe, notch };
}

/** "A little": easy and flat from now on, and no number higher than now. Null: stop. */
export function eased(given: Running, hurt: string, now: number): Running | null {
  const { r, from } = split(given, now);
  const easy = little({ ...r.session, steps: r.steps }, hurt, from, r.me);
  if (!easy) return null;
  // What is easier or harder now counts from here
  const steps = easy.steps.map(({ base: _, ...s }: RunStep): RunStep => s);
  return {
    ...r,
    steps,
    notch: 0,
    baseMe: r.me,
    eased: true,
    hurt,
    session: { ...r.session, name: r.named ? r.session.name : easy.name },
  };
}

/** The log steps of the whole workout and of what was done. */
export function record(r: Running, now: number) {
  const all: CardioEntry["steps"] = logSteps({ ...r.session, steps: r.steps }, r.me).map(
    // Always set, or the muscles would be read from the workout by a number that no longer fits
    (s, i) => ({ ...s, run: !!r.steps[i]?.run, arms: !!r.steps[i]?.arms }),
  );
  const done = doneSteps(r, now);
  return { all, steps: all.flatMap((s, i) => (done[i] ? [{ ...s, sec: done[i]! }] : [])) };
}
