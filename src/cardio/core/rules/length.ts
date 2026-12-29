/** How long the easy workout of a machine is without a plan (6-rules, 2.3 and 2.4). */
import { SESSIONS } from "../sessions";
import type { CardioEntry, Entry, Machine } from "../types";
import { WHY } from "../words";
import { gapSince, level, onMachine, shorter } from "./breaks";
import { isCardio, sorted } from "./effort";
import { LADDER } from "./numbers";

export type Length = 10 | 20 | 30;
export const LENGTHS: readonly Length[] = [10, 20, 30];

/* the easy workouts of each machine. A rower ends at 45 minutes in all (3-rowing, 5) */
const upTo = (most: number) => LADDER.filter((n) => n <= most);
const MINUTES: Record<Machine, readonly number[]> = {
  tread: [...upTo(42), 45],
  ellip: LADDER,
  row: upTo(42),
  bike: [...upTo(42), 45],
  climb: [10, 12, 14, 16, 18, 20, 30],
  run: LENGTHS,
};
/** The stairs have nothing between 20 and 30 minutes, so 30 is only for who taps it. */
const grownTo = (m: Machine) => (m === "climb" ? 20 : Infinity);
/** An empty workout counts up to this, or up to the longest one that was finished. */
const EMPTY_MOST = 30;

/**
 * `min`: the next length. `held`: the length for a day on which something limits the machine, so a
 * step up that nobody has done yet is left out. `why`: only while the change is new.
 */
export function standing(machine: Machine, log: readonly Entry[], today: number) {
  const steps = MINUTES[machine];
  const floor = (min: number) => steps.findLast((n) => n <= min + 1e-9) ?? 10;
  const above = (min: number) => steps.find((n) => n > min) ?? min;
  const below = (min: number) => steps.findLast((n) => n < min) ?? 10;
  let min = 10;
  /** The length before a step up that wasn't done yet. */
  let before: number | null = null;
  let why = "";
  /** "Too hard" makes it lighter until one goes well. `isHard`: the last one was. */
  let light = false;
  let isHard = false;
  let [good, hard, stops, count, longest] = [0, 0, 0, 0, 0];
  let grew = -Infinity;
  /** A day counts once, as in a plan. */
  let counted = -Infinity;
  /** The last workout, when it was a shorter one that somebody chose. */
  let chose = false;
  let easy: { min: number; day: number } | null = null;

  const to = (next: number) => {
    min = next;
    before = null;
    good = 0;
  };
  const up = (next: number, day: number, said: string) => {
    const was = min;
    to(next);
    before = was;
    grew = day;
    why = said;
  };

  function take(e: CardioEntry) {
    const isShorter = chose;
    chose = false;
    why = "";
    isHard = false;
    if (!e.free) count++;
    if (e.hurt) {
      good = 0;
      easy = null;
      return;
    }
    if (e.eased) return;
    isHard = e.feel === "hard" && !e.free;
    if (e.free && e.feel === "hard") return;
    const isDone = e.done >= 0.8 * e.planned;
    const done = e.free ? Math.min(e.done / 60, Math.max(EMPTY_MOST, longest)) : e.planned / 60;
    const len = floor(done);
    // The way back from a pain or a break made it shorter, so it is no workout of this length
    if (!e.free && done < min && (SESSIONS[e.id]?.min ?? 0) > done + 1) return;
    if (len < min) {
      if (e.free) return;
      if (isDone && !isHard) {
        easy = null;
        // One shorter workout is a choice for that day, and the second one is the new length
        if (!isShorter) {
          chose = true;
          return;
        }
      }
      to(len);
    } else if (len > min) {
      if (isDone && !isHard) {
        to(len);
        grew = e.day;
      } else to(Math.max(min, Math.min(len, 30))); // Again, as it was not finished or too hard
    }
    if (len >= min) before = null;
    if (isHard) {
      light = true;
      good = 0;
      easy = null;
      if (++hard < 2 || min === 10) return;
      hard = 0;
      to(below(min));
      why = WHY.stepShorter;
      return;
    }
    hard = 0;
    if (!isDone) {
      good = 0;
      easy = null;
      if (++stops < 3 || min === 10) return;
      stops = 0;
      to(below(min));
      why = WHY.stoppedThree;
      return;
    }
    stops = 0;
    light = false;
    if (!e.free) longest = Math.max(longest, len);
    if (e.day === counted) return;
    counted = e.day;
    good++;
    if (e.feel === "easy" && !e.free) {
      const tapped = LENGTHS.indexOf(min as Length);
      const again = easy?.min === min && e.day - easy.day < 10;
      easy = { min, day: e.day };
      const next = LENGTHS[tapped + 1];
      if (tapped >= 0 && again && next && e.day > grew) {
        up(next, e.day, WHY.easyTwice);
        return;
      }
      // Between the three lengths one is enough for a step
      if (tapped < 0) good = 2;
    } else easy = null;
    const next = above(min);
    if (good < 2 || next === min || next > grownTo(machine)) return;
    // Short walks a step a day at most, everything else a step in 7 days
    const wait = machine === "tread" && min < 20 ? 1 : 7;
    if (e.day - grew < wait) return;
    // Who just did more than that in an empty workout doesn't hear that it gets longer
    up(next, e.day, e.free && e.done / 60 >= next ? "" : WHY.finished(next - min));
  }

  // Read once along the log, so that a long one doesn't make the screen wait
  let [last, lastOwn] = [-Infinity, -Infinity];
  for (const e of sorted(log)) {
    if (e.day > today) continue;
    if (isCardio(e) && e.machine === machine) {
      const g = gapSince(machine, e.day, lastOwn, last);
      const i = g.never ? 0 : level(g.days, e.ill);
      if (i) good = 0;
      if (i >= 2) {
        to(floor(shorter(before ?? min, i)));
        [hard, stops, easy] = [0, 0, null];
      }
      take(e);
    }
    last = e.day;
    if (onMachine(e, machine)) lastOwn = e.day;
  }
  // The first four times on a rower stay at 20 minutes
  const most = machine === "row" && count < 4 ? 20 : Infinity;
  const held = Math.min(before ?? min, most);
  return { min: Math.min(min, most), held, why: min > most ? "" : why, light, isHard };
}
