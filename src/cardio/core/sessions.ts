/** Every workout, by its id, and the one timer. */
import { bikeAndClimbSessions } from "./sessions/other";
import { ellipSessions } from "./sessions/ellip";
import { st } from "./sessions/kit";
import { ladderSessions } from "./sessions/ladder";
import { rowSessions } from "./sessions/row";
import { runSessions } from "./sessions/run";
import { treadSessions } from "./sessions/tread";
import type { Session, Step, TimerOptions, TimerPattern } from "./types";
import { STEP, TIMER_NAME } from "./words";

export const SESSIONS: Readonly<Record<string, Session>> = Object.fromEntries(
  [
    ...treadSessions,
    ...ellipSessions,
    ...rowSessions,
    ...runSessions,
    ...bikeAndClimbSessions,
    ...ladderSessions,
  ].map((s) => [s.id, s]),
);

export function sessionById(id: string): Session {
  const found = SESSIONS[id];
  if (!found) throw new Error(`No workout ${id}`);
  return found;
}

/** The one timer (13-other-cardio.md, section 4). */
export function timer(pattern: TimerPattern = "30/30", o: TimerOptions = {}): Session {
  const { ex, easier } = o;
  const steps: Step[] = [];
  let rounds = 0;
  let effort = ex === "walking" ? 2 : 3;
  if (pattern === "minutes") steps.push(st(o.minutes || 10, effort, STEP.go, "work"));
  else {
    const half = pattern === "30/30";
    const hard = half && !!o.hard;
    const work = half ? (easier ? 20 : 30) : 60;
    const gap = half ? 60 - work : 60;
    rounds = o.rounds || (half ? 10 : 5);
    if (hard) effort = 4;
    steps.push(st(hard && !o.lifted ? 8 : 3, 1, STEP.easyMoving, "warm"));
    for (let i = 0; i < rounds; i++)
      steps.push(
        st(work / 60, effort, STEP.go, "work"),
        st(gap / 60, half ? 0 : 1, half ? STEP.restShort : STEP.walk, "rest"),
      );
    steps.push(st(hard ? 3 : 2, 1, STEP.easyMoving, "cool"));
  }
  const sec = steps.reduce((a, s) => a + s.sec, 0);
  return {
    id: `timer-${pattern.replace("/", "-")}`,
    machine: "timer",
    ex,
    name: o.name || TIMER_NAME,
    pattern,
    rounds,
    effort,
    work: steps.filter((s) => s.kind === "work").reduce((a, s) => a + s.sec, 0),
    min: Math.round(sec / 0.6) / 100,
    who: "beginner",
    steps,
  };
}
