/**
 * The limits of a day for the distance plans, and their doors. Everything is read from the runs that
 * were saved, also the ones of no plan.
 */
import { stepsOf } from "../rules/muscles";
import { loads, swap } from "../rules/pain";
import { logSteps } from "../rules/settings";
import type { CardioEntry, Entry, Me, Session, Today } from "../types";
import { distancePlans, distanceSteps, LIST_PACE, parts } from "./plans";
import { DOOR, SESSION } from "./words";

type Run = { id: string; day: number; km: number; sec: number; hurt: boolean };

/** Faster than this nobody runs, so such a distance is a slip of the finger. */
const FASTEST = 20;

/** The time on foot of a saved workout and its distance, or null where most of it was no running. */
function onFoot(e: Entry, v: number) {
  if (e.kind !== undefined || e.done < 60) return null;
  const all = stepsOf(e);
  const sum = (list: { sec: number }[]) => list.reduce((a, s) => a + s.sec, 0);
  const steps = all.filter((s) => ["run", "tread"].includes(s.machine ?? e.machine));
  const clocked = sum(steps);
  if (!clocked || sum(steps.filter((s) => s.run)) < clocked / 2) return null;
  /* the saved time can be a corrected one, which the steps may not know */
  const share = e.done / sum(all);
  const shown = steps.reduce((a, s) => a + ((s.speed ?? v) * s.sec) / 3600, 0) * share;
  const sec = clocked * share;
  const typed = e.km && e.km / (sec / 3600) <= FASTEST ? e.km : null;
  return { sec, km: typed ?? shown, typed };
}

/**
 * The easy pace in km/h: the middle one of the typed distances of 8 weeks, else `given`. Who stops
 * typing keeps the last one for half a year, but it is `known` only while it is new.
 */
export function easyPace(log: readonly Entry[], today: number, given: number) {
  const typed = log
    .filter((e): e is CardioEntry => e.kind === undefined && !e.hurt && e.feel !== "hard")
    .filter((e) => e.day <= today && today - e.day <= 180)
    /* a run with harder parts is faster than the easy pace */
    .filter((e) => e.free || !e.steps.some((s) => s.effort > 2))
    .flatMap((e) => {
      const run = onFoot(e, given);
      return run?.typed ? [{ day: e.day, v: run.typed / (run.sec / 3600) }] : [];
    })
    .filter(({ v }) => v >= 4);
  if (!typed.length) return { v: given, known: false };
  const newest = Math.max(...typed.map((x) => x.day));
  const speeds = typed.filter((x) => newest - x.day <= 56).map((x) => x.v);
  speeds.sort((a, b) => a - b);
  return { v: speeds[Math.floor((speeds.length - 1) / 2)]!, known: today - newest <= 56 };
}

const runsOf = (log: readonly Entry[], today: number, v: number): Run[] =>
  log
    .filter((e) => e.day <= today)
    .flatMap((e) => {
      const run = onFoot(e, v);
      return run
        ? [{ id: (e as CardioEntry).id, day: e.day, km: run.km, sec: run.sec, hurt: !!e.hurt }]
        : [];
    })
    .sort((a, b) => a.day - b.day);

const longest = (runs: Run[], today: number, days = 30) =>
  Math.max(0, ...runs.filter((x) => !x.hurt && today - x.day <= days).map((x) => x.km));
const within = (runs: Run[], today: number, from: number, to: number) =>
  runs.filter((x) => today - x.day >= from && today - x.day <= to);

/** An injury, with the day it has healed or null while it is open. */
export type Injured = { area: string; day: number | null };
export type Facts = {
  log: readonly Entry[];
  today: number;
  pace: number;
  injuries?: readonly Injured[];
};
export type Day = { log: readonly Entry[]; today: number; me: Me; healed?: Today["healed"] };
export type Door = { ok: boolean; line: string };

/** The run of the last 30 days that a plan asks for. */
const DOOR_KM: Record<string, number> = {
  "run-10-start": 5,
  "run-10": 6,
  "run-10-late": 6,
  "run-21": 10,
  "run-21-start": 10,
  "run-42": 16,
};
/** 8:00 per km. */
const MARATHON_PACE = 7.5;
const reaches = (km: number, asked: number) => km >= asked - 0.05;

/** Six runs in 14 days are three a week. On the day before the next one the first is 14 days ago. */
const twoWeeks = (runs: Run[], today: number) => within(runs, today, 0, 14).length;

/** Weeks of the last ten with three runs. A week of 21 km and the one after it count as well. */
function fullWeeks(runs: Run[], today: number) {
  const weeks = Array.from({ length: 10 }, (_, i) => within(runs, today, 7 * i, 7 * i + 6));
  const far = (list: Run[] | undefined) => !!list?.some((x) => reaches(x.km, 21));
  return weeks.filter((w, i) => w.length >= 3 || far(w) || far(weeks[i + 1])).length;
}

/** An area where running stops, so a leg, the hip or the back. */
const stopsRun = (area: string) => swap("run", [area]).ok === "no";

