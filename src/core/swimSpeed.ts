/**
 * How the speed parts of a routine go on: short repeats at 90 or 100% with a full rest, and a time
 * for the last one that gets a second faster. The rules and their studies are in the notes of the
 * project. Most of the numbers are our estimate.
 */
import { fitToLevel, intensityOf, PARTS, type SwimLevel } from "./poolParts";
import type { PoolPart, PoolPartId } from "./poolTypes";
import type { DonePart, NextPool, SwimResult } from "./swimTypes";

const MOST_REPEATS = 10;
const MOST_METERS = 250;
/** Speed swims in 7 days that can still make a routine harder. */
const MOST_IN_A_WEEK = 2;
/** More than one stroke, so one time says nothing. */
const MIXED: PoolPartId[] = ["strokes", "medley", "medley2", "mednofly", "medfree", "mednobr"];

export const isSpeed = (part: PoolPart) =>
  !!part.meters && part.meters <= 50 && !part.seconds && !part.reps && intensityOf(part) >= 90;

/** Whether the time of the last repeat is asked for, in place of the time of all of them. */
export const hasLast = (part: PoolPart) =>
  isSpeed(part) && part.meters! >= 25 && !MIXED.includes(part.part) && part.part !== "mednoleg";

export const speedRest = (meters: number) => (meters <= 15 ? 45 : meters <= 25 ? 60 : 120);

/** Whether the time of a card is that of its last repeat. */
export const isLastTime = ({ now }: { now: PoolPart | null }) => !!now && hasLast(now);

/** A full rest, where the part still has the one of the level. A rest of your own stays. */
export function withSpeedRest(part: PoolPart, level: SwimLevel): PoolPart {
  const { usual } = PARTS[part.part];
  const isOurs = [usual, fitToLevel(usual, level)].some(
    ({ restSeconds }) => restSeconds === part.restSeconds,
  );
  if (!isSpeed(part) || !isOurs) return part;
  return { ...part, restSeconds: Math.max(part.restSeconds, speedRest(part.meters!)) };
}

/** The target, when it is still for this stroke, distance, intensity and pool. */
export function targetOf(part: PoolPart, poolMeters?: number): PoolPart["target"] {
  const { target } = part;
  const isSame =
    target &&
    target.part === part.part &&
    target.meters === part.meters &&
    target.intensity === intensityOf(part) &&
    (poolMeters === undefined || target.pool === poolMeters);
  return isSame ? target : undefined;
}

/** What the card and the builder say of a target, or an empty text. */
export function targetText(part: PoolPart): string {
  const target = targetOf(part);
  if (!target) return "";
  return `Aim for ${target.seconds} seconds on the last one.`;
}

const seconds = (n: number) => (n === 1 ? "1 second" : `${n} seconds`);

/** One change of one speed part, in the order of the rules. A pain is handled by `nextPool`. */
export function speedNext(parts: PoolPart[], done: DonePart[], result: SwimResult): NextPool {
  const next = parts.map((part) => ({ ...part }));
  const as = (kind: NextPool["kind"], why: string): NextPool => ({ parts: next, kind, why });
  const same = (why: string) => as("same", why);

  const short = done.filter((part) => !part.ok || part.done < part.repeats);
  if (short.length) {
    let longer: DonePart | undefined;
    for (const [i, part] of next.entries()) {
      const swum = short.find((each) => each.part === part.part && each.meters === part.meters);
      if (!swum || !isSpeed(part)) continue;
      if (part.restSeconds + 15 > speedRest(part.meters!) * 2) continue;
      next[i] = { ...part, restSeconds: part.restSeconds + 15 };
      longer ??= swum;
    }
    if (!longer) return same("You didn’t finish every part, so the routine stays the same.");
    return as(
      "less",
      `You did ${longer.done} of ${longer.repeats}, so next time you rest 15 seconds longer. Everything else stays the same.`,
    );
  }
  if (result.feel === "hard") return same("It felt too hard, so the routine stays the same.");
  const { metersDone, longestIn30Days: longest } = result;
  if (longest > 0 && metersDone > longest * 1.1 && metersDone - longest > 50) {
    return same(
      "This was clearly your longest swim in 30 days, so do it once more before we add anything.",
    );
  }
  if ((result.speedSwims ?? 0) >= MOST_IN_A_WEEK) {
    return same("This was your third speed swim in 7 days, so the routine stays the same.");
  }

  const meters = next.filter(isSpeed).reduce((sum, part) => sum + part.repeats * part.meters!, 0);
  for (const [i, part] of next.entries()) {
    if (!isSpeed(part)) continue;
    const { repeats } = part;
    const last = hasLast(part)
      ? done.find((each) => each.part === part.part && each.meters === part.meters)?.last
      : undefined;
    const target = targetOf(part, result.poolMeters);
    const all = repeats > 1 ? `all ${repeats}` : "it";
    const aim = (time: number) => {
      const about = { part: part.part, meters: part.meters!, intensity: intensityOf(part) };
      next[i] = { ...part, target: { ...about, seconds: time, pool: result.poolMeters ?? 25 } };
    };
    if (last && !target) {
      aim(last);
      return as(
        "up",
        `Your last one took ${seconds(last)}. Next time, swim ${all} in ${seconds(last)} or less.`,
      );
    }
    if (last && target && last > target.seconds) {
      if (target.over) {
        aim(target.seconds + 1);
        return as(
          "less",
          `${seconds(target.seconds)} is still too fast, so next time you aim for ${target.seconds + 1}.`,
        );
      }
      next[i] = { ...part, target: { ...target, over: true } };
      return same(
        `Your last one took ${seconds(last)} and you aim for ${target.seconds}, so nothing changes.`,
      );
    }
    if (last && target && last <= target.seconds - 2) {
      aim(last + 1);
      return as("up", `Your last one took ${seconds(last)}, so next time you aim for ${last + 1}.`);
    }
    // On the target, so an earlier miss is over
    if (last && target?.over) aim(target.seconds);
    if (repeats < MOST_REPEATS && meters + part.meters! <= MOST_METERS) {
      next[i] = { ...next[i]!, repeats: repeats + 1 };
      return as(
        "up",
        `You did all ${repeats}, so next time you swim ${repeats + 1} × ${part.meters} m. Rest ${seconds(part.restSeconds)}.`,
      );
    }
    if (last && target) {
      aim(target.seconds - 1);
      const fewer = Math.min(repeats, Math.max(2, repeats - 2));
      next[i] = { ...next[i]!, repeats: fewer };
      return as(
        "up",
        `You swam the last of ${repeats} in ${seconds(last)}. Next time, swim ${fewer} × ${part.meters} m and aim for ${seconds(target.seconds - 1)}.`,
      );
    }
  }
  const timed = next.some(hasLast);
  return same(
    timed
      ? "The speed parts don’t get longer. Write the time of your last one to get faster."
      : "The speed parts don’t get longer.",
  );
}
