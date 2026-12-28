/** A workout made easier, capped, shorter, or with rests. */
import { at } from "../at";
import type { Me, Session, Step } from "../types";
import { EASY, STEP } from "../words";

/**
 * `walk`: running becomes walking (pain). Runs of the plans from zero always do, their one speed is
 * no easy run.
 */
export function easyVersion(s: Session, { walk }: { walk?: boolean } = {}): Session {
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
  /* the timer has no name of its own here and keeps the one it had */
  const name = steps.some((x) => x.run) ? EASY.run : (EASY.names[s.machine] ?? s.name);
  return { ...s, name, hill: false, test: false, eased: true, steps };
}

/** No part above `max`. */
export function capEffort(s: Session, max: number): Session {
  const steps = s.steps.map((x) => {
    if (x.effort <= max) return { ...x };
    const y: Step = { ...x, effort: max, name: STEP.steady };
    if (typeof y.speed === "object") y.speed = { of: y.speed.of, x: Math.min(y.speed.x, 1) };
    if ("lvl" in y) y.lvl = Math.min(y.lvl ?? 0, 0);
    if (y.rate) y.rate = [Math.min(y.rate[0], 22), Math.min(y.rate[1], 22)];
    if (y.split) y.split = Math.max(y.split, 0.95);
    return y;
  });
  const changed = s.steps.some((x) => x.effort > max);
  const name = changed ? EASY.steady(EASY.steadyNames[s.machine] || "walk") : s.name;
  return {
    ...s,
    name: changed && steps.some((x) => x.run) ? EASY.steadyRun : name,
    test: false,
    eased: true,
    steps,
  };
}

/** The same workout in `min` minutes: the middle shrinks, warm-up and cool-down stay while they can. */
export function cut(s: Session, min: number): Session {
  const total = s.steps.reduce((a, x) => a + x.sec, 0);
  const target = Math.round(min * 60);
  if (target >= total) return s;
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
