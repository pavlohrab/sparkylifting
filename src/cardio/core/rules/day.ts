/** Where a workout fits in the week, and what the one timer did. */
import { ROUNDS_ONLY } from "../sessions";
import type { DayPlace, Placement, Session, TimerPattern, TimerWork } from "../types";
import { PLACE } from "../words";
import { isHard } from "./effort";

export function canPlace(s: Session, day: DayPlace = {}): Placement {
  const hard = isHard(s) || (!!day.usual && s.min > 1.25 * day.usual);
  const easy = (why: string): Placement => ({ easy: true, why });
  /* legs make every machine easy: effort 2, flat */
  const more = s.steps.some((x) => x.effort > 2 || (x.inc ?? 0) > 0);
  const legs = day.legs
    ? PLACE.legs
    : day.legsPrev
      ? PLACE.legsYesterday
      : day.sore
        ? PLACE.soreLegs
        : day.notRested
          ? PLACE.legsNotRested
          : day.legsNext
            ? PLACE.legsTomorrow
            : "";
  /* even slow stairs are leg work, so after legs they are out as well */
  if (legs && (more || (s.machine === "climb" && !day.legsNext))) return easy(legs);
  if (hard && (day.hardPrev || day.hardNext)) return easy(PLACE.usualHard);
  if (s.machine === "row" && hard && (day.back || day.backPrev)) return easy(PLACE.back);
  return { ok: true };
}

/** What an exercise of the timer may run as. Rope and the like only in rounds. */
export function timerRounds(
  ex?: string,
  { first, easy }: { first?: boolean; easy?: boolean } = {},
): { minutes: boolean; patterns: TimerPattern[] } {
  if (ROUNDS_ONLY.test(ex || ""))
    return { minutes: false, patterns: first || easy ? ["20/40"] : ["30/30", "60/60"] };
  return { minutes: true, patterns: ex === "walking" ? [] : ["30/30", "60/60"] };
}

/** What was done `t` seconds into the timer. Only work counts. */
export function timerEntry(ses: Session, t: number): TimerWork {
  let left = t;
  let sec = 0;
  let sum = 0;
  for (const s of ses.steps) {
    if (s.kind === "work") {
      const did = Math.max(0, Math.min(s.sec, left));
      sec += did;
      sum += did * s.effort;
    }
    left -= s.sec;
  }
  const total = ses.steps.reduce((a, s) => a + s.sec, 0);
  return {
    kind: "timer",
    ex: ses.ex,
    sec: Math.round(sec),
    effort: sec ? Math.round(sum / sec) : ses.effort,
    done: Math.round(Math.min(t, total)),
  };
}
