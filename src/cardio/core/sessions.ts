/** Every workout, by its id, and the one timer. */
import { distanceSessions } from "./distance/plans";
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
    ...distanceSessions,
    ...bikeAndClimbSessions,
    ...ladderSessions,
  ].map((s) => [s.id, s]),
);

export function sessionById(id: string): Session {
  const found = SESSIONS[id];
  if (!found) throw new Error(`No workout ${id}`);
  return found;
}

/** These never run as plain minutes: rope, battle ropes, burpees. */
export const ROUNDS_ONLY = /^(jump-rope|battle-rope-.*|burpee)$/;

/** The one timer (13-other-cardio.md, section 4). */
export function timer(pattern: TimerPattern = "30/30", o: TimerOptions = {}): Session {
  const { ex } = o;
  let { easier } = o;
  const steps: Step[] = [];
  let rounds = 0;
  let effort = ex === "walking" ? 2 : 3;
  /* asked for minutes: as many rounds as fill them */
  let fill = 0;
  if (pattern === "minutes" && ROUNDS_ONLY.test(ex || "")) {
    fill = Math.max(1, (o.minutes || 10) - 5);
    pattern = easier ? "20/40" : "30/30";
  }
  if (pattern === "20/40") {
    pattern = "30/30";
    easier = true;
  }
  if (pattern === "minutes") steps.push(st(o.minutes || 10, effort, STEP.go, "work"));
  else {
    const half = pattern === "30/30";
    const hard = half && !!o.hard;
    const work = half ? (easier ? 20 : 30) : 60;
    const gap = half ? 60 - work : 60;
    rounds = o.rounds || fill || (half ? 10 : 5);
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
  if (pattern === "30/30" && easier) pattern = "20/40";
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
