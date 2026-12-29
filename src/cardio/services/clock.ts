/** The running workout as pure functions of saved timestamps. */
import { adjust, little, logSteps, settings, type CardioEntry } from "../core";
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
  let { i, step, start } = place(r, Math.max(0, at));
  const over = r.over || at >= total(r.steps);
  /* a change cuts the part at a whole second, up to half a second after the clock: what is shown
     is the rest of the part, which comes now */
  while (r.steps[i + 1]?.same && start + step.sec - at <= 0.5) {
    start += step.sec;
    step = r.steps[++i]!;
  }
  return {
    running: r,
    position: at,
    paused: r.since === null,
    over,
    step,
    part: r.steps.slice(0, i + 1).filter((s) => !s.same).length,
    parts: r.steps.filter((s) => !s.same).length,
    left: Math.max(0, start + step.sec - Math.max(0, at)),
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

/** The numbers of the part that is worked now, or of the next one in a rest. */
function numbers(r: Running): Record<string, number | undefined> {
  /* a change cuts the part at a whole second, which can be just after the clock */
  const { i } = place(r, Math.max(0, position(r, 0)) + 0.5);
  const step = r.steps.slice(i).find((s) => s.effort);
  if (!step) return {};
  const n = settings(step, r.me);
  const { machine } = r.session;
  /* where the screen says an effort in words, the effort is what goes down */
  const inWords = machine === "timer" || !!n.knob || (machine === "row" && n.split == null);
  return {
    ...{ inc: n.inc, speed: n.speed, lvl: n.lvl, rpm: n.rpm, spm: n.spm },
    split: n.split ?? undefined,
    rate: n.rate ? n.rate[0] + n.rate[1] : undefined,
    run: step.run === undefined ? undefined : Number(step.run),
    effort: inWords ? step.effort : undefined,
  };
}

/** Which numbers that the person sees are easier or harder after a change. */
export function moves(from: Running, to: Running) {
  const [before, after] = [numbers(from), numbers(to)];
  const down: string[] = [];
  const up: string[] = [];
  for (const [key, was] of Object.entries(before)) {
    const is = after[key];
    if (was === undefined || is === undefined || is === was) continue;
    /* more seconds for 500 m is slower */
    (is < was !== (key === "split") ? down : up).push(key);
  }
  return { before, after, down, up };
}

/** "A little": easy and flat from now on, and no number higher than now. Null: stop. */
export function eased(given: Running, hurt: string, now: number): Running | null {
  const { r, from } = split(given, now);
  const easy = little({ ...r.session, steps: r.steps }, hurt, from, r.me);
  if (!easy) return null;
  // Another place at the same second: it is as easy as it gets for now
  if (given.easedAt === position(given, now)) return { ...paused(given, now), hurt };
  // What is easier or harder now counts from here
  const plain = (steps: RunStep[]) => steps.map(({ base: _, ...s }): RunStep => s);
  const made: Running = {
    ...r,
    steps: plain(easy.steps),
    notch: 0,
    baseMe: r.me,
    eased: true,
    hurt,
    easedAt: r.at,
    session: { ...r.session, name: r.named ? r.session.name : easy.name },
  };
  if (moves(given, made).down.length) return made;
  // Already at the easy numbers: one notch under them, where there is one
  const lower = notched(made, -1, now);
  const found = moves(given, lower);
  if (!found.down.length || found.up.length) return made;
  return { ...made, steps: plain(lower.steps), me: lower.me, baseMe: lower.me };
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
