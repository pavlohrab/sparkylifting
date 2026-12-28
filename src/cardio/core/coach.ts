/** What the coach says and when (7-coach.md, sections 2 and 3). The words are in words.ts. */
import { at } from "./at";
import { settings as ruleSettings } from "./rules/settings";
import type {
  CoachLevel,
  CoachLine,
  CoachOptions,
  LineKind,
  ScriptRow,
  Session,
  Settings,
  Step,
} from "./types";
import {
  BEFORE,
  COMING,
  FEEL_LINES,
  LINE,
  HEAVY_SLOW,
  PART_WORDS,
  SAY_KNOB,
  SLOWEST,
  ROW_R1_SCRIPT,
  STAIRS_SCRIPT,
  TECH_LINES,
} from "./words";

/* digits on the screen. The voice reads them as words by itself */
const num = (v: number) => String(Math.round(v * 10) / 10);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const words = (s: string) => s.trim().split(/\s+/).length;
const hold = (s: string) => Math.round((words(s) / 2.5 + 0.4) * 10) / 10;
const line = (t: number, kind: LineKind, text: string): CoachLine => ({
  t: Math.round(t * 10) / 10,
  text,
  kind,
  hold: hold(text),
});
const end = (l: CoachLine) => l.t + l.hold;
const byTime = (a: CoachLine, b: CoachLine) => a.t - b.t;
const LEVEL: Record<CoachLevel, number> = { min: 0, normal: 1, talk: 2 };

/* ---------- the two written scripts of section 3 ---------- */

/* A script is only used while the steps are the ones it was written for (an easy version has its own). */
const same = (steps: Step[], secs: number[], inc?: number[]) =>
  steps.length === secs.length &&
  steps.every((s, i) => s.sec === secs[i] && (!inc || (s.inc || 0) === inc[i]));
const isStairs = (s: Session) =>
  s.id === "stairs" &&
  same(s.steps, [180, 120, 120, 120, 120, 120, 120, 120, 180], [0, 2, 4, 6, 8, 6, 4, 2, 0]);
const isRowR1 = (s: Session) =>
  s.id === "row-r1" && same(s.steps, [60, 60, 60, 60, 60, 60, 180, 60]);

/* ---------- the numbers ---------- */

const clockText = (s: number) =>
  Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");

const KEYS = ["speed", "inc", "lvl", "spm", "rpm", "ramp", "rate", "split"] as const;
type Key = (typeof KEYS)[number];

function partWords(set: Settings, key: Key): string {
  if (key === "rate") {
    const [from, to] = set.rate ?? [NaN, NaN];
    return PART_WORDS.strokes(from !== to ? PART_WORDS.rate(num(from), num(to)) : num(from));
  }
  if (key === "ramp") return PART_WORDS.ramp(set.ramp ?? "");
  if (key === "split") return PART_WORDS.split(clockText(set.split ?? 0));
  return PART_WORDS[key](num(set[key] ?? 0));
}
const changed = (a: Settings, b: Settings) =>
  KEYS.filter((k) => b[k] != null && JSON.stringify(a[k]) !== JSON.stringify(b[k]));

/* Puts parts after a head, as many to a line as fit in the longest change line (5 s, eleven words). */
function pack(head: string, parts: string[]): string[] {
  const out: string[] = [];
  let cur = head;
  let n = 0;
  for (const p of parts) {
    const next = cur ? cur + (n ? ", " : " ") + p : cap(p);
    if (words(next) > 11) {
      if (n) out.push(cur);
      cur = cap(p);
    } else cur = next;
    n = 1;
  }
  if (cur) out.push(cur);
  return out.map((s) => (/[.!?]$/.test(s) ? s : s + "."));
}

/* ---------- lines made from the steps ---------- */

/* the one timer says only when to start and stop, and counts the last 3 seconds */
function clock(session: Session): CoachLine[] {
  const out: CoachLine[] = [];
  const steps = session.steps;
  const works = steps.filter((s) => s.kind === "work").length;
  let t = 0;
  let round = 0;
  steps.forEach((s, i) => {
    if (s.kind === "work") {
      round++;
      out.push(
        line(
          t,
          "change",
          works === 1
            ? LINE.minutesGo(num(Math.round(s.sec / 60)))
            : round === works
              ? LINE.lastGo
              : LINE.go,
        ),
      );
    } else if (s.kind === "rest") out.push(line(t, "change", LINE.rest));
    else out.push(line(t, i ? "change" : "start", i ? LINE.coolMove : LINE.moveEasy));
    t += s.sec;
    if (s.kind === "work" && works === 1 && s.sec > 120)
      out.push(line(t - s.sec / 2, "time", LINE.halfway));
    if (s.kind === "work" || (s.kind !== "cool" && steps[i + 1]?.kind === "work"))
      [3, 2, 1].forEach((n) => out.push(line(t - n, "soon", String(n))));
  });
  out.push(line(t, "end", LINE.timerEnd));
  return out.sort(byTime);
}

