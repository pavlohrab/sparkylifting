/** What the clock shows for one part, and what Easier and Harder move. */
import { up } from "./rules/numbers";
import { settings } from "./rules/settings";
import type { Me, Session, Step } from "./types";
import { CLOCK, EFFORT_WORDS } from "./words";

export type StepValueKey =
  | "rest"
  | "name"
  | "knob"
  | "lvl"
  | "rpm"
  | "step"
  | "inc"
  | "speed"
  | "gait"
  | "split"
  | "rate"
  | "effort"
  | "spm"
  | "ramp";
/** The one to change first is first. `short` is for the line "Next". */
export type StepValue = { key: StepValueKey; big: string; unit: string; short: string };

/** Walk or Run, for the clock of a workout that has running in it. */
export const gait = (x: Step): string =>
  x.name === CLOCK.walkOrJog
    ? x.name
    : /\bwalk/i.test(x.name)
      ? CLOCK.walk
      : (typeof x.speed === "object" && x.speed.of === "easyrun") || /\b(run|jog)\b/i.test(x.name)
        ? CLOCK.run
        : CLOCK.walk;

const clockText = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
const rateText = (r: readonly number[]) => (r[0] === r[1] ? `${r[0]}` : `${r[0]} to ${r[1]}`);

export function stepValues(st: Step, ses: Session, me: Me): StepValue[] {
  const out: StepValue[] = [];
  const add = (key: StepValueKey, big: string, unit = "", short = "") =>
    out.push({ key, big, unit, short });
  if (!st.effort && ses.machine !== "timer") {
    const unit =
      ses.machine === "row"
        ? CLOCK.offSeat
        : ses.machine === "climb"
          ? CLOCK.holdRail
          : CLOCK.breathe;
    add("rest", CLOCK.rest, unit);
    return out;
  }
  const n = settings(st, me);
  if (ses.machine === "timer") {
    add("name", st.name, "", st.name.toLowerCase());
    return out;
  }
  /* a part of the first rows says what to do, not how hard it is */
  if (st.kind === "drill") {
    add("name", st.name, "", st.name);
    if (n.rate != null)
      add("rate", rateText(n.rate), CLOCK.strokesUnit, CLOCK.strokes(rateText(n.rate)));
    return out;
  }
  if (ses.machine === "bike") {
    if (n.knob) add("knob", n.knob, "", n.knob.toLowerCase());
    else add("lvl", `${n.lvl}`, CLOCK.level, CLOCK.levelShort(`${n.lvl}`));
    add("rpm", `${n.rpm}`, CLOCK.turnsUnit, CLOCK.turns(`${n.rpm}`));
    return out;
  }
  if (ses.machine === "climb" && n.speed == null) {
    /* before the level test there is no number of your own, only the slowest speed */
    if (!me.stairS && !me.showSteps) add("knob", CLOCK.slowest, "", CLOCK.slowestShort);
    else if (n.lvl != null) add("lvl", `${n.lvl}`, CLOCK.level, CLOCK.levelShort(`${n.lvl}`));
    else add("step", `${n.spm}`, CLOCK.stepsUnit, CLOCK.steps(`${n.spm}`));
    return out;
  }
  if (n.inc != null && (ses.hill || n.inc > 0))
    add("inc", `${n.inc}%`, CLOCK.incline, CLOCK.inclineShort(`${n.inc}`));
  if (n.speed != null) {
    const v = (Math.round(n.speed * 10) / 10).toFixed(1);
    add("speed", v, CLOCK.kmh, CLOCK.speed(v));
  }
  /* a workout with running in it says which part is walked */
  if (["run", "tread"].includes(ses.machine) && ses.steps.some((x) => gait(x) !== CLOCK.walk))
    add("gait", gait(st), "", gait(st).toLowerCase());
  if (n.lvl != null) add("lvl", `${n.lvl}`, CLOCK.level, CLOCK.levelShort(`${n.lvl}`));
  if (n.split != null)
    add("split", clockText(n.split), CLOCK.splitUnit, CLOCK.split(clockText(n.split)));
  if (n.rate != null)
    add("rate", rateText(n.rate), CLOCK.strokesUnit, CLOCK.strokes(rateText(n.rate)));
  if (ses.machine === "row" && n.split == null) {
    const word = EFFORT_WORDS[st.effort] ?? "";
    // After the stroke rate it goes on in the same line
    add("effort", out.length ? word : word.charAt(0).toUpperCase() + word.slice(1), "", word);
  }
  if (n.spm != null) add("spm", `${n.spm}`, CLOCK.stepsUnit, CLOCK.steps(`${n.spm}`));
  if (n.ramp != null) add("ramp", n.ramp, CLOCK.ramp, CLOCK.rampShort(n.ramp));
  if (!out.length) add("name", st.name, "", st.name);
  return out;
}

/**
 * Easier (-1) and Harder (1) move by one notch. Where there is no incline to move, the speed moves.
 * The timer, a knob and the stairs before their test have nothing to move.
 */
export function adjust(ses: Session, me: Me, n: number): [Session, Me] {
  if (!n || ses.machine === "timer") return [ses, me];
  const start = (levels?: number) => up((levels || 20) * 0.25);
  if (ses.machine === "ellip")
    return [ses, { ...me, S: Math.max(1, (me.S ?? start(me.levels)) + n) }];
  if (ses.machine === "bike")
    return [
      ses,
      me.knob ? me : { ...me, bikeS: Math.max(1, (me.bikeS ?? start(me.bikeLevels)) + n) },
    ];
  if (ses.machine === "climb")
    return [
      ses,
      me.stairS ? { ...me, stairS: Math.max(1, me.stairS + (me.stairLevels ? 1 : 3) * n) } : me,
    ];
  if (ses.machine === "row") {
    if (me.E) return [ses, { ...me, E: me.E - 3 * n }];
    const rate = (v: number) => Math.max(16, Math.min(30, v + n));
    const steps = ses.steps.map((x): Step =>
      x.rate && x.kind !== "drill" ? { ...x, rate: [rate(x.rate[0]), rate(x.rate[1])] } : x,
    );
    return [{ ...ses, steps }, me];
  }
  const steps = ses.steps.map((x): Step => {
    if (!x.effort || x.speed === undefined) return x;
    /* most treadmills stop at 15% */
    const incline = x.inc ?? 0;
    const inc =
      ses.hill && x.effort > 1 && incline > 0 ? Math.max(0, Math.min(15, incline + n)) : null;
    if (inc !== null && inc !== incline) {
      /* the speed stays as it was at the old incline, or it would rise as the incline falls */
      const { speed } = x;
      const kept = typeof speed === "object" ? { ...speed, at: speed.at ?? incline } : speed;
      return { ...x, inc, speed: kept };
    }
    return { ...x, plus: (x.plus ?? 0) + (x.run ? 0.5 : 0.2) * n };
  });
  return [{ ...ses, steps }, me];
}
