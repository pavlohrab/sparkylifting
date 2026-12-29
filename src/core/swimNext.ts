/**
 * What comes next of the parts that were swum, read from the log. Routines, empty swims and Add
 * parts all ask here, and `nextPool` alone says how a part grows.
 */
import { limitsOf } from "./allowed";
import { intensityOf, PARTS, type SwimLevel } from "./poolParts";
import { intensityAt, poolPartOf } from "./poolSession";
import { affected, loadedBy } from "./poolSubstitute";
import type { Goal, Intensity, NextAmounts, PoolPart, PoolPartId } from "./poolTypes";
import { daysBetween } from "./body";
import { LONG_BREAK_DAYS } from "./longBreak";
import { type DonePart, type NextPool, nextPool, type SwimResult } from "./swim";
import type { Swimmer } from "./swimNow";
import { isFull, isSpeed, MOST_IN_A_WEEK, targetOf, withSpeedRest } from "./swimSpeed";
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

/** Also when only some of its sets were fast. */
const hasSpeed = ({ exercises }: WorkoutRecord) =>
  exercises.some((e) => e.sets.some((set) => partsSwum([{ ...e, sets: [set] }]).some(isSpeed)));

/**
 * The swims with a speed part on `day` and the 6 days before it. In hours, somebody who swims every
 * Monday would have an extra one whenever a swim ended a minute earlier than the week before.
 */
export const speedSwims = (log: WorkoutRecord[], day: string): number =>
  log.filter((w) => {
    const ago = daysBetween(w.date, day);
    return w.sport !== "lift" && ago >= 0 && ago < 7 && hasSpeed(w);
  }).length;

/**
 * Whether an earlier swim was already as long as speed gets. One that felt too hard, or was too much
 * for its week, said something else then.
 */
export const wasFull = (log: WorkoutRecord[]): boolean =>
  log.some((w) => {
    if (w.sport === "lift" || w.feel === "hard" || !isFull(partsSwum(w.exercises))) return false;
    const before = log.filter(({ finishedAt }) => finishedAt < w.finishedAt);
    return speedSwims(before, w.date) < MOST_IN_A_WEEK;
  });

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
  record: Pick<WorkoutRecord, "exercises" | "feel" | "pain" | "date" | "finishedAt" | "eased">,
  before: WorkoutRecord[],
  level: SwimLevel,
  /** Where it hurt, when the person has just said so. */
  place = "something else",
  poolMeters?: number,
  /** What the swims before it gave to aim for. The log itself has no target. */
  targets: Targets = {},
): NextPool & { before: PoolPart[] } {
  const done = partsSwum(record.exercises);
  const goal = goalOf(done);
  const parts = done.map(planned).map((part) => {
    if (goal !== "speed") return part;
    const target = targetOf({ ...part, target: targets[part.part] }, poolMeters);
    return { ...withSpeedRest(part, level), ...(target && { target }) };
  });
  // Shorter on the way back after a long break, which has stages of its own
  if (record.eased) return { parts, kind: "same", why: AS_BEFORE, before: parts };
  const next = nextPool(parts, done, {
    feel: record.feel,
    hurt: record.pain ? place : null,
    metersDone: metersOf(record.exercises),
    longestIn30Days: longestMeters(before, record.finishedAt),
    level,
    goal,
    poolMeters,
    speedSwims: speedSwims(before, record.date),
    wasFull: wasFull(before),
  });
  return { ...next, before: parts };
}

export type { NextAmounts };

/** What is older says nothing about today, and the usual amounts are offered. */
const RECENT_DAYS = 84;

type Targets = Partial<Record<PoolPartId, PoolPart["target"]>>;

/**
 * For each part that was swum, its amounts for next time and why, from the last swim that had it.
 * A throw goes by the throwing ladder, so it has none. `targets` is what each stroke aims for, also
 * when its last swim was not for speed.
 */
export function nextAmounts(
  log: WorkoutRecord[],
  today: string,
  level: SwimLevel,
  poolMeters?: number,
): { next: NextAmounts; targets: Targets } {
  const swims = log
    .filter((w) => w.sport !== "lift" && daysBetween(w.date, today) <= RECENT_DAYS)
    .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
  const found: NextAmounts = {};
  const targets: Targets = {};
  for (const [at, record] of swims.entries()) {
    const done = partsSwum(record.exercises);
    if (!done.length) continue;
    const next = nextSwim(record, swims.slice(0, at), level, undefined, poolMeters, targets);
    // A part that was left for weeks while others went on doesn't get more
    const isOld = daysBetween(record.date, today) >= LONG_BREAK_DAYS && next.kind === "up";
    done.forEach((swum, i) => {
      if (PARTS[swum.part].loads.includes("throw")) return;
      const part = next.parts[i]!;
      if (part.target) targets[swum.part] = part.target;
      const before = next.before[i]!;
      const isSame =
        isOld || next.kind === "same" || JSON.stringify(part) === JSON.stringify(before);
      found[swum.part] = isSame
        ? { part: isOld ? before : part, why: AS_BEFORE }
        : { part, why: next.why };
    });
  }
  return { next: found, targets };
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
): (NextPool & { whole: PoolPart[] }) | null {
  const whole = parts.filter((part) => covered(part, done));
  if (!whole.length) return null;
  const all = whole.map((part) => {
    const { last } =
      done.find(
        (swum) =>
          swum.part === part.part &&
          swum.meters === part.meters &&
          intensityOf(swum) === intensityOf(part),
      ) ?? {};
    return { ...part, done: part.repeats, ok: true, ...(last && { last }) };
  });
  const next = nextPool(whole, all, { ...result, hurt: null });
  if (next.kind !== "up") return null;
  return { ...next, whole, parts: parts.map((part) => next.parts[whole.indexOf(part)] ?? part) };
}
