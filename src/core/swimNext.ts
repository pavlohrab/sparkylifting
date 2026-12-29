/**
 * What comes next of the parts that were swum, read from the log. Routines, empty swims and Add
 * parts all ask here, and `nextPool` alone says how a part grows.
 */
import { limitsOf } from "./allowed";
import { intensityOf, PARTS, type SwimLevel } from "./poolParts";
import { intensityAt, poolPartOf } from "./poolSession";
import { affected, loadedBy } from "./poolSubstitute";
import type { Goal, Intensity, PoolPart, PoolPartId } from "./poolTypes";
import { type DonePart, type NextPool, nextPool, type SwimResult } from "./swim";
import type { Swimmer } from "./swimNow";
import { isSpeed, withSpeedRest } from "./swimSpeed";
import type { DoneExercise, DoneSet, WorkoutRecord } from "./workoutTypes";

const DAY = 86_400_000;
const AS_BEFORE = "As you swam it last time.";

const least = (sets: DoneSet[], key: "meters" | "seconds" | "reps") => {
  const values = sets.flatMap((set) => set[key] ?? []);
  return values.length ? { [key]: Math.min(...values) } : {};
};

/** One part for each exercise with a set. Sets that differ count as the lightest of them. */
export function partsSwum(exercises: DoneExercise[]): DonePart[] {
  return exercises.flatMap(({ key, sets, planned, last }) => {
    const part = poolPartOf(key);
    if (!part || sets.length === 0) return [];
    const efforts = sets.map(
      (set) => intensityOf({ ...PARTS[part].usual, ...intensityAt(set.rpe) }) as number,
    );
    const repeats = Math.max(planned, sets.length);
    return [
      {
        part,
        repeats,
        ...least(sets, "meters"),
        ...least(sets, "seconds"),
        ...least(sets, "reps"),
        intensity: Math.min(...efforts) as Intensity,
        restSeconds: Math.max(...sets.map((set) => set.restSeconds ?? 0)),
        done: sets.length,
        ok: sets.length >= repeats,
        ...(last && { last }),
      },
    ];
  });
}

export const metersOf = (exercises: DoneExercise[]) =>
  exercises.reduce((sum, e) => sum + e.sets.reduce((m, set) => m + (set.meters ?? 0), 0), 0);

/** The swims with a speed part in the 7 days before `at`. */
export function speedSwims(log: WorkoutRecord[], at: string): number {
  const end = Date.parse(at);
  return log.filter((w) => {
    const time = Date.parse(w.finishedAt);
    const isNear = w.sport !== "lift" && time < end && time >= end - 7 * DAY;
    return isNear && partsSwum(w.exercises).some(isSpeed);
  }).length;
}

/** The most meters of one swim in the 30 days before `at`. */
export function longestMeters(log: WorkoutRecord[], at: string): number {
  const first = Date.parse(at) - 30 * DAY;
  const swims = log.filter((w) => w.sport !== "lift" && Date.parse(w.finishedAt) >= first);
  return Math.max(0, ...swims.map((w) => metersOf(w.exercises)));
}

const planned = ({ done: _, ok: __, last: ___, ...part }: DonePart): PoolPart => part;

/** Without a routine, a swim of nothing but short hard repeats, and easy parts, is for speed. */
const goalOf = (parts: PoolPart[]): Goal => {
  const hard = parts.filter((part) => !PARTS[part.part].fixed || isSpeed(part));
  return hard.length && hard.every(isSpeed) ? "speed" : "endurance";
};

/** What today's body, a stage or a break keeps from getting any more. */
export function isHeld(part: PoolPart, { body, comeback, rows, back }: Swimmer): boolean {
  const { meters, holds, late } = limitsOf(rows);
  const loads = loadedBy(part.part, affected(body, comeback)).length > 0;
  return loads || late(part) !== "" || meters !== null || !!holds || !!back;
}

/** One change of the parts of this swim, as after a routine. */
export function nextSwim(
  record: Pick<WorkoutRecord, "exercises" | "feel" | "pain" | "finishedAt" | "eased">,
  before: WorkoutRecord[],
  level: SwimLevel,
  /** Where it hurt, when the person has just said so. */
  place = "something else",
  poolMeters?: number,
): NextPool {
  const done = partsSwum(record.exercises);
  const goal = goalOf(done);
  const parts = done.map(planned).map((p) => (goal === "speed" ? withSpeedRest(p, level) : p));
  // Shorter on the way back after a long break, which has stages of its own
  if (record.eased) return { parts, kind: "same", why: AS_BEFORE };
  return nextPool(parts, done, {
    feel: record.feel,
    hurt: record.pain ? place : null,
    metersDone: metersOf(record.exercises),
    longestIn30Days: longestMeters(before, record.finishedAt),
    level,
    goal,
    poolMeters,
    speedSwims: speedSwims(before, record.finishedAt),
  });
}

export type NextAmount = { part: PoolPart; why: string };
export type NextAmounts = Partial<Record<PoolPartId, NextAmount>>;

/**
 * For each part that was swum, its amounts for next time and why, from the last swim that had it.
 * A throw goes by the throwing ladder, so it has none.
 */
export function nextAmounts(
  log: WorkoutRecord[],
  level: SwimLevel,
  poolMeters?: number,
): NextAmounts {
  const swims = log
    .filter((w) => w.sport !== "lift")
    .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
  const found: NextAmounts = {};
  for (const [at, record] of swims.entries()) {
    const done = partsSwum(record.exercises);
    if (!done.length) continue;
    const next = nextSwim(record, swims.slice(0, at), level, undefined, poolMeters);
    done.forEach((swum, i) => {
      if (PARTS[swum.part].loads.includes("throw")) return;
      const part = next.parts[i]!;
      const isSame = JSON.stringify(part) === JSON.stringify(planned(swum));
      found[swum.part] = { part, why: isSame ? AS_BEFORE : next.why };
    });
  }
  return found;
}

const AMOUNTS = ["meters", "seconds", "reps"] as const;

/** Whether the swim did all of the part, at its intensity or harder. */
function covered(part: PoolPart, done: DonePart[]): boolean {
  const repeats = done
    .filter(
      (swum) =>
        swum.part === part.part &&
        AMOUNTS.every((key) => (swum[key] ?? 0) >= (part[key] ?? 0)) &&
        intensityOf(swum) >= intensityOf(part),
    )
    .reduce((sum, swum) => sum + swum.done, 0);
  return repeats >= part.repeats;
}

/**
 * A routine after an empty swim: one change in the parts that the swim did wholly, or null. It only
 * ever gets more.
 */
export function stepped(
  parts: PoolPart[],
  done: DonePart[],
  result: Omit<SwimResult, "hurt">,
): NextPool | null {
  const whole = parts.filter((part) => covered(part, done));
  if (!whole.length) return null;
  const all = whole.map((part) => ({ ...part, done: part.repeats, ok: true }));
  const next = nextPool(whole, all, { ...result, hurt: null });
  if (next.kind !== "up") return null;
  return { ...next, parts: parts.map((part) => next.parts[whole.indexOf(part)] ?? part) };
}
