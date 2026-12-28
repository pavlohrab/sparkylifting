/** A workout made easier, capped, shorter, or with rests. */
import { at } from "../at";
import { ROUNDS_ONLY, timer } from "../sessions";
import type { Me, Session, Step } from "../types";
import { EASY, STEP } from "../words";

/**
 * An easy timer stays a timer: rope, battle ropes and burpees drop to 20 s work and 40 s rest. With
 * `walk` (pain) every part keeps its length. Work stays work, so the timer still says "Go".
 */
function easyTimer(s: Session, walk?: boolean): Session {
  let t = s;
  if (!walk && ROUNDS_ONLY.test(s.ex || "") && s.pattern !== "20/40") {
    const rounds =
      s.steps.filter((x) => x.kind === "work").length * (s.pattern === "60/60" ? 2 : 1);
    t = timer("20/40", { ex: s.ex, name: s.name, rounds });
  }
  return {
    ...s,
    ...t,
    id: s.id,
    name: s.name,
    test: false,
    eased: true,
    steps: t.steps.map((x) => ({
      ...x,
      effort: Math.min(x.effort, 2),
      name: x.effort > 2 ? STEP.easy : x.name,
    })),
  };
}

/**
 * `walk`: running becomes walking (pain). Runs of the plans from zero always do, their one speed is
 * no easy run.
 */
export function easyVersion(s: Session, { walk }: { walk?: boolean } = {}): Session {
  if (s.machine === "timer") return easyTimer(s, walk);
  /* the slowest stairs are often more than easy, so the easy version is a flat walk */
  /* "A little" (walk) stays on the stairs at the slowest speed. Every part keeps its length, so a running clock goes on where it was */
  if (s.machine === "climb" && walk)
    return {
      ...s,
      name: EASY.stairs,
      test: false,
      eased: true,
      steps: s.steps.map(({ stage: _stage, ...x }) => ({
        ...x,
        effort: Math.min(x.effort, 2),
        name: x.effort ? STEP.easy : x.name,
        slow: true,
      })),
    };
  if (s.machine === "climb")
    return {
      ...s,
      machine: "tread",
      name: EASY.walkName,
      hill: false,
      test: false,
      eased: true,
      steps: s.steps.map((x) => ({
        sec: x.sec,
        effort: Math.min(x.effort, 2),
        name: x.effort ? STEP.walk : x.name,
        kind: x.effort ? "easy" : x.kind,
        speed: { of: "easy", x: 1 },
        inc: 0,
      })),
    };
  const steps = s.steps.map((x) => {
    const y: Step = { ...x, effort: Math.min(x.effort, 2) };
    if (y.kind === "work" || y.kind === "drill") y.kind = "easy";
    if (x.effort > 2) y.name = STEP.easy;
    if ("inc" in y) y.inc = 0;
    if (y.run && (walk || (typeof y.speed === "number" && x.effort > 2))) {
      y.run = false;
      y.speed = { of: "easy", x: 1 };
      y.name = STEP.walk;
    } else if (typeof y.speed === "object") {
      const { of, x: f } = y.speed;
      y.speed =
        of === "easyrun"
          ? { of, x: Math.min(f, 1) }
          : { of: "easy", x: of === "easy" ? Math.min(f, 1) : 1 };
    } else if (typeof y.speed === "number" && !y.run) y.speed = { of: "easy", x: 1 };
    if (y.pct !== undefined) {
      delete y.pct;
      y.lvl = -10;
    } else if ("lvl" in y) y.lvl = Math.min(y.lvl ?? 0, -10);
    if ("ramp" in y) y.ramp = "low";
    if (y.rpm !== undefined) {
      y.rpm = Math.min(y.rpm, 70);
      delete y.stand;
    }
    if (y.rate) y.rate = [Math.min(y.rate[0], 18), Math.min(y.rate[1], 20)];
    if (y.split) y.split = 1;
    return y;
  });
  const name = steps.some((x) => x.run) ? EASY.run : (EASY.names[s.machine] ?? s.name);
  return { ...s, name, hill: false, test: false, eased: true, steps };
}

/** No part above `max`. */
export function capEffort(s: Session, max: number): Session {
  /* a test stops climbing at the last stage that is allowed */
  const allowed = s.steps.filter((x) => x.effort <= max);
  const last = (key: "pct" | "stage") =>
    Math.max(0, ...allowed.flatMap((x) => (x[key] != null ? [x[key]] : [])));
  const top = { pct: last("pct"), stage: last("stage") };
  const fixed = s.test
    ? Math.max(0, ...allowed.flatMap((x) => (typeof x.speed === "number" ? [x.speed] : [])))
    : 0;
  const steps = s.steps.map((x) => {
    if (x.effort <= max) return { ...x };
    const y: Step = { ...x, effort: max, name: STEP.steady };
    for (const k of ["pct", "stage"] as const)
      if (y[k] != null) {
        if (top[k]) y[k] = top[k];
        else delete y[k];
      }
    if (s.test && typeof y.speed === "number") y.speed = fixed || { of: "steady", x: 1 };
    if (typeof y.speed === "object") y.speed = { of: y.speed.of, x: Math.min(y.speed.x, 1) };
    if ("lvl" in y && y.pct === undefined) y.lvl = Math.min(y.lvl ?? 0, 0);
    if (y.rate) y.rate = [Math.min(y.rate[0], 22), Math.min(y.rate[1], 22)];
    if (y.split) y.split = Math.max(y.split, 0.95);
    return y;
  });
  const changed = s.steps.some((x) => x.effort > max);
  const name = changed ? EASY.steady(EASY.steadyNames[s.machine] || "walk") : s.name;
  if (s.machine === "timer") return { ...s, test: false, eased: true, steps };
  return {
    ...s,
    name: changed && steps.some((x) => x.run) ? EASY.steadyRun : name,
    test: false,
    eased: true,
    steps,
  };
}

