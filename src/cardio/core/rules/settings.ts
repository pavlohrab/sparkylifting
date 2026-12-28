/** The numbers to set on the machine, by the formulas of topics 1 to 3, the bike and the stair climber. */
import type { LogStep, Me, Ramp, Session, Settings, Step } from "../types";
import { KNOB } from "../words";
import { clamp, r1, up } from "./numbers";

export function settings(s: Step, me: Me = {}): Settings {
  const out: Settings = {};
  if (s.speed !== undefined) {
    const max = me.maxInc ?? Infinity;
    const speeds = {
      easy: me.easy ?? 3.6,
      steady: me.steady ?? 4.5,
      easyrun: me.easyrun ?? 7,
    };
    let inc = Math.min(s.inc || 0, max);
    let v: number;
    if (typeof s.speed === "number") v = s.run && me.run ? me.run : s.speed;
    else {
      const at = Math.min(s.speed.at ?? inc, max);
      v = (speeds[s.speed.of] * s.speed.x) / (1 + (s.run ? 0.045 : 0.09) * at);
      /* a slow jog under 7.0 is a walk at the Easy speed */
      if (s.run && s.speed.of === "easyrun" && s.speed.x < 1 && v < 7) v = speeds.easy;
      else if (!s.run && v > 6.5) {
        inc = Math.min(max, 15, inc + Math.round(((v / 6.5 - 1) / 0.09) * 2) / 2);
        v = 6.5;
      }
    }
    /* plus: what Easier and Harder add */
    /* Easier stops at 1.5, and never raises a speed that is under it */
    out.speed = r1(s.plus ? Math.max(Math.min(1.5, v), v + s.plus) : v);
    out.inc = inc;
  }
  if (s.lvl !== undefined && s.rpm !== undefined) Object.assign(out, ride(s, s.lvl, s.rpm, me));
  else if (s.stair && s.effort) Object.assign(out, stair(s, me));
  else if (s.lvl !== undefined) Object.assign(out, ellip(s, s.lvl, me));
  if (s.rate !== undefined) {
    out.rate = s.rate;
    out.split = s.split && me.E ? Math.round(me.E * s.split) : null;
  }
  return out;
}

const LOWER: Record<string, number> = { "-10": -20, "-5": -10, "0": -10, "5": 0, "10": 5 };

function ellip(s: Step, stepLvl: number | null, me: Me): Settings {
  const L = me.levels || 20;
  const S = me.S ?? up(L * 0.25);
  const own = me.spm || 120;
  const ramp: Ramp | null = me.ramp && s.ramp ? s.ramp : null;
  const level = (lvl: number) => {
    const exact = S + (lvl / 100) * L - (ramp === "mid" || ramp === "high" ? 0.05 * L : 0);
    return lvl === 5 ? Math.ceil(exact - 1e-9) : up(exact);
  };
  let spm = (s.spm ?? NaN) - 120 + own;
  let n: number;
  if (s.pct !== undefined) n = Math.max(1, up((s.pct / 100) * L));
  else {
    n = level(stepLvl ?? 0);
    /* two neighboring efforts on one level differ by 10 strides */
    const lower = LOWER[String(stepLvl)];
    if (lower !== undefined && level(lower) === n && n >= 1 && n <= L) spm += 10;
    if (n < 1) spm -= 5 * Math.ceil((1 - n) / (0.05 * L) - 1e-9);
    if (n > L) spm += 5 * Math.ceil((n - L) / (0.05 * L) - 1e-9);
  }
  /* level: a cap, after "A little" */
  const out: Settings = {
    lvl: Math.max(1, Math.min(L, n, s.level ?? L)),
    spm: Math.min(150, spm),
  };
  if (ramp) out.ramp = ramp;
  return out;
}

const KNOB_OF: Record<string, string> = {
  "1": KNOB.light,
  "2": KNOB.feel,
  "3": KNOB.bit,
  "4": KNOB.words,
  hill: KNOB.hill,
};

/* bike (12-bike.md). me: bikeS, bikeLevels, knob, rpm (own cadence), watts (at Steady), recumbent */
function ride(s: Step, stepLvl: number | null, stepRpm: number, me: Me): Settings {
  const L = me.bikeLevels || 20;
  const S = me.bikeS ?? up(L * 0.25);
  let rpm = stepRpm + (me.rpm || 70) - 70;
  const out: Settings = {};
  if (me.knob)
    out.knob =
      s.pct !== undefined
        ? KNOB.stage
        : KNOB_OF[stepLvl === 5 && stepRpm === 60 ? "hill" : String(s.effort)];
  else {
    const exact = s.pct !== undefined ? (s.pct / 100) * L : S + ((stepLvl ?? 0) / 100) * L;
    const n = stepLvl === 5 ? Math.ceil(exact - 1e-9) : up(exact);
    /* outside the machine's levels the legs change instead */
    if (s.pct === undefined && n < 1) rpm -= 5 * Math.ceil((1 - n) / (0.05 * L) - 1e-9);
    if (s.pct === undefined && n > L) rpm += 5 * Math.ceil((n - L) / (0.05 * L) - 1e-9);
    out.lvl = clamp(n, 1, Math.min(L, s.level ?? L));
  }
  out.rpm = clamp(rpm, 50, 100);
  if (me.watts && s.pct === undefined)
    out.watts = Math.round(me.watts * ([0, 0.5, 0.7, 1, 1.2, 1.2][s.effort] ?? NaN));
  if (s.stand && !me.recumbent) out.stand = true;
  return out;
}

/* stair climber (13). me: stairS (none before the test: the slowest), stairLevels (only levels), stairSlow */
function stair(s: Step, me: Me): Settings {
  const S = me.stairS;
  if (me.stairLevels)
    return {
      lvl: s.stage || (!S || s.slow ? 1 : Math.max(1, S + ([0, -3, -2, 0, 1, 1][s.effort] ?? NaN))),
    };
  const slow = me.stairSlow || 24;
  return {
    spm: s.stage
      ? slow + 7 * (s.stage - 1)
      : !S || s.slow
        ? slow
        : Math.max(slow, up(S * ([0, 0.6, 0.75, 1, 1.2, 1.2][s.effort] ?? NaN))),
  };
}

/** The steps of a log entry, with the speed or split that was set, so the calories can count them. */
export function logSteps(ses: Session, me: Me = {}): LogStep[] {
  return ses.steps.map((s) => {
    const n = settings(s, me);
    return {
      sec: s.sec,
      effort: s.effort,
      ...(s.inc != null ? { inc: n.inc ?? s.inc } : {}),
      ...(s.run ? { run: true } : {}),
      ...(s.arms ? { arms: true } : {}),
      ...(s.stand && !me.recumbent ? { stand: true } : {}),
      ...(n.speed != null ? { speed: n.speed } : {}),
      ...(n.split != null ? { split: n.split } : {}),
    };
  });
}
