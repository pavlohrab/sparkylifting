/** A plan, worked out from the log every time. */
import { at } from "../at";
import { isDistance, reached } from "../distance/plans";
import { SESSIONS } from "../sessions";
import type { CardioEntry, Entry, NextKind, Program, Session } from "../types";
import { WHY } from "../words";
import { backWeek, gap, level, onMachine } from "./breaks";
import { idOf, isCardio } from "./effort";
import { stepsOf } from "./muscles";
import { loads } from "./pain";

export const good = (e: Entry) =>
  e.kind === undefined && !e.hurt && !e.eased && e.feel !== "hard" && e.done >= 0.8 * e.planned;

/* 80% of the running where the workout has runs, otherwise of the time */
function enough(e: CardioEntry, s: Session | undefined): boolean {
  if (e.steps && s?.steps.some((x) => x.run)) {
    const sum = (list: { run?: boolean; sec: number }[]) =>
      list.filter((x) => x.run).reduce((a, x) => a + x.sec, 0);
    return (
      sum(stepsOf(e)) >= 0.8 * sum(s.steps) &&
      (e.done >= 0.8 * e.planned || e.steps.length < s.steps.length)
    );
  }
  return e.done >= 0.8 * e.planned;
}

export type Last = { row: number; kind: NextKind; why: string };

/* after "Too hard" the workouts are only easy ones, and an eased one counts for nothing else. Two of
   them in a row that weren't "Too hard" end it, so nobody stays at the light version for good */
export function lighterDone(
  st: { max: number | null; light: number; notch: number },
  e: CardioEntry,
): boolean {
  if (!st.max) return false;
  st.light = e.feel !== "hard" && e.done >= 0.8 * e.planned ? st.light + 1 : 0;
  if (st.light < 2) return false;
  st.light = 0;
  st.max = null;
  st.notch = 0;
  return true;
}