function make(session: Session, o: CoachOptions): CoachLine[] {
  const steps = session.steps;
  const me = o.me || {};
  const settingsOf = o.settings ?? ruleSettings;
  const lesson = !!session.lesson;
  const level = lesson ? 2 : LEVEL[o.level || "min"];
  const podcast = !!o.pausePod && !lesson;
  const set = steps.map((s) => settingsOf(s, me));
  const starts = [0];
  steps.forEach((s) => starts.push(at(starts, starts.length - 1) + s.sec));
  const total = at(starts, steps.length);
  const minutes = Math.round(total / 60);
  const m = session.machine;
  const belt = m === "tread" || (m === "run" && set.some((s) => s.speed != null));
  const out: CoachLine[] = [];
  const quiet: [number, number][] = [];
  const clear = (l: CoachLine, x: CoachLine) => end(l) + 0.2 <= x.t || end(x) + 0.2 <= l.t;
  const free = (l: CoachLine) => out.every((x) => clear(l, x));
  /* Changes and safety always come: a taken place moves the line later. */
  const must = (t: number, kind: LineKind, text: string) => {
    const l = line(t, kind, text);
    /* rounds up and always moves on, otherwise it can loop forever */
    while (!free(l))
      l.t = Math.max(
        l.t + 0.1,
        Math.ceil((Math.min(...out.filter((x) => !clear(l, x)).map(end)) + 0.2) * 10) / 10,
      );
    out.push(l);
    return l;
  };
  const chain = (from: number, kind: LineKind, texts: string[]) => {
    let t = from;
    texts.forEach((x) => {
      t = end(must(t, kind, x)) + 0.3;
    });
  };

  /* start */
  const first = at(set, 0);
  const firstStep = at(steps, 0);
  const slowest = m === "climb" && !me.stairS && !me.showSteps;
  const startParts = changed({}, first)
    .filter((k) => !(slowest && k === "spm"))
    .map((k) => partWords(first, k));
  const sayKnob = (n: Settings) =>
    n.knob === "Heavy" && (n.rpm ?? 0) <= 60 ? HEAVY_SLOW : (SAY_KNOB[n.knob ?? ""] ?? "");
  /* in a bike or stair test the button is what matters */
  const tap = session.test && (m === "bike" || m === "climb");
  chain(0, "start", [
    /* on the stairs the time left says it */
    ...(m === "climb" ? [] : [cap(LINE.minutesToday(num(minutes)))]),
    ...pack(startParts.length ? LINE.set : "", startParts),
    ...(slowest ? [SLOWEST] : []),
    ...(first.knob ? [sayKnob(first)] : []),
    ...(firstStep.say ? [firstStep.say] : []),
    ...(tap ? [LINE.tapShort] : []),
  ]);

  /* intervals: three or more hard work steps with something easier between them */
  const hard = steps.map((s) => s.kind === "work" && s.effort >= 4);
  const reps = hard.map((h, i) => (h && !hard[i - 1] ? i : -1)).filter((i) => i >= 0);
  const intervals = reps.length >= 3;
  const inc = set.map((s) => s.inc || 0);
  const top = Math.max(...inc);
  const used: Record<string, number> = {};
  const version = (list: readonly string[]) => {
    const key = at(list, 0);
    const n = (used[key] ?? -1) + 1;
    used[key] = n;
    return at(list, n % list.length);
  };

  for (let i = 1; i < steps.length; i++) {
    const s = at(steps, i);
    const p = at(steps, i - 1);
    const t = at(starts, i);
    const now = at(set, i);
    const rest = s.effort === 0;
    const leaving = p.effort === 0 && !rest;
    /* after a rest, what differs is measured from the last part with work, not from the rest */
    let w = i - 1;
    while (leaving && w > 0 && at(steps, w).effort === 0) w--;
    const before = at(set, w);
    const keys = changed(before, now);
    const short = s.sec < 45;
    const afterShort = p.sec < 45;
    if (!keys.length && s.effort === p.effort && s.kind === p.kind && s.name === p.name && !s.say)
      continue;

    /* after a short rest the numbers have not gone up, you only start again */
    if (leaving && (p.sec <= 60 || !keys.length) && !podcast) {
      quiet.push([t - 20, t]);
      must(t - 10, "soon", LINE.tenSeconds);
    } else if (!short && !afterShort && !podcast) {
      const d = (k: "inc" | "speed") => (now[k] ?? 0) - (before[k] ?? 0);
      const what = rest
        ? COMING.rest
        : top && d("inc") > 0 && !inc[i - 1]
          ? COMING.hillStarts
          : top && d("inc") > 0 && inc[i] === top
            ? COMING.steepest
            : d("inc") > 0
              ? COMING.steeper
              : d("inc") < 0 && !inc[i]
                ? COMING.hillEnds
                : s.effort < p.effort && !leaving
                  ? COMING.easier
                  : d("speed") > 0
                    ? COMING.faster
                    : d("speed") < 0
                      ? COMING.slower
                      : s.effort > p.effort
                        ? COMING.harder
                        : COMING.change;
      quiet.push([t - 35, t]);
      must(t - 15, "soon", LINE.inFifteen(version(what)));
    } else quiet.push([t - 20, t]);
    /* the last of a row of short steps gets "Ten seconds" before it ends */
    if (afterShort && !short && !leaving) must(t - 10, "soon", LINE.tenSeconds);

    const parts = keys.map((k) => partWords(now, k));
    /* every stage of a test is a little heavier, with the same words */
    const knob = now.knob && (now.knob !== before.knob || s.pct !== undefined) ? now.knob : null;
    if (parts.length === 1 && keys[0] === "inc") {
      const only = at(parts, 0);
      parts[0] = podcast ? only.replace(/^incline (?=.*%)/, "") : LINE.setThe(only);
    }
    const round = intervals ? reps.indexOf(i) : -1;
    const texts: string[] = [];
    if (round >= 0)
      texts.push(round === reps.length - 1 ? LINE.lastOne : LINE.round(round + 1, reps.length));
    if (rest && m === "climb") texts.push(LINE.stopStairs);
    else if (rest)
      texts.push(
        LINE.stopRest(
          s.sec >= 60
            ? num(Math.round(s.sec / 60)) + (s.sec < 90 ? LINE.minute : LINE.minutes)
            : num(s.sec) + LINE.seconds,
        ),
      );
    else {
      const head = podcast ? LINE.podcastReady : short ? "" : LINE.ready;
      if (parts.length) texts.push(...pack(head, parts));
      else if (leaving && !s.say && !knob) texts.push(s.effort <= 2 ? LINE.goOnEasy : LINE.goOn);
      else if (!s.say && !knob) {
        const tail =
          s.effort > p.effort
            ? LINE.push
            : s.effort < p.effort
              ? LINE.easeOff
              : s.kind === "cool"
                ? LINE.startCooling
                : LINE.carryOn;
        texts.push(head ? `${head} ${tail}.` : cap(tail) + ".");
      }
      if (knob) texts.push(sayKnob(now));
      if (s.say) texts.push(s.say);
    }
    chain(podcast ? t - 10 : t, "change", texts);
  }

  /* end and safety */
  const final = at(steps, steps.length - 1);
  if (belt && Math.max(...set.map((s) => s.speed || 0)) > 6.5 && total > 240)
    must(total - 120, "safety", LINE.slowDown);
  else if (belt && total > 180) must(total - 60, "safety", LINE.slowBelt);
  quiet.push([total - 35, total + 10]);
  if (final.sec < 45) must(total - 10, "soon", LINE.tenSeconds);
  else must(total - 15, "safety", LINE.weStop + (belt ? LINE.holdRail : ""));
  const off = belt
    ? LINE.stepOff
    : m === "bike"
      ? LINE.offBike
      : m === "climb"
        ? LINE.offStairs
        : m === "row"
          ? LINE.offRow
          : m === "ellip"
            ? LINE.offEllip
            : null;
  must(total, "end", [LINE.time(minutes), ...(off ? [off] : [])].join(" "));
  if (level === 0) return out.sort(byTime);

  /* extra lines: each level only adds to the one below. Order of adding is the order of importance. */
  const said = new Set<string>();
  const extras: CoachLine[] = [];
  const inShort = (t: number) =>
    steps.some((s, i) => s.sec < 45 && t >= at(starts, i) && t < at(starts, i + 1));
  const inHard = (t: number) =>
    intervals && hard.some((h, i) => h && t >= at(starts, i) && t < at(starts, i + 1));
  const extra = (t: number, kind: LineKind, text: string, gap: number) => {
    const l = line(t, kind, text);
    if (t < 0 || said.has(text) || inShort(t) || inHard(t) || !free(l)) return false;
    if (
      !lesson &&
      (quiet.some(([a, b]) => end(l) > a && l.t < b) || extras.some((x) => Math.abs(x.t - t) < gap))
    )
      return false;
    said.add(text);
    extras.push(l);
    out.push(l);
    return true;
  };
  const gap = 60;
  if (minutes >= 4) {
    extra(total / 2, "time", LINE.halfway, gap);
    const left = Math.round((total * 0.2) / 60);
    if (left >= 2) extra(total - left * 60, "time", LINE.left(left), gap);
    if (!belt) extra(total - 60, "time", LINE.oneLeft, gap);
  }
  const efforts = new Set<number>([0]);
  steps.forEach((s, i) => {
    if (efforts.has(s.effort) || s.sec < 45 || (tap && s.effort === 3)) return;
    const text = FEEL_LINES[s.effort] ?? "";
    if ([60, 45, 30, 20].some((d) => d < s.sec && extra(at(starts, i) + d, "feel", text, gap)))
      efforts.add(s.effort);
  });
  if (level === 1) return out.sort(byTime);

  let lastTech = -1e9;
  let lastCheer = -1e9;
  const peak = steps.map((s, i) => (top ? at(inc, i) : s.effort));
  const highest = Math.max(...peak);
  steps.forEach((s, i) => {
    if (s.effort === 0) return;
    const from = at(starts, i);
    if (
      i &&
      peak[i - 1] === highest &&
      at(peak, i) < highest &&
      !peak.slice(i).includes(highest) &&
      from + 60 - lastCheer >= 240
    ) {
      const text = top ? LINE.behindSteepest : LINE.behindHardest;
      if ([60, 30, 20].some((d) => d < s.sec && extra(from + d, "cheer", text, 45)))
        lastCheer = from + 60;
    }
    for (const d of [60, 30, 90]) {
      const t = from + d;
      if (d >= s.sec || (!lesson && t - lastTech < 120)) continue;
      const lines = TECH_LINES[m] || [];
      const here = at(set, i);
      if (
        lines.some(([text, hill]) => (!hill || (here.inc ?? 0) > 0) && extra(t, "tech", text, 45))
      ) {
        lastTech = t;
        break;
      }
    }
  });
  return out.sort(byTime);
}