/** The first thing that is missing, or "". */
function missing(id: string, { log, today, pace, injuries = [] }: Facts): string {
  const easy = easyPace(log, today, pace);
  const runs = runsOf(log, today, easy.v);
  if (id === "run-42") {
    const hurt = injuries.find((x) => stopsRun(x.area) && (x.day === null || today - x.day < 91));
    if (hurt) return DOOR.injury(hurt.area);
    if (!runs.some((x) => !x.hurt && reaches(x.km, 21))) return DOOR.once(21);
  }
  const asked = DOOR_KM[id]!;
  if (!reaches(longest(runs, today), asked)) return DOOR.far(asked);
  if (id === "run-21" && twoWeeks(runs, today) < 6) return DOOR.often("six");
  if (id === "run-21-start" && twoWeeks(runs, today) < 4) return DOOR.often("four");
  if (id === "run-42") {
    if (fullWeeks(runs, today) < 6) return DOOR.weeks;
    /* the easy pace has to come from typed distances, or nobody knows it */
    if (!easy.known) return DOOR.typed;
    if (easy.v < MARATHON_PACE - 1e-6) return DOOR.pace;
  }
  return "";
}

/** What a person has to be able to do before the plan starts, or null where a plan has no door. */
export function door(id: string, facts: Facts): Door | null {
  if (!DOOR_KM[id]) return null;
  const line = missing(id, facts);
  return { ok: !line, line };
}

/** The plan that leads to one whose door is shut. */
export function leadsTo(id: string, facts: Facts): string {
  const { log, today, pace } = facts;
  const runs = runsOf(log, today, easyPace(log, today, pace).v);
  const far = longest(runs, today);
  const open = (plan: string) => !missing(plan, facts);
  if (id === "run-42" && open("run-21")) return "run-21";
  if (id.startsWith("run-21") || id === "run-42") {
    if (open("run-21-start")) return "run-21-start";
    if (reaches(far, 7.5)) return "run-10-late";
    if (open("run-10")) return "run-10";
  }
  if (open("run-10-start")) return "run-10-start";
  /* the plan for 5 km is for who runs 30 minutes and ran in the last two weeks */
  const half = within(runs, today, 0, 30).some((x) => !x.hurt && x.sec >= 0.95 * 1800);
  return half && twoWeeks(runs, today) ? "run-5k" : "run";
}

/** Where to go from a door: null when only a distance has to be typed in. */
export const wayTo = (id: string, facts: Facts): string | null =>
  missing(id, facts) === DOOR.typed ? null : leadsTo(id, facts);

/** After 30 days without a run the plan is over until the run of its door was done again. */
function hasEnded(plan: string, runs: Run[], today: number) {
  const last = runs.at(-1);
  if (!last || today - last.day >= 30) return true;
  const back = runs.findLastIndex((x, i) => i > 0 && x.day - runs[i - 1]!.day >= 30);
  const since = runs.slice(back).filter((x) => !x.hurt);
  return back > 0 && !reaches(Math.max(0, ...since.map((x) => x.km)), DOOR_KM[plan]!);
}

/** Days of the last break of a week or more, where running came back less than `since` days ago. */
function breakOf(runs: Run[], today: number, since: number) {
  const days = [...runs.map((x) => x.day), today];
  for (let i = days.length - 1; i > 0; i--) {
    const off = days[i]! - days[i - 1]!;
    if (off < 7) continue;
    /* the first run back, or today where none was done yet */
    return today - days[i]! < since ? { off, before: days[i - 1]!, on: days[i]! } : null;
  }
  return null;
}

const sum = (list: Run[]) => list.reduce((a, x) => a + x.km, 0);

/** The most kilometres of 7 days in a row that ended a week or more ago, of two or more runs since `from`. */
function lastFullWeek(runs: Run[], today: number, from: number) {
  const weeks = Array.from({ length: 14 }, (_, k) => within(runs, today, 7 + k, 13 + k))
    .map((week) => week.filter((x) => x.day >= from))
    .filter((week) => week.length >= 2);
  return Math.max(0, ...weeks.map(sum));
}

/** Kilometres of this week, which begins after the long run of the plan or with its first run. */
function thisWeek(runs: Run[], plan: string, today: number) {
  const mine = runs.filter((x) => parts[x.id]?.plan === plan && today - x.day < 30);
  const long = mine.findLast((x) => parts[x.id]!.kind === "long");
  const from = long ? long.day + 1 : (mine[0]?.day ?? today);
  return sum(within(runs, today, 0, 6).filter((x) => x.day >= from));
}

/** The last day of a pain in running within 8 weeks, also of one that was said elsewhere. */
function painDay(log: readonly Entry[], today: number, healed: Today["healed"] = []) {
  const said = log.filter((e) => e.kind === undefined && !!e.hurt && loads("run", e.hurt));
  const days = [...said, ...healed.filter((h) => stopsRun(h.area))]
    .map((e) => e.day)
    .filter((day) => day <= today && today - day <= 56);
  return days.length ? Math.max(...days) : null;
}

