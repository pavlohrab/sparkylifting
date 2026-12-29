/** An empty workout: one step for each part, which Add part puts behind the others. */
import { column, little, swap, area, type CardioEntry, type Machine, type Session } from "../core";
import { position, split, total } from "./time";
import type { Numbers, Running, RunStep } from "./types";

/** A part without a length is as long as this, far longer than anybody trains. */
const OPEN = 12 * 3600;

export function freeStep(machine: Machine, minutes: number | null, id?: string): RunStep {
  return {
    sec: minutes === null ? OPEN : Math.round(minutes * 60),
    ...(minutes === null && { open: true }),
    effort: 3,
    name: "Part",
    kind: "work",
    machine,
    run: machine === "run",
    set: {},
    ...(id !== undefined && { id }),
  };
}

export const freeSession = (machine: Machine): Session => ({
  id: "free",
  machine,
  name: "Cardio",
  min: 0,
  who: "beginner",
  steps: [freeStep(machine, null)],
});

/** The index of the step that is on. */
function at(r: Running, now: number): number {
  const pos = position(r, now);
  let end = 0;
  const i = r.steps.findIndex((s) => pos < (end += s.sec));
  return i < 0 ? r.steps.length - 1 : i;
}

export function nextPart(r: Running, now: number): Running {
  let next = at(r, now) + 1;
  while (r.steps[next]?.same) next++;
  if (r.over || next >= r.steps.length) return r;
  const i = next - 1;
  const before = total(r.steps.slice(0, i));
  // At least a second, so that the part is in the log
  const run = Math.max(1, Math.round(position(r, now) - before));
  const steps = [...r.steps];
  const { open: _, ...step } = steps[i]!;
  const skipped = [...r.skipped];
  if (step.sec > run && steps[i]!.open) steps[i] = { ...step, sec: run };
  else skipped[i] = (skipped[i] ?? 0) + before + step.sec - position(r, now);
  const since = r.since === null ? null : now;
  return { ...r, steps, skipped, at: total(steps.slice(0, next)), since };
}

/** Puts a part before the first of `before` that still waits, else behind the last one. */
export function withPart(r: Running, step: RunStep, now: number, before: string[] = []): Running {
  const on = at(r, now);
  const found = r.steps.findIndex((s, i) => i > on && !!s.id && before.includes(s.id));
  const steps = [...r.steps];
  steps.splice(found < 0 ? steps.length : found, 0, step);
  const pos = position(r, now);
  // The clock had run out, so the new part starts now
  if (pos >= total(r.steps)) return { ...r, steps, at: pos, since: r.since === null ? null : now };
  return { ...r, steps };
}

/** Takes away a part that hasn't begun. Null: it has, or it is gone. */
export function withoutPart(r: Running, id: string, now: number) {
  const i = r.steps.findIndex((s) => s.id === id);
  if (i <= at(r, now)) return null;
  const after = r.steps.slice(i + 1).flatMap((s) => s.id ?? []);
  return { r: { ...r, steps: r.steps.filter((_, k) => k !== i) }, step: r.steps[i]!, after };
}

/** A number that was not set counts for the whole part. A change counts from now on. */
export function withNumber(
  given: Running,
  key: keyof Numbers,
  next: number | ((old: number | undefined) => number),
  now: number,
  part?: number,
): Running {
  const i = at(given, now);
  const value = typeof next === "number" ? next : next(given.steps[i]!.set?.[key]);
  const partOf = (k: number) => given.steps.slice(0, k + 1).filter((s) => !s.same).length;
  if (part !== undefined && part !== partOf(i)) {
    // The part ended while it was typed. Only a number that was missing still helps
    if (typeof next !== "number") return given;
    const steps = given.steps.map((s, k) =>
      partOf(k) === part && s.set?.[key] === undefined
        ? { ...s, set: { ...s.set, [key]: next } }
        : s,
    );
    return { ...given, steps };
  }
  const step = given.steps[i]!;
  const run = position(given, now) - total(given.steps.slice(0, i));
  // Steps of a held button follow each other fast, and would cut the part into seconds
  // An incline that was not set was flat until now
  const isNew = key !== "inc" && step.set?.[key] === undefined;
  const { r, from } = isNew || run < 10 ? { r: given, from: i } : split(given, now);
  let first = from;
  if (isNew) while (first > 0 && r.steps[first]!.same) first--;
  let last = from;
  while (r.steps[last + 1]?.same) last++;
  const steps = r.steps.map((s, k) =>
    k >= first && k <= last ? { ...s, set: { ...s.set, [key]: value } } : s,
  );
  return { ...r, steps };
}

const lower = (a: number | undefined, b: number) => (a === undefined ? a : Math.min(a, b));

/** Lighter: flat, no running, and no number higher than before. */
export function lighter(s: RunStep, speed: number): RunStep {
  const { inc, level } = s.set ?? {};
  return {
    ...s,
    effort: Math.min(s.effort, 2),
    run: false,
    set: {
      ...s.set,
      ...(s.set?.speed !== undefined && { speed: lower(s.set.speed, speed) }),
      ...(inc !== undefined && { inc: 0 }),
      ...(level !== undefined && { level: Math.max(1, level - 1) }),
    },
  };
}

/** Whether a pain leaves no light way to use the machine. */
const isShut = (machine: Machine, hurt: string, r: Running) =>
  swap(column(freeSession(machine)), [area(hurt)]).ok === "no" ||
  !little(freeSession(machine), hurt, 0, r.me);

/** Without the waiting parts whose machine a pain closes. The others get lighter. */
export function onlyOpen(r: Running, hurt: string, now: number): Running {
  if (!r.free) return r;
  const on = at(r, now);
  const steps = r.steps.flatMap((s, k) => {
    if (k <= on) return s;
    return isShut(s.machine!, hurt, r) ? [] : lighter(s, r.me.easy ?? 3.6);
  });
  return { ...r, steps };
}

/** "A little" in an empty workout. Null: the machine is closed, so stop. */
export function easedFree(given: Running, hurt: string, now: number): Running | null {
  if (isShut(given.steps[at(given, now)]!.machine!, hurt, given)) return null;
  const { r, from } = split(onlyOpen(given, hurt, now), now);
  const steps = r.steps.map((s, k) => (k < from ? s : lighter(s, r.me.easy ?? 3.6)));
  return { ...r, steps, eased: true, hurt };
}

/** From this speed on, a treadmill is for running. */
const RUN_FROM = 7;
export const isRun = (s: { machine?: Machine; speed?: number; run?: boolean }) =>
  s.machine === "tread" && s.speed !== undefined ? s.speed >= RUN_FROM : !!s.run;

/** What the log keeps of each part. */
export const freeSteps = (steps: readonly RunStep[]): CardioEntry["steps"] =>
  steps.map((s) => ({
    sec: s.sec,
    effort: s.effort,
    machine: s.machine,
    run: isRun({ ...s, speed: s.set?.speed }),
    arms: false,
    ...(s.set?.speed !== undefined && { speed: s.set.speed }),
    ...(s.set?.inc !== undefined && { inc: s.set.inc }),
    ...(s.set?.level !== undefined && { level: s.set.level }),
  }));

export type Part = { machine: Machine; sec: number };

/** The parts that were begun, with the seconds of each. `done`: the seconds of each step. */
export function parts(steps: readonly RunStep[], done: readonly number[]): Part[] {
  const out: Part[] = [];
  steps.forEach((s, i) => {
    const last = out.at(-1);
    if (s.same && last) last.sec += done[i]!;
    else out.push({ machine: s.machine!, sec: done[i]! });
  });
  return out.filter((part) => part.sec > 0);
}
