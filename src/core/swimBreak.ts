/**
 * A swim or a water polo training after a long break: the parts, days and way back of a lift, from
 * the same functions, with the part taken off the repeats or the seconds. It is worked out from the
 * finished swims each time.
 */
import { PARTS } from "./poolParts";
import { secondsOf } from "./poolSubstitute";
import type { PoolPart, PoolPartId } from "./poolTypes";
import { type Training, type WayBack, wayBackOf } from "./longBreak";
import type { WorkoutRecord } from "./workoutTypes";

/** On the first day back after this many weeks or more, nothing flat out. */
const LONG_WEEKS = 12;
const FLAT_OUT: PoolPartId[] = ["sprint", "turn", "scissor", "kcorner", "shoot", "driveshot"];

/** What today is on the way back into the pool. Lifting in between doesn't count. */
export function swimBack(log: WorkoutRecord[], today: string): WayBack | null {
  const swims = log.filter((w) => w.sport !== "lift" && (w.pain || w.date <= today));
  swims.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return wayBackOf(swims.map(training), today);
}

/** A swim from the server has no `eased`, so it was a whole one. */
function training({ date, startedAt, feel, pain, eased, exercises }: WorkoutRecord): Training {
  const hard = feel === "hard";
  return {
    ...{ date, at: startedAt, hard, pain, full: !eased, foreign: false },
    hasSets: exercises.some(({ sets }) => sets.length > 0),
    good: !hard && !pain && exercises.every(({ sets, planned }) => sets.length >= planned),
  };
}

/** A sprint, a jump or a shot that waits one more day. */
export const waits = (part: PoolPartId, back: WayBack | null | undefined): boolean =>
  (back?.weeksAway ?? 0) >= LONG_WEEKS &&
  (FLAT_OUT.includes(part) || PARTS[part].loads.includes("jump"));

export function breakText({ weeksAway, tooHard }: WayBack): string {
  if (weeksAway !== null) return `Your first time in ${weeksAway} weeks, so it is shorter.`;
  return tooHard
    ? "It was too hard last time, so it stays as short today."
    : "On the way back after your break.";
}

/**
 * `now`, not longer than `part` of the parts that it stands for. One that is short enough already,
 * because of the body or the stage, stays as it is.
 */
export function shortened(
  now: PoolPart,
  planned: PoolPart[],
  part: number,
  pace: number,
): PoolPart {
  const size = (p: PoolPart) => (p.reps ? p.repeats * p.reps : secondsOf(p, pace));
  const alike = planned.every((p) => !p.reps === !now.reps);
  const whole = planned.reduce((sum, p) => sum + (alike ? size(p) : p.repeats), 0);
  const most = whole * part + 0.001;
  const have = alike ? size(now) : now.repeats;
  if (have <= most) return now;
  if (alike && now.seconds) {
    // Whole steps of 5 seconds
    const seconds = Math.max(5, Math.floor(most / now.repeats / 5) * 5);
    return { ...now, seconds: Math.min(now.seconds, seconds) };
  }
  const repeats = Math.floor((now.repeats * most) / have);
  return { ...now, repeats: Math.max(1, repeats) };
}
