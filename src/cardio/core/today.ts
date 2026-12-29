/** One check for every workout: can it be done today, and what is done in its place. */
import { canPlace } from "./rules/day";
import { area, jumps, swap, timerColumn } from "./rules/pain";
import { capEffort, cut, dropOne, easyVersion, noStand, stairBreaks } from "./rules/adapt";
import { settings } from "./rules/settings";
import { ROUNDS_ONLY, SESSIONS, sessionById, timer } from "./sessions";
import type { DayPlace, Me, NextResult, Session, Step, SwapColumn } from "./types";
import { CHECK, PLACE, STEP, WHY } from "./words";

/** The column of table 5.2: running counts as running, a hill route as incline. */
export const column = (s: Session): SwapColumn =>
  s.machine === "timer"
    ? timerColumn(s.ex ?? "")
    : s.steps.some((x) => x.run)
      ? "run"
      : s.hill && s.machine === "tread"
        ? "incline"
        : s.machine === "run"
          ? "tread"
          : s.machine;

const SUB: Record<string, [string, string]> = {
  tread: ["walk-w1-a", "tread-easy10"],
  ellip: ["ellip-easy20", "ellip-first10"],
  row: ["row-r3", "row-r3"],
};
const hurts = (a: string, injured: boolean) => CHECK.why(a, injured);

/** One sentence for a machine that a pain or an injury closes, or "". */
export function shutLine(m: string, open: readonly string[], injured: readonly string[]): string {
  const a = open.find((x) => swap(m, [x]).ok === "no");
  return a
    ? CHECK.shut(hurts(area(a), injured.map(area).includes(area(a))), CHECK.noun[m] ?? "")
    : "";
}

/** No jumps after legs: a flat walk of the same length. */
export const flatWalk = (s: Session): Session => ({
  ...s,
  machine: "tread",
  name: CHECK.easyWalk,
  hill: false,
  eased: true,
  steps: [
    {
      sec: s.steps.reduce((a, x) => a + x.sec, 0),
      effort: 2,
      name: STEP.walk,
      kind: "easy",
      speed: { of: "easy", x: 1 },
      inc: 0,
    },
  ],
});

export type Judging = {
  /** Chest pain that no doctor has covered. */
  warned: boolean;
  /** Areas that hurt or are injured. */
  open: readonly string[];
  injured: readonly string[];
  day: DayPlace;
  me: Me;
  /** "Do as planned": every limit from the body today is skipped. A warning sign never is. */
  own: boolean;
};

export type Judged = {
  id: string;
  ses: Session;
  min: number;
  /** Why it is closed, another one or easier, or "". */
  line: string;
  /** Why it is easier, or "" where the rules give no reason. An injury is only in `line`. */
  why: string;
  kind: "go" | "easy" | "swap" | "closed";
  eased: boolean;
  injury: boolean;
  /** "Do as planned" would change what is done. */
  can: boolean;
  undo: boolean;
};

const minutesOf = (s: Session) => Math.round(s.steps.reduce((a, x) => a + x.sec, 0) / 60);
const top = (s: Session) => Math.max(...s.steps.map((x) => x.effort));

/** `n` is what `next` says for the machine of the workout. */
export function judge(id: string, n: NextResult | null, c: Judging): Judged | null {
  const ses = SESSIONS[id];
  return ses ? judgeSession(ses, c, n) : null;
}

/** For a workout that is in no list, such as the timer. */
export function judgeSession(ses: Session, c: Judging, n: NextResult | null = null): Judged {
  const out = limit(ses, n, c);
  const other = limit(ses, n, { ...c, own: !c.own });
  const differs =
    out.kind !== other.kind || JSON.stringify(out.ses.steps) !== JSON.stringify(other.ses.steps);
  return { ...out, can: !c.own && differs, undo: c.own && differs };
}

/**
 * The reason of a lighter workout. `n.why` is about the last workout, and one that was stopped or
 * hurt says nothing of an older one that was too hard and still keeps this one light.
 */
