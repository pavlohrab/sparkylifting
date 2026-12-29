/**
 * A person's steady pace, and how the next swim of a pool routine gets a little longer or faster,
 * ported from our prototype. A comeback swim never goes through `nextPool`, because its stage says
 * what it is.
 */
import { intensityOf, PARTS, partText, type SwimLevel } from "./poolParts";
import type { Goal, PoolPart, PoolPartId } from "./poolTypes";
import { isSpeed, speedNext } from "./swimSpeed";
import type { Feel } from "./workoutTypes";

/** `last`: the seconds of the last repeat of a speed part. */
export type DonePart = PoolPart & { done: number; ok: boolean; last?: number };
export type SwimResult = {
  feel: Feel | null;
  hurt: string | null;
  metersDone: number;
  longestIn30Days: number;
  level: SwimLevel;
  goal?: Goal;
  poolMeters?: number;
  /** The speed swims in the 7 days before this one. */
  speedSwims?: number;
};
export type NextPool = { parts: PoolPart[]; kind: "up" | "same" | "less"; why: string };

/** A medley swims each stroke for a set length, so it never gets longer repeats. */
const MEDLEYS: PoolPartId[] = [
  "strokes",
  "medley",
  "medley2",
  "mednofly",
  "medfree",
  "mednobr",
  "mednoleg",
];

/**
 * Seconds per 100 m, from a 200 m and a 400 m swum as fast as you can, both in seconds
 * (Wakayoshi 1993).
 */
export function steadyPace(t200: number, t400: number): number {
  return Math.round((t400 - t200) / 2);
}

function amount({ part, meters, seconds, reps }: PoolPart): string {
  if (reps) {
    const word: Partial<Record<PoolPartId, string>> = {
      lunge: "lunges",
      easythrow: "throws",
      shoot: "shots",
      pickup: "pickups",
      fake: "rises",
      pass: "passes",
    };
    return `${reps} ${word[part] ?? "jumps"}`;
  }
  if (seconds) {
    const [minutes, left] = [Math.floor(seconds / 60), seconds % 60];
    if (!left) return `${minutes} min`;
    return minutes ? `${minutes}:${String(left).padStart(2, "0")}` : `${seconds} s`;
  }
  return `${meters} m`;
}

/** The repeats and their length, such as `4 × 25 m`. */
export const amountsText = (part: PoolPart) =>
  (part.repeats > 1 ? `${part.repeats} × ` : "") + amount(part);

/** How much of a part there is, such as `4 × 25 m, 70%`. */
export const doseText = (part: PoolPart) => `${amountsText(part)}, ${intensityOf(part)}%`;

const name = (part: PoolPart) => partText(part).name.toLowerCase();

/** The most repeats that a part grows to: 1.6 times the usual ones. */
export const mostRepeats = (part: PoolPartId): number => Math.ceil(PARTS[part].usual.repeats * 1.6);

/** One change for each swim: more repeats, then less rest, then longer repeats. */
function grown(parts: PoolPart[], level: SwimLevel): NextPool {
  const next = parts.map((part) => ({ ...part }));
  const up = (why: string): NextPool => ({ parts: next, kind: "up", why });
  const hard = next.filter((part) => !PARTS[part.part].fixed);

  for (const part of hard) {
    if (part.repeats < mostRepeats(part.part)) {
      part.repeats++;
      return up(`You finished everything, so ${name(part)} gets one more: ${doseText(part)}.`);
    }
  }
  for (const part of hard) {
    // At least half of the usual rest, and never under 10 seconds.
    const least = Math.max(10, Math.round(PARTS[part.part].usual.restSeconds / 2 / 5) * 5);
    if (part.restSeconds > least) {
      part.restSeconds -= 5;
      return up(
        `You finished everything, so you rest ${part.restSeconds} seconds in ${name(part)}.`,
      );
    }
  }
  if (level < 400) {
    for (const part of hard) {
      const { meters, seconds } = part;
      if (!meters || seconds || meters >= level) continue;
      if (PARTS[part.part].group !== "Swimming" || MEDLEYS.includes(part.part)) continue;
      part.repeats = Math.max(2, Math.floor(part.repeats / 2));
      part.meters = meters * 2;
      part.restSeconds = 30;
      return up(
        `You need little rest now, so ${name(part)} gets longer repeats: ${doseText(part)}, with 30 seconds of rest again.`,
      );
    }
  }
  return {
    parts: next,
    kind: "same",
    // The pace test is 400 m without stopping
    why: `This routine doesn’t get any longer. Choose a harder one${level < 400 ? "" : ", or do the pace test"}.`,
  };
}

/** The routine for next time, from what was swum this time. */
export function nextPool(parts: PoolPart[], done: DonePart[], result: SwimResult): NextPool {
  const same = (why: string): NextPool => ({
    parts: parts.map((part) => ({ ...part })),
    kind: "same",
    why,
  });

  if (result.hurt) {
    const where = result.hurt.toLowerCase();
    const shorter = parts.map((part) =>
      // An easy part that the person made harder gets shorter too
      PARTS[part.part].fixed && intensityOf(part) <= intensityOf(PARTS[part.part].usual)
        ? { ...part }
        : { ...part, repeats: Math.min(part.repeats, Math.max(2, Math.floor(part.repeats * 0.7))) },
    );
    const hurt = `Your ${where === "something else" ? "body" : where} hurt`;
    // A part of one or two repeats stays as it is, and then nothing got shorter.
    if (shorter.every((part, i) => part.repeats === parts[i]!.repeats)) {
      return same(`${hurt}, so we add nothing.`);
    }
    return {
      parts: shorter,
      kind: "less",
      why: `${hurt}, so the hard parts are shorter next time.`,
    };
  }
  if (result.goal === "speed" && parts.some(isSpeed)) return speedNext(parts, done, result);
  if (done.some((part) => !part.ok || part.done < part.repeats)) {
    return same("You didn’t finish every part, so the routine stays the same.");
  }
  if (result.feel === "hard") return same("It felt too hard, so the routine stays the same.");

  // No study of this limit in swimmers. It is borrowed from runners (Schuster Brandt Frandsen 2025).
  const { metersDone, longestIn30Days: longest } = result;
  if (longest > 0 && metersDone > longest * 1.1 && metersDone - longest > 50) {
    return same(
      "This was clearly your longest swim in 30 days, so do it once more before we add anything.",
    );
  }
  return grown(parts, result.level);
}