const down = (km: number) => Math.floor(km * 10 + 1e-6) / 10;

const made = (s: Session, name: string, km: number, me: Me, line: string, eased: boolean) => ({
  ...s,
  name,
  line,
  steps: distanceSteps(km, me),
  min: distanceSteps(km, me).reduce((a, x) => a + x.sec, 0) / 60,
  ...(eased && { eased }),
});

/** `me` has the easy pace that the distance is counted with, so the screen shows that speed. */
export type Fitted = { session: Session; me: Me; closed?: string; why?: string };

/** The name of a run after its speed was changed, with the kilometres that it has now. */
export function nameNow(s: Session, me: Me): string {
  const of = [SESSION.easy, SESSION.long].find((f) => s.name.startsWith(f(0).slice(0, -4)));
  if (!of || !parts[s.id]) return s.name;
  return of(down(logSteps(s, me).reduce((a, x) => a + ((x.speed ?? 0) * x.sec) / 3600, 0.05)));
}

/** Lines that close a run without a pain, so no doctor is asked. */
export const isDoor = (line: string) =>
  [DOOR.ended, DOOR.rest(42, "two weeks"), DOOR.rest(21, "a week")].includes(line);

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

/** After the whole 21 or 42 km there is no running for a week or two (5-race.md). */
function restAfter(log: readonly Entry[], today: number): string {
  for (const [plan, days, line] of [
    ["run-42", 14, DOOR.rest(42, "two weeks")],
    ["run-21", 7, DOOR.rest(21, "a week")],
  ] as const) {
    const lasts = distancePlans
      .filter((p) => p.id.startsWith(plan))
      .map((p) => p.weeks.at(-1)!.s[2]);
    const did = (e: Entry) =>
      e.kind === undefined && lasts.includes(e.id) && e.day <= today && today - e.day < days;
    if (
      log.some((e) => did(e) && reaches(onFoot(e, LIST_PACE)?.km ?? 0, plan === "run-42" ? 42 : 21))
    )
      return line;
  }
  return "";
}

/** The workout of a plan as it can be done today. Never longer than the list says. */
export function fit(s: Session, { log, today, me: own, healed }: Day): Fitted {
  const rest = s.steps.some((x) => x.run) ? restAfter(log, today) : "";
  if (rest) return { session: s, me: { ...own }, closed: rest };
  const part = parts[s.id];
  if (!part) return { session: s, me: { ...own } };
  /* as the screen shows it, or the run that was planned is saved shorter */
  const v = Math.round(easyPace(log, today, own.easyrun ?? LIST_PACE).v * 10) / 10;
  const me = { ...own, easyrun: v };
  const runs = runsOf(log, today, v);
  if (hasEnded(part.plan, runs, today)) return { session: s, me, closed: DOOR.ended };

  const plan = distancePlans.find((p) => p.id === part.plan)!;
  const long = part.kind === "long";
  const gone = breakOf(runs, today, 7);
  const pain = painDay(log, today, healed);
  const free = (given: number, why = "", eased = false) => {
    const km = Math.max(1, given);
    const name = long ? SESSION.long(km) : SESSION.easy(km);
    /* from 90 minutes on a run needs food and drink */
    const food = long && (km / v) * 60 >= 90 ? SESSION.food : "";
    const said = why && food ? `${why}. ${food}` : why || food;
    return { session: made(s, name, km, me, s.line ?? "", eased), me, why: said };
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
    const planned = (s.min / 60) * v;
    /* under the run of its door it is held to the longest run too, as after missed weeks */
    const most = reaches(far, DOOR_KM[part.plan]!) ? Infinity : 1.1 * far;
    if (least === Infinity && planned <= most) return { session: s, me };
    const why = gone
      ? SESSION.afterBreak
      : afterPain < Infinity
        ? SESSION.afterPain
        : SESSION.longest(down(far));
    return free(down(Math.min(least, planned, most)), why, true);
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
  /* slower than 8:00 per km the longest runs stay too short for 42 km, as at the door */
  if (last && (part.plan !== "run-42" || v >= MARATHON_PACE)) {
    const peak = Math.min(
      time,
      Math.max(...plan.weeks.slice(0, -1).map((w) => parts[w.s[2]!]!.km!)),
    );
    if (far >= peak - 0.1 && share === Infinity && afterPain === Infinity) return free(part.km);
  }
  /* in the first three weeks and after a break a week is at most a fifth longer than the last ones */
  const back = breakOf(runs, today, 21);
  if (!gone && (part.week <= 3 || back)) {
    const full = lastFullWeek(runs, today, back ? back.on : -Infinity);
    if (full)
      limits.push([Math.max(3, 1.2 * full - thisWeek(runs, part.plan, today)), SESSION.week]);
  }
  const [km, why] = limits.reduce((a, b) => (b[0] < a[0] ? b : a));
  return free(down(km), down(km) < part.km ? why : "", !!gone);
}