const seconds = (steps: readonly Step[]) => steps.reduce((a, x) => a + x.sec, 0);
const minutes = (steps: readonly Step[]) => Math.round(seconds(steps) / 0.6) / 100;

/**
 * Intervals are two or more hard work parts with something easier between them. Whole ones go, the
 * last first, until `target` seconds, at most `count` of them. null: no intervals.
 */
function fewer(steps: Step[], target: number, count = Infinity): Step[] | null {
  const hard = (x?: Step) => x?.kind === "work" && x.effort >= 3;
  const gap = (x?: Step) => x?.kind === "easy" || x?.kind === "rest";
  /* [first, last] of each interval. Hard parts that follow each other are one */
  let list = steps;
  const intervals = () =>
    list.reduce<[number, number][]>((out, x, i) => {
      if (!hard(x)) return out;
      const open = out[out.length - 1];
      if (hard(list[i - 1]) && open) open[1] = i;
      else out.push([i, i]);
      return out;
    }, []);
  const all = intervals();
  const apart = all.slice(1).every((x, k) => list.slice(at(all, k)[1] + 1, x[0]).some(gap));
  if (all.length < 2 || !apart) return null;
  while (count-- > 0 && seconds(list) > target && intervals().length > 1) {
    const found = intervals();
    const [from, to] = at(found, found.length - 1);
    const other = gap(list[to + 1]) ? to + 1 : from - 1;
    list = list.filter((_, i) => i !== other && (i < from || i > to));
  }
  return list;
}

/** After 10 to 20 days: a picked workout without its last interval. Without intervals, the same one. */
export function dropOne(s: Session): Session {
  const steps = !s.test && fewer(s.steps, 0, 1);
  return steps ? { ...s, min: minutes(steps), steps } : s;
}

/** "No standing": the standing parts are really gone, and "Stand up" becomes an easy part. */
export function noStand(s: Session): Session {
  if (!s.steps.some((x) => x.stand)) return s;
  return {
    ...s,
    name: EASY.ride,
    hill: false,
    eased: true,
    steps: s.steps.map(({ stand, ...x }) =>
      stand ? { ...x, effort: 2, name: STEP.easy, kind: "easy", lvl: -10, rpm: 70 } : x,
    ),
  };
}

/** The same workout in `min` minutes: whole intervals go, or else the middle shrinks. */
export function cut(s: Session, min: number): Session {
  const total = seconds(s.steps);
  const target = Math.round(min * 60);
  /* a test that is still a test keeps its length */
  if (s.test || target >= total) return s;
  const whole = fewer(s.steps, target);
  if (whole) return { ...s, min: minutes(whole), steps: whole };
  const end = s.steps.length - 1;
  const ends = end > 1 ? at(s.steps, 0).sec + at(s.steps, end).sec : 0;
  const keep = !!ends && target - ends >= (total - ends) * 0.3;
  const f = keep ? (target - ends) / (total - ends) : target / total;
  const steps = s.steps.map((x, i) => ({
    ...x,
    sec: keep && (!i || i === end) ? x.sec : Math.max(10, Math.round((x.sec * f) / 10) * 10),
  }));
  const tail = at(steps, end);
  tail.sec = Math.max(10, tail.sec + target - steps.reduce((a, x) => a + x.sec, 0));
  return { ...s, min, steps };
}

/**
 * Under 32 steps a minute easy is the slowest speed, so an easy stair workout gets one minute on and
 * one off. The same length, so the minutes in its title stay true.
 */
export function stairBreaks(s: Session, me: Me = {}): Session {
  if (s.machine !== "climb" || me.stairLevels || !(me.stairS !== undefined && me.stairS < 32))
    return s;
  if (s.steps.some((x) => x.effort > 2 || !x.effort) || !s.steps.some((x) => x.effort === 2))
    return s;
  const steps = s.steps.flatMap((x): Step[] =>
    x.effort < 2
      ? [x]
      : Array.from({ length: Math.ceil(x.sec / 60) }, (_, i) => {
          const sec = Math.min(60, x.sec - 60 * i);
          return i % 2 ? { sec, effort: 0, name: STEP.restShort, kind: "rest" } : { ...x, sec };
        }),
  );
  return { ...s, steps };
}