function lighterWhy({ row, kind, why, cut: isShort }: NextResult): string {
  if (row === 4 || !["go", "same", "up"].includes(kind)) return why;
  return isShort ? WHY.stoppedThree : WHY.wasHard;
}

function limit(ses: Session, n: NextResult | null, c: Judging): Omit<Judged, "can" | "undo"> {
  const { id } = ses;
  let why = "";
  const done = (
    kind: Judged["kind"],
    run: Session,
    line: string,
    eased = false,
    injury = false,
  ) => ({ id, ses: run, min: minutesOf(run), kind, line, why, eased, injury });
  if (c.warned) return done("closed", ses, CHECK.warning);
  const { own } = c;
  if (n?.kind === "closed" && (n.row === 1 || (n.row === 3 && !own)))
    return done("closed", ses, n.why);
  let run = stairBreaks(ses, c.me);
  let eased = false;
  let swapped = false;
  let injury = false;
  let shut = "";
  let injuryLine = "";
  const injured = c.injured.map(area);

  const areas = own ? [] : [...new Set(c.open.map(area))];
  const col = column(ses);
  const limiting = areas.filter((a) => swap(col, [a]).ok !== "yes");
  if (limiting.length) {
    const sw = swap(col, areas);
    /* an open injury wins over a pain in the same area, and over another area that limits as much */
    const worst = limiting.filter((a) => swap(col, [a]).ok === "no");
    const most = worst.length ? worst : limiting;
    const a = most.find((x) => injured.includes(x)) ?? most[0]!;
    injury = limiting.some((x) => injured.includes(x));
    const reason = hurts(a, injury);
    if (injury) injuryLine = `${CHECK.easier(reason)}.`;
    const noun = ses.machine === "timer" ? ses.name.toLowerCase() : (CHECK.noun[col] ?? "");
    if (!injury) why = `${CHECK.easier(reason)}.`;
    if (sw.ok === "easy") {
      run = cut(easyVersion(ses, { walk: true }), 20);
      if (ses.machine === "timer") run = { ...run, name: ses.name };
      eased = true;
    } else {
      const sub = SUB[sw.instead ?? ""];
      if (!sub) return done("closed", ses, CHECK.shut(reason, noun), false, injury);
      const other = sessionById(minutesOf(ses) <= 10 ? sub[1] : sub[0]);
      /* not longer than the one that it stands in for, and never under 10 minutes */
      run = cut(easyVersion(other, { walk: true }), Math.min(20, Math.max(10, minutesOf(ses))));
      /* a pain closes this one and something else stands in its place: then it says why */
      shut = CHECK.shut(reason, noun);
      why = "";
      eased = swapped = true;
    }
  }

  /* after a pain in running: two days off, then 30 minutes of walking */
  if (!own && !swapped && col === "run" && n?.row === 5 && n.kind === "closed")
    return done("closed", ses, n.why);
  if (!own && !swapped && !eased && col === "run" && n?.row === 5 && n.kind === "lighter") {
    run = sessionById("run-brisk");
    eased = swapped = true;
  }

  if (!own) {
    const d = c.day;
    const hard = run.steps.some((x) => x.effort > 2 || (x.inc ?? 0) > 0);
    const place = canPlace(run, d);
    const legs = d.legs || d.legsPrev || d.sore || d.notRested;
    const tired = d.sore ? WHY.soreLegs : legs ? WHY.notRested : "";
    if (ses.machine === "timer" && legs && jumps(ses.ex)) {
      run = flatWalk(ses);
      eased = swapped = true;
      why = tired;
    } else if (
      (hard && (legs || d.legsNext || "easy" in place)) ||
      (run.machine === "climb" && "easy" in place)
    ) {
      run = easyVersion(run);
      if (ses.machine === "timer") run = { ...run, name: ses.name };
      eased = true;
      why = tired || ("easy" in place ? place.why! : d.legsNext ? PLACE.legsTomorrow : "");
    }
  }

  /* a new machine's gentle start is for what we suggest, not for a workout somebody picks */
  const max = (!own && !n?.fresh && n?.max) || 5;
  if (top(run) > max) {
    run = max <= 2 ? easyVersion(run) : capEffort(run, max);
    if (ses.machine === "timer") run = { ...run, name: ses.name };
    eased = true;
  }

  /* half today, and the other shorter days. A shorter workout still counts */
  let shorter = false;
  /* 10 to 20 days: a picked workout loses one interval, the suggested one stays as it is */
  const fewer = !own && n?.one && n.id !== id ? dropOne(run) : run;
  if (fewer !== run) {
    run = fewer;
    shorter = true;
  } else if (!own && n?.cut && n.min !== undefined && n.min < minutesOf(run)) {
    run = cut(run, n.min);
    shorter = true;
  }
  /* what a pause or a pain of the last days made lighter has the reason of its row */
  if (!why && n && (shorter || (eased && max < 5))) why = lighterWhy(n);
  /* rope and the like on an easy day: 20 seconds on, 40 off */
  if (
    eased &&
    !swapped &&
    ses.machine === "timer" &&
    ROUNDS_ONLY.test(ses.ex ?? "") &&
    ses.pattern !== "20/40"
  ) {
    const short = timer("20/40", { ex: ses.ex, name: ses.name, rounds: ses.rounds });
    run = { ...easyVersion(short), id: ses.id, name: ses.name };
  }
  /* "No standing" means that the standing parts are gone */
  if (run.steps.some((x) => x.stand) && swap(col, areas).noStand) {
    run = { ...noStand(run), name: CHECK.easyRide };
    eased = true;
    const upper = areas.find((a) => swap(col, [a]).noStand)!;
    if (!injury && !why) why = `${CHECK.easier(hurts(upper, injured.includes(upper)))}.`;
  }
  return done(
    swapped ? "swap" : eased || shorter ? "easy" : "go",
    run,
    shut || (eased || shorter ? injuryLine || why : ""),
    eased,
    injury,
  );
}

