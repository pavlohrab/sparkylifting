/** Weighted minutes for each muscle, and which muscles are not rested (6-rules 4.1, 4.2). */
import { SESSIONS } from "../sessions";
import type {
  CardioEntry,
  Entry,
  ExerciseLookup,
  Muscle,
  MuscleMinutes,
  MuscleSource,
  PlainEntry,
  TimerEntry,
} from "../types";
import { isHard } from "./effort";

const WEIGHT: readonly number[] = [0, 0, 0.3, 0.6, 1.2, 2];
/** The muscles of the app that cardio counts. */
const M = [
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "shins",
  "adductors",
  "hip-flexors",
  "lower-back",
  "lats",
  "upper-back",
  "biceps",
  "forearms",
  "chest",
  "triceps",
  "rear-delts",
  "abs",
  "front-delts",
  "side-delts",
] as const satisfies readonly Muscle[];

const col = (shares: number[]): MuscleMinutes =>
  Object.fromEntries(M.map((m, i) => [m, shares[i]]));
const SHARE = {
  walk: col([0.1, 0.1, 0.1, 0.2, 0.1, 0, 0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  hill: col([0.5, 0.5, 0.5, 0.6, 0.2, 0.1, 0.2, 0.2, 0, 0, 0, 0, 0, 0, 0, 0.1]),
  run: col([1, 0.8, 0.7, 1, 0.5, 0.6, 0.5, 0.1, 0, 0, 0, 0, 0, 0, 0, 0.1]),
  ellip: col([0.5, 0.3, 0.5, 0.3, 0.1, 0.1, 0.2, 0.1, 0, 0, 0, 0, 0, 0, 0, 0.1]),
  row: col([0.8, 0.4, 0.6, 0.3, 0.1, 0.1, 0.2, 0.6, 0.7, 0.7, 0.5, 0.5, 0.1, 0.1, 0.4, 0.3]),
  bike: col([0.6, 0.3, 0.4, 0.3, 0.1, 0, 0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  stand: col([0.7, 0.3, 0.6, 0.3, 0.1, 0, 0.2, 0.1, 0, 0, 0.1, 0, 0, 0.1, 0, 0.1]),
  climb: col([0.6, 0.3, 0.6, 0.4, 0.1, 0, 0.2, 0.1, 0, 0, 0, 0, 0, 0, 0, 0.1]),
  ski: col([0.3, 0.3, 0.3, 0.1, 0, 0, 0.4, 0.4, 0.7, 0.3, 0.1, 0.3, 0.1, 0.6, 0.4, 0.6]),
  rope: col([0.5, 0.2, 0.2, 1, 0.3, 0, 0.1, 0, 0, 0, 0, 0.3, 0, 0, 0, 0.1]),
  armerg: col([0, 0, 0, 0, 0, 0, 0, 0.1, 0.3, 0.3, 0.5, 0.3, 0.3, 0.5, 0.1, 0.1, 0.6]),
};
const ARMS: MuscleMinutes = {
  lats: 0.2,
  "upper-back": 0.2,
  biceps: 0.1,
  forearms: 0.1,
  chest: 0.1,
  triceps: 0.1,
};

const round = (v: number) => Math.round(v * 100) / 100;

/** A log step carries sec, effort and inc; whether it was a run is read from the workout. */
export function stepsOf(e: Entry) {
  if (e.kind === "timer") return [];
  const plan = SESSIONS[e.id];
  return (e.steps || []).map((s, i) => ({
    ...s,
    run:
      s.run ??
      (e.eased ? false : e.machine === "run" && !plan ? s.effort >= 3 : !!plan?.steps[i]?.run),
    arms: s.arms ?? e.arms ?? !!plan?.steps[i]?.arms,
  }));
}

/* The one mapping to the catalog: the mock's p and s are the catalog's primary and secondary. */
function catalogShare(e: PlainEntry | TimerEntry, lookup?: ExerciseLookup): MuscleMinutes {
  const own = "p" in e && (e.p || e.s) ? { primary: e.p, secondary: e.s } : undefined;
  const x = own ?? (e.ex ? lookup?.(e.ex) : undefined);
  return Object.fromEntries([
    ...(x?.secondary || []).map((m) => [m, 0.3]),
    ...(x?.primary || []).map((m) => [m, 0.6]),
  ]);
}

/* minutes times the weight of the effort times the share of each muscle */
function shared(share: MuscleMinutes, sec: number, effort: number): MuscleMinutes {
  const out: MuscleMinutes = {};
  for (const m of M) {
    const part = share[m];
    if (part) out[m] = round((sec / 60) * (WEIGHT[effort] ?? NaN) * part);
  }
  return out;
}

/* jump rope, ski erg, arm ergometer and walking have their own shares (13, section 7) */
const OWN: Record<string, keyof typeof SHARE> = {
  "jump-rope": "rope",
  "ski-erg": "ski",
  "arm-ergometer": "armerg",
  walking: "walk",
};

/* a workout that felt "Hard": its parts of effort 2 and 3 count one effort higher (SPEC.md 15) */
const felt = (e: MuscleSource, effort: number) =>
  "feel" in e && e.feel === "hard" && (effort === 2 || effort === 3) ? effort + 1 : effort;

export function muscles(e: MuscleSource, lookup?: ExerciseLookup): MuscleMinutes {
  if (e.kind === "timer") {
    const own = OWN[e.ex ?? ""];
    return shared(own ? SHARE[own] : catalogShare(e, lookup), e.sec, felt(e, e.effort || 3));
  }
  /* a part with only minutes (bike, stairs, ski): effort 3 throughout */
  if (e.kind) {
    const share =
      e.kind === "bike" ? SHARE.bike : e.kind === "stairs" ? SHARE.climb : catalogShare(e, lookup);
    return shared(share, e.done, felt(e, 3));
  }
  const out: MuscleMinutes = {};
  for (const s of stepsOf(e)) {
    const inc = s.inc || 0;
    const machine = s.machine ?? e.machine;
    const kind =
      machine === "row" || machine === "ellip" || machine === "climb"
        ? machine
        : machine === "bike"
          ? s.stand
            ? "stand"
            : "bike"
          : s.run
            ? "run"
            : inc >= 5
              ? "hill"
              : "walk";
    const share: MuscleMinutes = { ...SHARE[kind] };
    if (kind === "run" && inc >= 3) {
      share.glutes = 1;
      share.calves = 1.2;
    }
    if (kind === "run" && inc < 0) share.quads = 1.5;
    if (kind === "ellip" && s.arms) Object.assign(share, ARMS);
    for (const m of M) {
      const part = share[m];
      if (part) out[m] = (out[m] || 0) + (s.sec / 60) * (WEIGHT[felt(e, s.effort)] ?? NaN) * part;
    }
  }
  for (const m of M) if (m in out) out[m] = round(out[m] ?? 0);
  return out;
}

/**
 * The muscles that a workout is mainly for, with half of the work or more, however short or easy
 * it was. A walk on the flat has none.
 */
export function mainMuscles(given: MuscleSource, lookup?: ExerciseLookup): string[] {
  const minute = (one: MuscleSource) =>
    Object.entries(muscles(one, lookup)).flatMap(([m, v]) => (v >= 0.3 ? [m] : []));
  // "Hard" would count the helping muscles too
  const e = { ...given, ...("feel" in given && { feel: null }) } as MuscleSource;
  if (e.kind === "timer") return minute({ ...e, sec: 60, effort: 3 });
  if (e.kind) return minute({ ...e, done: 60 });
  const each = stepsOf(e).flatMap((s) => minute({ ...e, steps: [{ ...s, sec: 60, effort: 3 }] }));
  return [...new Set(each)];
}

export const hasRun = (e: Entry) =>
  (e.kind === undefined && e.machine === "run") || stepsOf(e).some((s) => s.run);

/**
 * The days that each muscle needs. Pass the log to see whether this is the first hard run in 28
 * days.
 */
export function notRested(
  e: CardioEntry | TimerEntry,
  log?: readonly Entry[],
  lookup?: ExerciseLookup,
): MuscleMinutes {
  const out: MuscleMinutes = {};
  const hard = isHard(e);
  const steps = stepsOf(e);
  const runs = steps.some((s) => s.run);
  const flat = () => steps.every((s) => (s.inc || 0) < 5);
  const soft =
    e.kind === "timer"
      ? false
      : e.machine === "ellip" ||
        (e.machine === "bike" && !hard) ||
        (!["row", "bike", "climb"].includes(e.machine) && !runs && flat());
  const downhill = steps.some((s) => (s.inc || 0) < 0);
  const first =
    runs &&
    hard &&
    log &&
    !log.some((x) => x !== e && x.day < e.day && e.day - x.day <= 28 && isHard(x) && hasRun(x));
  const worked = muscles(e, lookup);
  for (const m of Object.keys(worked)) {
    if (!isCounted(m)) continue;
    const v = worked[m] ?? 0;
    if (v < 5) continue;
    let d = (hard && v >= 10) || v >= 30 ? 2 : 1;
    if (soft) d = Math.min(d, e.feel === "hard" ? 2 : 1);
    if ((first || downhill) && (m === "quads" || m === "calves") && v >= 10) d = 3;
    out[m] = d;
  }
  return out;
}
const isCounted = (m: string): m is (typeof M)[number] => (M as readonly string[]).includes(m);
