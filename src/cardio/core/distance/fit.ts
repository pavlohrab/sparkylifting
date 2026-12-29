/**
 * The limits of a day for the distance plans, and their doors. Everything is read from the runs that
 * were saved, also the ones of no plan.
 */
import { hasRun } from "../rules/muscles";
import { loads } from "../rules/pain";
import type { CardioEntry, Entry, Me, Session } from "../types";
import { distancePlans, distanceSteps, LIST_PACE, parts } from "./plans";
import { DOOR, SESSION } from "./words";

type Run = { day: number; km: number; hurt: boolean; typed: number | null };

/** The planned distance of a saved run, at the speeds that it was shown with. */
const shownKm = (steps: CardioEntry["steps"], v: number) =>
  steps.reduce((a, s) => a + ((s.speed ?? v) * s.sec) / 3600, 0);

const isRun = (e: Entry): e is CardioEntry => e.kind === undefined && e.done >= 60 && hasRun(e);

/** The easy pace in km/h: the middle one of the typed distances of 8 weeks, else `given`. */
export function easyPace(log: readonly Entry[], today: number, given: number) {
  const typed = log
    .filter(isRun)
    .filter((e) => e.km && !e.hurt && e.feel !== "hard" && today - e.day <= 56 && e.day <= today)
    .map((e) => e.km! / (e.done / 3600))
    .filter((v) => v >= 4 && v <= 20)
    .sort((a, b) => a - b);
  const known = typed.length > 0;
  return { v: known ? typed[Math.floor((typed.length - 1) / 2)]! : given, known };
}

function runsOf(log: readonly Entry[], today: number, v: number): Run[] {
  return log
    .filter(isRun)
    .filter((e) => e.day <= today)
    .map((e) => ({
      day: e.day,
      km: e.km || shownKm(e.steps, v),
      hurt: !!e.hurt,
      typed: e.km ?? null,
    }))
    .sort((a, b) => a.day - b.day);
}

const longest = (runs: Run[], today: number, days = 30) =>
  Math.max(0, ...runs.filter((x) => !x.hurt && today - x.day <= days).map((x) => x.km));
const within = (runs: Run[], today: number, from: number, to: number) =>
  runs.filter((x) => today - x.day >= from && today - x.day <= to);

export type Facts = { log: readonly Entry[]; today: number; pace: number };
export type Day = { log: readonly Entry[]; today: number; me: Me };
export type Pace = { v: number; known: boolean };
export type Door = { ok: boolean; line: string };

const DOORS: Record<string, (runs: Run[], today: number, pace: Pace) => boolean> = {
  "run-10-start": (runs, today) => longest(runs, today) >= 4.95,
  "run-10": (runs, today) => longest(runs, today) >= 5.95,
  "run-10-late": (runs, today) => longest(runs, today) >= 5.95,
  "run-21": (runs, today) => longest(runs, today) >= 9.95 && twoWeeks(runs, today) >= 6,
  "run-21-start": (runs, today) => longest(runs, today) >= 9.95 && twoWeeks(runs, today) >= 4,
  /* the easy pace has to come from typed distances, or nobody knows it */
  "run-42": (runs, today, pace) =>
    runs.some((x) => !x.hurt && x.km >= HALF_KM) &&
    longest(runs, today) >= 15.95 &&
    fullWeeks(runs, today) >= 6 &&
    pace.known &&
    pace.v >= 7.5 - 1e-6,
};

/** Runs of the last 14 days: six of them are three a week. */
const twoWeeks = (runs: Run[], today: number) => within(runs, today, 0, 13).length;

const HALF_KM = 20.95;

/** Weeks of the last ten with three runs. A week of 21 km and the one after it count as well. */
function fullWeeks(runs: Run[], today: number) {
  const weeks = Array.from({ length: 10 }, (_, i) => within(runs, today, 7 * i, 7 * i + 6));
  const far = (list: Run[] | undefined) => !!list?.some((x) => x.km >= HALF_KM);
  return weeks.filter((w, i) => w.length >= 3 || far(w) || far(weeks[i + 1])).length;
}

/** What a person has to be able to do before the plan starts, or null where a plan has no door. */
export function door(id: string, { log, today, pace }: Facts): Door | null {
  const ok = DOORS[id];
  if (!ok) return null;
  const easy = easyPace(log, today, pace);
  return { ok: ok(runsOf(log, today, easy.v), today, easy), line: DOOR[id as "run-10"] };
}

/** The plan that leads to one whose door is shut. */
export function leadsTo(id: string, facts: Facts): string {
  const runs = runsOf(facts.log, facts.today, easyPace(facts.log, facts.today, facts.pace).v);
  const far = longest(runs, facts.today);
  const often = twoWeeks(runs, facts.today);
  const to21 = id.startsWith("run-21") || id === "run-42";
  if (id === "run-42" && DOORS["run-21"]!(runs, facts.today, { v: 0, known: false }))
    return "run-21";
  if (to21 && far >= 9.95 && often >= 4) return "run-21-start";
  if (to21 && far >= 7.45) return "run-10-late";
  if (to21 && far >= 5.95) return "run-10";
  return id !== "run-5k" && far >= 4.95 ? "run-10-start" : "run-5k";
}