export function replay(p: Program, start: number, log: readonly Entry[], skip = 0) {
  const n = p.weeks.length;
  const st = {
    week: Math.max(1, Math.min(n, start)),
    done: [] as boolean[],
    tried: [] as boolean[],
    starts: {} as Record<number, number>,
    bounced: {} as Record<number, boolean>,
    notch: 0,
    hard: 0,
    hard1: 0,
    max: null as number | null,
    light: 0,
    skip: [] as boolean[],
    queue: [] as string[],
    stops: {} as Record<string, number>,
    short: false,
    over: false,
    used: 0,
    last: { row: 11, kind: "go", why: WHY.nextOfPlan } as Last,
    seen: [] as Entry[],
    /** The workouts that took the plan on. */
    counted: [] as Entry[],
  };
  st.starts[st.week] = 1;
  const week = () => at(p.weeks, st.week - 1);
  const goto = (to: number) => {
    const w = Math.max(1, Math.min(n, to));
    st.done = [];
    st.tried = [];
    st.skip = [];
    if (w === st.week) return;
    /* a week counts as started when it is reached from below, so going back never counts against it */
    if (w > st.week) {
      st.starts[w] = (st.starts[w] || 0) + 1;
      if (st.starts[w] === 3 && !st.bounced[w]) {
        st.bounced[w] = true;
        st.last = { row: 9, kind: "back", why: WHY.thirdStart };
        return;
      }
    }
    st.week = w;
  };
  /* B and one other; in week 12 of the run plan all three */
  const satisfied = () => {
    const wk = week();
    const count = st.done.filter(Boolean).length;
    return wk.all
      ? count === 3
      : count >= 2 && (p.rule.must === undefined || !!st.done[p.rule.must]);
  };
  const advance = () => {
    const missed = week().s.filter((id, i) => !st.done[i] && /ellip-(find|steady30)$/.test(id));
    if (st.week === n) {
      st.over = true;
      return;
    }
    st.last = { row: 10, kind: "up", why: WHY.weekCounts };
    goto(st.week + 1);
    st.queue.push(...missed);
  };
  /** A distance plan ends after 30 days without it, and is chosen anew. */
  const lay = (hist: readonly Entry[], day: number) => {
    const own = hist.filter((e) => p.weeks.some((w) => w.s.includes(idOf(e)))).at(-1);
    return !!own && day - own.day >= 30;
  };
  const breakAt = (day: number, hist: readonly Entry[], ill?: boolean) => {
    const g = gap(p.machine, hist, day);
    if (isDistance(p.id) && lay(hist, day)) {
      goto(1);
      st.queue = [];
      st.notch = 0;
      st.hard = 0;
      return 4;
    }
    /* a distance plan goes on after a week or two, and two weeks back after more (5-race.md) */
    const i = g.never ? 0 : isDistance(p.id) ? (g.days >= 14 ? 2 : 0) : level(g.days, ill);
    if (!i) return 0;
    goto(Math.min(st.week, backWeek(st.week, i)));
    st.queue = [];
    if (p.machine === "row" && i >= 2) st.queue = ["row-r3", "row-r5"];
    if (i === 4 && p.id === "ellip-1") st.queue = [at(at(p.weeks, 0).s, 0), "ellip-find"];
    if (i === 4 && p.id === "ellip-2") st.queue = ["ellip-find"];
    st.notch = 0;
    st.hard = 0;
    return i;
  };
  /* all three had their turn: on to the next week, or once more with what is missing */
  const turn = () => {
    if (!week().s.every((_, i) => st.done[i] || st.tried[i])) return;
    if (satisfied()) advance();
    else {
      st.tried = [];
      st.skip = [];
    }
  };
  for (const [k, e] of log.entries()) {
    if (st.over) break;
    if (k < skip) {
      st.seen = [...st.seen, e];
      continue;
    }
    st.used = k + 1;
    const hist = st.seen;
    /* row-30 stands in for the 5 km test */
    const own = idOf(e);
    const eid = own === "row-30" && p.id === "row-5k" ? "row-t3" : own;
    const mine = st.queue.includes(eid) || p.weeks.some((w) => w.s.includes(eid));
    /* an empty workout ends a break, so the way back is worked out there */
    const isEmpty = isCardio(e) && !!e.free && onMachine(e, p.machine);
    if (mine || isEmpty) breakAt(e.day, hist, e.ill);
    st.seen = [...hist, e];
    if (e.hurt) {
      /* running: the first time back after a pain is one week back, and nothing else */
      if (p.machine === "run" && e.better === "gone" && loads("run", e.hurt)) goto(st.week - 1);
      if (mine) st.last = { row: 2, kind: "same", why: WHY.painDoesNotCount };
      st.light = 0;
      continue;
    }
    if (!mine || !isCardio(e)) continue;
    /* a day gives one step at most, as in the pool and in lifting */
    const isDone = isDistance(p.id) ? reached(e) : enough(e, SESSIONS[e.id]);
    const isGood = !e.eased && e.feel !== "hard" && isDone;
    if (isGood && st.counted.at(-1)?.day === e.day) {
      /* a lighter one keeps its own reason */
      if (!st.notch) st.last = { row: 11, kind: "same", why: WHY.oneADay };
      continue;
    }
    const queued = st.queue[0] === eid;
    const inWeek = (w: number) => at(p.weeks, w - 1).s.includes(eid);
    let slot = week().s.findIndex((id, i) => id === eid && !st.done[i]);
    if (
      !queued &&
      slot < 0 &&
      st.week < n &&
      inWeek(st.week + 1) &&
      !inWeek(st.week) &&
      satisfied()
    ) {
      advance();
      slot = week().s.indexOf(eid);
    }
    if (!queued && slot < 0 && !inWeek(st.week)) continue;
    if (slot >= 0) st.tried[slot] = true;
    if (e.eased) {
      if (lighterDone(st, e)) st.hard = 0;
      st.last = { row: 6, kind: "go", why: WHY.planGoesOn };
      if (slot >= 0) {
        st.skip[slot] = true;
        turn();
      }
      continue;
    }
    if (e.feel === "hard") {
      st.hard++;
      st.notch = -1;
      st.light = 0;
      if (st.week === 1) {
        st.hard1++;
        st.max = 2;
        st.last = {
          row: 8,
          kind: "lighter",
          why: st.hard1 >= 4 ? WHY.staysHard : WHY.firstWeekHard,
        };
      } else if (st.hard >= 2) {
        st.hard = 0;
        st.last = { row: 8, kind: "back", why: WHY.weekBack };
        goto(st.week - 1);
      } else st.last = { row: 8, kind: "down", why: WHY.lighter };
      continue;
    }
    st.hard = 0;
    if (!isDone) {
      const stops = (st.stops[eid] || 0) + 1;
      st.stops[eid] = stops;
      st.short = stops >= 3;
      st.last = {
        row: 7,
        kind: st.short ? "lighter" : "same",
        why: st.short ? WHY.stoppedThree : WHY.stoppedRepeat,
      };
      continue;
    }
    st.notch = 0;
    st.max = null;
    st.short = false;
    st.stops[eid] = 0;
    st.last =
      e.feel === "easy"
        ? { row: 10, kind: "go", why: WHY.easyOn }
        : { row: 11, kind: "go", why: WHY.nextOfPlan };
    if (queued || slot >= 0) st.counted.push(e);
    if (queued) {
      st.queue.shift();
      if (slot < 0) continue;
    }
    if (slot >= 0) {
      st.done[slot] = true;
      turn();
    }
  }
  return Object.assign(st, { breakAt, lay });
}

export type Replay = ReturnType<typeof replay>;

export const slotOf = (p: Program, st: Replay) => {
  const all = [...at(p.weeks, st.week - 1).s.keys()];
  const i = all.find((i) => !st.done[i] && !st.skip[i]) ?? all.find((i) => !st.done[i]) ?? 0;
  return { week: st.week, index: i, id: st.queue[0] || at(at(p.weeks, st.week - 1).s, i) };
};
