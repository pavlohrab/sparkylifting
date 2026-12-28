/** A start for everyone (SPEC.md 4.2, 9-start.md 2), and when a test is offered. */
import type { Machine, Me, Start } from "../types";
import { START_WHY } from "../words";

/** After the one-minute ladder, for a machine without a plan. */
export const FIRST: Partial<Record<Machine, string>> = {
  row: "row-r1",
  tread: "tread-walk-10m",
  ellip: "ellip-first10",
  bike: "bike-first",
  climb: "climb-find",
};

type Extra = { t?: number; machine?: Machine; then?: string };
/** First workout, plan, week, the free workouts and why. */
type Answer = readonly [
  session: string,
  program: string | null,
  week: number,
  extra: Extra,
  why: string,
];

const STARTS: Record<Machine, Record<string, Answer>> = {
  row: {
    short: ["row-r1", "row-learn", 1, {}, START_WHY.rowShort],
    never: ["row-r1", "row-learn", 1, {}, START_WHY.rowNever],
    mid: ["row-r2", "row-learn", 3, {}, START_WHY.rowMid],
    long: ["row-r7", "row-fit", 1, {}, START_WHY.rowLong],
  },
  tread: {
    short: ["tread-mini", null, 1, { then: "walk" }, START_WHY.oneMinute],
    mid: ["tread-walk-10m", null, 1, { t: 10, then: "walk" }, START_WHY.walks],
    long: ["tread-steady30", null, 1, { t: 30 }, START_WHY.treadLong],
    run30: ["tread-easyrun", null, 1, { t: 30 }, START_WHY.treadRun30],
  },
  ellip: {
    short: ["ellip-mini", "ellip-1", 1, {}, START_WHY.oneMinute],
    mid: ["ellip-first10", "ellip-1", 1, {}, START_WHY.zeroTo30],
    long: ["ellip-find", "ellip-2", 1, {}, START_WHY.ellipLong],
  },
  bike: {
    short: ["bike-mini", "bike-1", 1, {}, START_WHY.oneMinute],
    mid: ["bike-first", "bike-1", 1, {}, START_WHY.firstRide],
    long: ["bike-first", null, 1, { t: 30 }, START_WHY.firstRide],
  },
  climb: {
    short: ["climb-mini", "climb-16", 1, {}, START_WHY.oneOnOff],
    mid: ["climb-find", null, 1, { t: 12 }, START_WHY.findSteps],
    long: ["climb-find", null, 1, { t: 16 }, START_WHY.findSteps],
  },
  run: {
    short: ["tread-mini", null, 1, { machine: "tread", then: "runs" }, START_WHY.runShort],
    mid: ["runs-1a", "runs", 1, {}, START_WHY.runMid],
    long: ["run-1a", "run", 1, {}, START_WHY.runLong],
    run30: ["run-5k-w1-a", "run-5k", 1, {}, START_WHY.run30],
  },
};
/* answers of an older mock */
const OLD: Record<string, string> = {
  unknown: "short",
  km1: "short",
  slow: "mid",
  under20: "mid",
  km2: "mid",
  walk30: "long",
  min30: "long",
  km5: "long",
};

/** `km1` is the seconds for a hard 1 km: half of it times 1.25 is an easy split. */
export function start(machine: Machine, key: string, { km1 }: { km1?: number } = {}): Start {
  const answers = STARTS[machine];
  const old = OLD[key] ?? "";
  const k = answers[key] ? key : answers[old] ? old : "short";
  const [session, program, week, extra, why] = answers[k]!;
  const me: Start["me"] = {};
  if (machine === "row") {
    if (km1) me.E = Math.round((km1 / 2) * 1.25);
    me.minutes = k === "mid" ? 10 : k === "long" ? 30 : 0;
  }
  const goalMin = k === "short" || k === "never" ? 10 : k === "mid" ? 20 : 30;
  return { session, program, week, machine, key: k, me, why, ...extra, goalMin };
}

/**
 * A test or a distance is offered only to somebody who is close to it. `E` is the easy split,
 * `minutes` the longest without a stop.
 */
export function offerTest(id: string, me: Me = {}): boolean {
  const min = me.minutes;
  if (id === "row-t3")
    return !!me.E && me.E * 10 * 0.93 <= 1500 && (min === undefined || min >= 20);
  if (id === "row-t2") return !!me.E && (min || 0) >= 10;
  if (id === "row-t1" || id === "row-30") return (min || 0) >= (id === "row-30" ? 20 : 10);
  if (id === "climb-find") return (min || 0) >= 5;
  if (id === "run-5k-w8-c") return (min || 0) >= 30;
  return true;
}
