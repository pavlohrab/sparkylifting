/** What the next workout aims at: the new Steady, and whether a locked one is open. */
import type { CardioEntry, Entry, Machine, Needs } from "../types";
import { isCardio, sorted } from "./effort";

/**
 * Steady after the last workout on this machine. It is a bike level, stair steps a minute (24 and
 * up) or a stair level (under 24). Anything else, as on a knob, stays.
 */
export function nextSteady<T>(machine: Machine, steady: T, history: readonly Entry[]): T | number {
  if (typeof steady !== "number") return steady;
  const own = sorted(history)
    .filter(isCardio)
    .filter((e) => e.machine === machine);
  const newest = own.at(-1);
  /* a lighter day changes nothing, and a test sets Steady itself */
  if (!newest || newest.eased || /-(first|find)$/.test(newest.id)) return steady;
  const notch = machine === "climb" && steady >= 24 ? 3 : 1;
  const low = notch === 3 ? 24 : 1;
  const high = machine === "bike" ? 20 : Infinity;
  if (newest.feel === "hard") return Math.max(low, steady - notch);
  let easy = 0;
  for (const e of [...own].reverse()) {
    if (e.eased) continue;
    if (e.feel !== "easy" || e.hurt || e.done < 0.8 * e.planned) break;
    easy++;
  }
  /* every second "Too easy" in a row */
  return easy && easy % 2 === 0 ? Math.min(high, steady + notch) : steady;
}

/** Is a locked bike or stair workout, or a plan, open? `key` is the answer to "How long can you go". */
export function met(
  s: { machine: string; needs?: Needs | null },
  log: readonly Entry[],
  key?: string,
): boolean {
  const g = s.needs?.gate;
  if (!g) return !s.needs;
  const own: CardioEntry[] = log.filter(isCardio).filter((e) => e.machine === s.machine && !e.hurt);
  const long = key === "long";
  if (g.one) {
    const one = g.one;
    return (
      long ||
      key === "mid" ||
      own.some((e) => (one <= 5 ? /-mini-[78]$/ : /-mini-8$/).test(e.id) && e.done >= one * 60) ||
      own.some((e) => e.done >= one * 60 && /climb-(easy|floors|steady)/.test(e.id))
    );
  }
  if (g.rides) return own.length >= g.rides;
  if (g.after && !g.after.every((id) => own.filter((e) => e.id === id).length >= (g.times || 1)))
    return false;
  const easy = g.easy;
  return (
    !easy || long || own.some((e) => e.done >= easy * 60 * 0.95 && e.feel && e.feel !== "hard")
  );
}