/**
 * "A little": the same timeline, from part `from` on easy and flat, and no number higher than now.
 * Null where table 5.2 leaves out even that.
 */
export function little(ses: Session, word: string, from: number, me: Me): Session | null {
  const col =
    ses.machine === "run"
      ? "tread"
      : ses.machine === "timer"
        ? timerColumn(ses.ex ?? "")
        : ses.machine;
  if (swap(col, [area(word)]).ok === "no") return null;
  const now =
    ses.steps
      .slice(0, from + 1)
      .reverse()
      .find((x) => x.effort) ?? ses.steps.find((x) => x.effort)!;
  const cur = settings(now, me);
  const easy = easyVersion(ses, { walk: true });
  const belt = now.speed !== undefined;
  const steps = ses.steps.map((x, k): Step => {
    if (k < from || !x.effort) return { ...x };
    const y: Step = { ...easy.steps[k]! };
    delete y.plus;
    if (y.speed !== undefined) {
      /* also no faster than this part was, which Easier may have set */
      const own = settings(x, me).speed ?? Infinity;
      y.speed = Math.min(cur.speed ?? Infinity, own, settings({ ...y }, me).speed ?? Infinity);
      y.inc = 0;
      y.run = false;
    }
    if (cur.lvl != null) y.level = cur.lvl;
    if (y.rate) {
      /* a drill has no stroke rate to hold the others to: then the screen says the effort */
      y.rate = cur.rate
        ? [Math.min(y.rate[0], cur.rate[0]), Math.min(y.rate[1], cur.rate[1])]
        : undefined;
      y.split = now.split ? Math.max(y.split || 1, now.split) : null;
      y.effort = Math.min(y.effort, now.effort);
    }
    if (x.run || (x.inc ?? 0) > 0 || x.effort > 2 || (ses.hill && x.kind === "work"))
      y.name = belt ? STEP.walk : STEP.easy;
    return y;
  });
  return { ...easy, steps };
}