const written = (rows: readonly ScriptRow[], level: number) =>
  rows.filter((r) => r[1] <= level).map((r) => line(r[0], r[2], r[3]));

/** The lines of a workout with their times. */
export function script(session: Session, o: CoachOptions = {}): CoachLine[] {
  if (session.machine === "timer") return clock(session);
  if (isRowR1(session)) return ROW_R1_SCRIPT.map(([t, kind, text]) => line(t, kind, text));
  /* the written lines name up to 8%. A lower limit gets lines made from the steps */
  if (!isStairs(session) || (o.me?.maxInc ?? Infinity) < 8) return make(session, o);
  const speed = (o.settings ?? ruleSettings)(at(session.steps, 0), o.me || {}).speed ?? 3.6;
  const rows = STAIRS_SCRIPT(num(speed));
  const level = LEVEL[o.level || "min"];
  if (session.lesson || !o.pausePod) return written(rows, session.lesson ? 2 : level);
  /* a podcast that pauses: the two lines of a change become one, so it pauses once */
  const merged = rows
    .filter((r, i) => !(r[2] === "soon" && rows[i + 1]?.[4]))
    .map((r): ScriptRow => (r[4] ? [r[0] - 10, r[1], r[2], LINE.mergedChange(r[4])] : r));
  return written(merged, level);
}

/** The safety lines, said and shown in the 30 seconds before the clock starts. */
export function before(session: Session): CoachLine[] {
  const belt =
    session.machine === "tread" ||
    (session.machine === "run" && session.steps.some((s) => s.speed != null));
  const texts =
    session.id === "row-r1"
      ? BEFORE.rowFirst
      : session.machine === "timer"
        ? BEFORE.timer
        : session.machine === "bike"
          ? BEFORE.bike
          : session.machine === "climb"
            ? BEFORE.climb
            : belt
              ? BEFORE.belt
              : session.machine === "row"
                ? BEFORE.row
                : session.machine === "ellip"
                  ? BEFORE.ellip
                  : BEFORE.outdoors;
  let t = -29;
  return texts.map((x) => {
    const l = line(t, "safety", x);
    t = end(l) + 0.5;
    return l;
  });
}