/** Days of the last break of a week or more, where running came back less than `since` days ago. */
function breakOf(runs: Run[], today: number, since: number) {
  const days = [...runs.map((x) => x.day), today];
  for (let i = days.length - 1; i > 0; i--) {
    const off = days[i]! - days[i - 1]!;
    if (off < 7) continue;
    /* the first run back, or today where none was done yet */
    return today - days[i]! < since ? { off, before: days[i - 1]! } : null;
  }
  return null;
}

/** The last day of a pain in running within 8 weeks. */
function painDay(log: readonly Entry[], today: number) {
  const days = log
    .filter((e) => e.kind === undefined && !!e.hurt && loads("run", e.hurt))
    .filter((e) => e.day <= today && today - e.day <= 56)
    .map((e) => e.day);
  return days.length ? Math.max(...days) : null;
}

const down = (km: number) => Math.floor(km * 10 + 1e-6) / 10;

const made = (s: Session, name: string, km: number, v: number, line: string, eased: boolean) => ({
  ...s,
  name,
  line,
  steps: distanceSteps(km, v),
  min: (km / v) * 60,
  ...(eased && { eased }),
});

/** `me` has the easy pace that the distance is counted with, so the screen shows that speed. */
export type Fitted = { session: Session; me: Me; closed?: string; why?: string };

/** What `judge` says of a plan that has ended. */
export const shutFor = (id: string, ses: Session, line: string) => ({
  id,
  ses,
  line,
  min: 0,
  why: "",
  kind: "closed" as const,
  eased: false,
  injury: false,
  can: false,
  undo: false,
});

/** The workout of a plan as it can be done today. Never longer than the list says. */
export function fit(s: Session, { log, today, me: own }: Day): Fitted {
  const part = parts[s.id];
  if (!part) return { session: s, me: { ...own } };
  const { v } = easyPace(log, today, own.easyrun ?? LIST_PACE);
  const me = { ...own, easyrun: v };
  const runs = runsOf(log, today, v);
  const lastRun = runs.at(-1);
  if (!lastRun || today - lastRun.day >= 30) return { session: s, me, closed: DOOR.ended };

  const plan = distancePlans.find((p) => p.id === part.plan)!;
  const long = part.kind === "long";
  const gone = breakOf(runs, today, 7);
  const pain = painDay(log, today);
  const free = (km: number, why = "", eased = false) => {
    const name = long ? SESSION.long(km) : SESSION.easy(km);
    /* from 90 minutes on a run needs food and drink */
    const food = long && (km / v) * 60 >= 90 ? SESSION.food : "";
    return { session: made(s, name, km, v, s.line ?? "", eased), me, why: why || food };
  };

  /* the easy week after a break: every run a share of one of the last week before it */
  let share = Infinity;
  if (gone) {
    const week = runs.filter((x) => x.day <= gone.before && gone.before - x.day < 7);
    const kms = week.map((x) => x.km);
    share = (gone.off < 14 ? 0.75 : 0.5) * (long ? Math.max(...kms) : Math.min(...kms));
  }
  /* after a pain: the first run half of the last easy one, the long one three quarters */
  let afterPain = Infinity;
  let far = longest(runs, today);
  if (pain !== null) {
    const before = runs.filter((x) => !x.hurt && x.day < pain && pain - x.day <= 30);
    const since = runs.filter((x) => !x.hurt && x.day > pain);
    const lastLong = Math.max(0, ...before.map((x) => x.km));
    /* the easy run is the shortest of the last week before it */
    const week = before.filter((x) => pain - x.day <= 7).map((x) => x.km);
    if (!since.length) afterPain = 0.5 * (week.length ? Math.min(...week) : far);
    else {
      far = longest(since, today);
      if (far < 0.75 * lastLong) afterPain = 0.75 * lastLong;
    }
  }

  if (part.km === undefined) {
    /* run B waits in the easy week and on the first run after a pain */
    const least = Math.min(share, afterPain);
    if (least === Infinity) return { session: s, me };
    const km = down(Math.min(least, (s.min / 60) * v));
    return free(km, gone ? SESSION.afterBreak : SESSION.afterPain, true);
  }

  /* 3 hours 30 and 10% over the longest run of 30 days, whichever comes first */
  const time = 3.5 * v - 0.1;
  const limits: [km: number, why: string][] = [
    [part.km, ""],
    [time, SESSION.time],
    [1.1 * far, SESSION.longest(down(far))],
    [share, SESSION.afterBreak],
    [afterPain, SESSION.afterPain],
  ];
  /* The whole distance at the end goes over both, for who did the longest run before it */
  const last = long && part.week === plan.weeks.length;
  if (last) {
    const peak = Math.min(
      time,
      Math.max(...plan.weeks.slice(0, -1).map((w) => parts[w.s[2]!]!.km!)),
    );
    if (far >= peak - 0.1 && share === Infinity && afterPain === Infinity) return free(part.km);
  }
  /* in the first three weeks and after a break a week is at most a fifth longer than the one before */
  if (!gone && (part.week <= 3 || breakOf(runs, today, 21))) {
    const before = within(runs, today, 7, 13);
    if (before.length >= 2) {
      const sum = (list: Run[]) => list.reduce((a, x) => a + x.km, 0);
      const left = 1.2 * sum(before) - sum(within(runs, today, 0, 6));
      limits.push([Math.max(3, left), SESSION.week]);
    }
  }
  const [km, why] = limits.reduce((a, b) => (b[0] < a[0] ? b : a));
  return free(Math.max(1, down(km)), down(km) < part.km ? why : "", !!gone);
}
