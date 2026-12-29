/**
 * How the speed parts of a routine go on: short repeats at 90 or 100% with a full rest, and a time
 * for the last one that gets a second faster. The rules and their studies are in the notes of the
 * project. Most of the numbers are our estimate.
 */
import { fitToLevel, intensityOf, PARTS, partText, type SwimLevel } from "./poolParts";
import type { PoolPart, PoolPartId } from "./poolTypes";
import type { DonePart, NextPool, SwimResult } from "./swimTypes";

const MOST_REPEATS = 10;
const MOST_METERS = 250;
/** Speed swims in 7 days that can still make a routine harder. */
export const MOST_IN_A_WEEK = 2;
/** More than one stroke, so one time says nothing. */
const MIXED: PoolPartId[] = ["strokes", "medley", "medley2", "mednofly", "medfree", "mednobr"];

export const isSpeed = (part: PoolPart) =>
  !!part.meters && part.meters <= 50 && !part.seconds && !part.reps && intensityOf(part) >= 90;

/** Whether the time of the last repeat is asked for, in place of the time of all of them. */
export const hasLast = (part: PoolPart) =>
  isSpeed(part) && part.meters! >= 25 && !MIXED.includes(part.part) && part.part !== "mednoleg";

export const speedRest = (meters: number) => (meters <= 15 ? 45 : meters <= 25 ? 60 : 120);

/**
 * Whether the time of a card is that of its last repeat. A part that is written with less than 25 m
 * and gets a whole length in a public pool has no target, so its time isn't asked for.
 */
export const isLastTime = (card: { now: PoolPart | null; planned?: PoolPart; ofAll?: boolean }) =>
  !!card.now && !card.ofAll && hasLast(card.now) && (card.planned?.meters ?? 25) >= 25;

/**
 * A full rest, where the part still has the one of the level. A rest of your own stays. `was`: the
 * part before a change by hand.
 */
export function withSpeedRest(part: PoolPart, level: SwimLevel, was = part): PoolPart {
  const { usual } = PARTS[part.part];
  const ours = [usual, fitToLevel(usual, level)].map(({ restSeconds }) => restSeconds);
  if (isSpeed(was) && was.meters !== part.meters) ours.push(speedRest(was.meters!));
  const isOurs = ours.includes(part.restSeconds);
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
export function targetText(part: PoolPart, poolMeters: number): string {
  const target = targetOf(part, poolMeters);
  if (!target) return "";
  return `Aim for ${target.seconds} seconds on the last one.`;
}

const seconds = (n: number) => (n === 1 ? "1 second" : `${n} seconds`);

/** What was swum of the part at `index`. The same part can be there twice. */
function swumOf(parts: PoolPart[], done: DonePart[], index: number): DonePart | undefined {
  const { part, meters } = parts[index]!;
  const isIt = (each: DonePart | undefined) => each?.part === part && each.meters === meters;
  return done.length === parts.length && isIt(done[index]) ? done[index] : done.find(isIt);
}

const size = ({ repeats, meters }: PoolPart) => repeats * meters!;

/** Whether no speed part of these can get another repeat. */
export function isFull(parts: PoolPart[]): boolean {
  const speed = parts.filter(isSpeed);
  const meters = speed.reduce((sum, part) => sum + size(part), 0);
  return (
    speed.length > 0 &&
    speed.every((part) => part.repeats >= MOST_REPEATS || meters + part.meters! > MOST_METERS)
  );
}

/** One change of one speed part, in the order of the rules. A pain is handled by `nextPool`. */
export function speedNext(parts: PoolPart[], done: DonePart[], result: SwimResult): NextPool {
  const next = parts.map((part) => ({ ...part }));
  const as = (kind: NextPool["kind"], why: string): NextPool => ({ parts: next, kind, why });
  const same = (why: string) => as("same", why);

  const isShort = (part: DonePart) => !part.ok || part.done < part.repeats;
  if (done.some(isShort)) {
    let longer: DonePart | undefined;
    for (const [i, part] of next.entries()) {
      const swum = swumOf(parts, done, i);
      // One that was skipped says nothing about the rest
      if (!swum?.done || !isShort(swum) || !isSpeed(part)) continue;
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
    return same("That makes more than 2 speed swims in 7 days, so the routine stays the same.");
  }

  // The shortest one first, else the others would never get their turn
  const speed = [...next.entries()]
    .filter(([, part]) => isSpeed(part))
    .sort(([, a], [, b]) => size(a) - size(b));
  const meters = speed.reduce((sum, [, part]) => sum + size(part), 0);
  for (const [i, part] of speed) {
    const { repeats } = part;
    const last = hasLast(part) ? swumOf(parts, done, i)?.last : undefined;
    const target = targetOf(part, result.poolMeters);
    const which = speed.length > 1 ? ` This is for ${partText(part).name.toLowerCase()}.` : "";
    const aim = (time: number) => {
      const about = { part: part.part, meters: part.meters!, intensity: intensityOf(part) };
      next[i] = { ...part, target: { ...about, seconds: time, pool: result.poolMeters ?? 25 } };
    };
    if (last && !target) {
      aim(last);
      return as(
        "up",
        `Your last one took ${seconds(last)}. Aim for that or less next time.${which}`,
      );
    }
    if (last && target && last > target.seconds) {
      if (target.over) {
        aim(target.seconds + 1);
        return as(
          "less",
          `${seconds(target.seconds)} is still too fast, so next time you aim for ${target.seconds + 1}.${which}`,
        );
      }
      next[i] = { ...part, target: { ...target, over: true } };
      return same(
        `Your last one took ${seconds(last)}, so next time you aim for ${target.seconds} again.${which}`,
      );
    }
    if (last && target && last <= target.seconds - 2) {
      aim(last + 1);
      return as(
        "up",
        `Your last one took ${seconds(last)}, so your aim goes from ${target.seconds} to ${last + 1}.${which}`,
      );
    }
    // On the target, so an earlier miss is over
    if (last && target?.over) aim(target.seconds);
    if (repeats < MOST_REPEATS && meters + part.meters! <= MOST_METERS) {
      next[i] = { ...next[i]!, repeats: repeats + 1 };
      return as(
        "up",
        `You did ${repeats > 1 ? `all ${repeats}` : "it"}, so next time you swim ${repeats + 1} × ${part.meters} m. Rest ${seconds(part.restSeconds)}.${which}`,
      );
    }
    if (last && target) {
      aim(target.seconds - 1);
      const fewer = Math.min(repeats, Math.max(2, repeats - 2));
      next[i] = { ...next[i]!, repeats: fewer };
      return as(
        "up",
        `You swam the last of ${repeats} in ${seconds(last)}. Next time, swim ${fewer} × ${part.meters} m and aim for ${seconds(target.seconds - 1)}.${which}`,
      );
    }
  }
  if (result.wasFull) return same("The routine stays the same.");
  const timed = next.some(hasLast);
  return same(
    timed
      ? "The speed parts are long enough now. Write the time of your last one, and you get a time to aim for."
      : "The speed parts are long enough now, so the routine stays the same.",
  );
}
