/** An empty workout: one step for each part, which Add part puts behind the others. */
import { column, little, swap, area, type CardioEntry, type Machine, type Session } from "../core";
import { position, split, total } from "./time";
import type { Numbers, Running, RunStep } from "./types";

/** A part without a length is as long as this, far longer than anybody trains. */
const OPEN = 12 * 3600;

export function freeStep(machine: Machine, minutes: number | null, set: Numbers = {}): RunStep {
  return {
    sec: minutes === null ? OPEN : Math.round(minutes * 60),
    ...(minutes === null && { open: true }),
    effort: 3,
    name: "Part",
    kind: "work",
    machine,
    run: machine === "run",
    set,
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

/** A number that was not set counts for the whole part. A change counts from now on. */
export function withNumber(
  given: Running,
  key: keyof Numbers,
  value: number,
  now: number,
): Running {
  const i = at(given, now);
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

/** "A little" in an empty workout. Null: the machine is closed, so stop. */
export function easedFree(given: Running, hurt: string, now: number): Running | null {
  const { r, from } = split(given, now);
  const machine = r.steps[Math.min(from, r.steps.length - 1)]!.machine!;
  const session = freeSession(machine);
  if (swap(column(session), [area(hurt)]).ok === "no" || !little(session, hurt, 0, r.me))
    return null;
  const steps = r.steps.map((s, k) => (k < from ? s : lighter(s, r.me.easy ?? 3.6)));
  return { ...r, steps, eased: true, hurt };
}

/** What the log keeps of each part. */
export const freeSteps = (steps: readonly RunStep[]): CardioEntry["steps"] =>
  steps.map((s) => ({
    sec: s.sec,
    effort: s.effort,
    machine: s.machine,
    run: !!s.run,
    arms: false,
    ...(s.set?.speed !== undefined && { speed: s.set.speed }),
    ...(s.set?.inc !== undefined && { inc: s.set.inc }),
    ...(s.set?.level !== undefined && { level: s.set.level }),
  }));

export type Part = { machine: Machine; sec: number };

/** The parts as they were added, with the time of each. */
export function parts(steps: readonly (RunStep | CardioEntry["steps"][number])[]): Part[] {
  const out: Part[] = [];
  for (const s of steps) {
    const last = out.at(-1);
    if ("same" in s && s.same && last) last.sec += s.sec;
    else out.push({ machine: s.machine!, sec: s.sec });
  }
  return out;
}
