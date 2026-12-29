/**
 * The distance plans (5-race.md, section 3): three runs a week, the easy one, the one with harder
 * parts and the long one. The optional fourth run is left out.
 */
import { ER, I4, JOG, rep, session, st, TE } from "../sessions/kit";
import { settings } from "../rules/settings";
import type { CardioEntry, Me, PlanWeek, Program, Session, Speed, Step, StepKind } from "../types";
import { STEP, type Title } from "../words";
import { DISTANCE, SESSION } from "./words";

/** Kilometres an hour that the lists are worked out with, the app's own easy speed. */
export const LIST_PACE = 7;

/** Run B: repeats of minutes at an effort with easy minutes after each, or easy with strides. */
type B =
  | { n: number; len: number; effort: 3 | 4; rest: number; total: number }
  | { strides: number }
  | { short: number };
/** Kilometres of run A, run B, kilometres of the long run. */
export type Row = readonly [a: number, b: B, far: number];

const blocks = (n: number, len: number, effort: 3 | 4, total: number, rest = 2): B => ({
  n,
  len,
  effort,
  rest,
  total,
});
const strides = (min: number): B => ({ strides: min });

export const TEN: readonly Row[] = [
  [4, blocks(3, 5, 3, 36), 6.5],
  [4, blocks(4, 5, 3, 43), 7],
  [5, blocks(5, 3, 4, 40), 7.5],
  [4, strides(25), 6],
  [5, blocks(6, 3, 4, 45), 8],
  [5, blocks(4, 5, 4, 45, 2.5), 8.5],
  [6, blocks(5, 4, 4, 45), 9],
  [6, blocks(3, 8, 3, 45), 9.5],
  [5, blocks(4, 3, 4, 35), 6.5],
  [3, blocks(3, 2, 4, 27), 10],
];
/* for a longest run of 5 to 6 km, before week 1: its other runs, with long runs of 5.5 and 6 km */
export const TEN_FIRST: readonly Row[] = [
  [4, TEN[0]![1], 5.5],
  [4, TEN[0]![1], 6],
];

const r = (min: number, effort: number, name: string, kind: StepKind, speed: Speed) =>
  st(min, effort, name, kind, { speed, inc: 0, run: true });

export const HALF: readonly Row[] = [
  [5, blocks(3, 8, 3, 45), 11],
  [6, blocks(4, 6, 4, 47), 12],
  [6, blocks(3, 10, 3, 51), 13],
  [5, strides(30), 10],
  [7, blocks(4, 7, 4, 51), 14],
  [7, blocks(3, 12, 3, 57), 15],
  [8, blocks(4, 8, 4, 55), 16.5],
  [6, strides(30), 12],
  [8, blocks(2, 20, 3, 60, 2.5), 18],
  [8, blocks(4, 8, 4, 55), 19.5],
  [6, blocks(3, 8, 3, 45), 12],
  [4, blocks(3, 4, 3, 33), 21.1],
];
/* for who runs twice a week: a third, short run of 15 and then 20 minutes */
export const HALF_FIRST: readonly Row[] = [
  [5, { short: 15 }, 11],
  [5, { short: 20 }, 11],
];

export const FULL: readonly Row[] = [
  [7, blocks(3, 10, 3, 51), 16],
  [8, blocks(4, 7, 4, 51), 17.5],
  [8, blocks(3, 12, 3, 57), 19],
  [6, strides(35), 14],
  [8, blocks(4, 8, 4, 55), 20.5],
  [9, blocks(2, 20, 3, 60, 2.5), 22],
  [9, blocks(4, 8, 4, 55), 24],
  [7, strides(35), 17],
  [10, blocks(3, 15, 3, 66), 26],
  [10, blocks(4, 8, 4, 55), 20],
  [10, blocks(2, 25, 3, 70, 2.5), 28],
  [8, strides(35), 22],
  [10, blocks(3, 15, 3, 66), 30],
  [10, blocks(4, 8, 4, 55), 22],
  [10, blocks(2, 25, 3, 70, 2.5), 32],
  [8, blocks(3, 10, 3, 51), 22],
  [6, blocks(3, 8, 3, 45), 14],
  [4, blocks(3, 4, 3, 33), 42.2],
];

/** A run of a distance at the easy pace of `me`: 5 minutes very easy, then easy. */
export function distanceSteps(km: number, me: Me): Step[] {
  const v = me.easyrun ?? LIST_PACE;
  const start = r(5, 1, STEP.easyStart, "warm", JOG);
  /* at the speed that is shown, which is a walk where the jog would be too slow */
  const rest = Math.max(1 / 60, (km - (5 / 60) * settings(start, me).speed!) / v);
  return [start, r(rest * 60, 2, STEP.easyRun, "work", ER)];
}

function bSteps(b: B): Step[] {
  if ("short" in b)
    return [r(5, 1, STEP.easyStart, "warm", JOG), r(b.short - 5, 2, STEP.easyRun, "work", ER)];
  if ("strides" in b) {
    /* four strides of 20 s with 100 s easy, in the second half */
    const warm = Math.max(10, b.strides / 2);
    return [
      r(warm, 2, STEP.easyRun, "warm", ER),
      ...rep(4, () => [
        r(1 / 3, 4, STEP.quickRelaxed, "work", I4),
        r(5 / 3, 2, STEP.easy, "easy", ER),
      ]),
      r(b.strides - warm - 8, 2, STEP.easy, "cool", ER),
    ];
  }
  const speed = b.effort === 4 ? I4 : TE;
  return [
    r(10, 2, STEP.easyRun, "warm", ER),
    ...rep(b.n, () => [
      r(b.len, b.effort, b.effort === 4 ? STEP.fast : STEP.steady, "work", speed),
      r(b.rest, 1, STEP.walkOrJog, "easy", JOG),
    ]),
    r(b.total - 10 - b.n * (b.len + b.rest), 1, STEP.easy, "cool", JOG),
  ];
}
const bName = (b: B) =>
  "short" in b
    ? SESSION.short
    : "strides" in b
      ? SESSION.strides
      : b.effort === 4
        ? SESSION.hard
        : SESSION.steady;

/** What a session of these plans is made of, for the limits of the day. */
export type Part = { plan: string; week: number; kind: "a" | "b" | "long"; km?: number };

export const parts: Record<string, Part> = {};
export const distanceSessions: Session[] = [];
export const distancePlans: Program[] = [];

/** The plans that are offered by a door only, and are in no list. */
export const hidden = new Set<string>();
export const isDistance = (id: string) => distancePlans.some((p) => p.id === id);

/**
 * A distance plan also counts a run by the distance that was typed in, which can be reached before
 * the time is over. A day that was shortened is measured against itself, not against the list.
 */
export function reached(e: CardioEntry): boolean {
  if (e.done >= 0.8 * e.planned) return true;
  const all = (e as { all?: CardioEntry["steps"] }).all ?? e.steps;
  const km = all.reduce((a, s) => a + ((s.speed ?? 0) * s.sec) / 3600, 0);
  return !!e.km && km > 0 && e.km >= 0.8 * km;
}

function plan(id: string, rows: readonly Row[], isHidden = false) {
  if (isHidden) hidden.add(id);
  const [name, line] = DISTANCE[id] as Title;
  const weeks: PlanWeek[] = rows.map(([a, b, far], i) => {
    const week = i + 1;
    const text = SESSION.line(week, name);
    const add = (x: string, kind: Part["kind"], title: string, steps: Step[], km?: number) => {
      const sid = `${id}-w${week}-${x}`;
      distanceSessions.push(session(sid, "run", [title, text], "some", steps));
      parts[sid] = { plan: id, week, kind, km };
      return sid;
    };
    const s = [
      add("a", "a", SESSION.easy(a), distanceSteps(a, {}), a),
      add("b", "b", bName(b), bSteps(b)),
      add("c", "long", SESSION.long(far), distanceSteps(far, {}), far),
    ];
    /* the lighter weeks */
    return "strides" in b ? { light: true, s } : { s };
  });
  /* the long run has to be done: with two runs a week run A is left out */
  distancePlans.push({ id, machine: "run", name, line, weeks, rule: { must: 2 } });
}

plan("run-10", TEN);
plan("run-10-start", [...TEN_FIRST, ...TEN], true);
/* from a longest run of 7.5 km, on the way to 21 km */
plan("run-10-late", TEN.slice(4), true);
plan("run-21", HALF);
plan("run-21-start", [...HALF_FIRST, ...HALF], true);
plan("run-42", FULL);
