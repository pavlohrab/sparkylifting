/** The one suggested workout, the other lengths, and what is still locked. */
import { PROGRAMS } from "./programs";
import { easyLen, FREE, freeId, ladderLen, LENGTHS, type Length } from "./rules/free";
import { met } from "./rules/targets";
import { offerTest } from "./rules/start";
import { SESSIONS } from "./sessions";
import type { CardioEntry, Entry, Machine, Me, NextResult } from "./types";
import { WHY } from "./words";

/** The shape before: a tapped length with the number of workouts saved on the machine then. */
export type Tapped = { len: Length; own: number };
export type Lengths = Partial<Record<Machine, Length | Tapped>>;

export { LENGTHS, type Length };

/* easy workouts of 10, 20 and 30 minutes. The rower's and the stairs' very first one has its own */
const EASY: Record<Exclude<Machine, "run">, readonly [string, string, string]> = {
  tread: ["tread-walk-10m", "tread-walk-20m", "tread-walk-30m"],
  ellip: ["ellip-first10", "ellip-easy20", "ellip-easy30"],
  row: ["row-r3", "row-easy-20m", "row-easy-30m"],
  bike: ["bike-easy10", "bike-easy20", "bike-easy30"],
  climb: ["climb-easy-10m", "climb-easy-20m", "climb-easy-30m"],
};
const FIRST10: Partial<Record<Machine, string>> = { row: "row-r1", climb: "climb-mini" };

const cardio = (log: readonly Entry[]) => log.filter((e): e is CardioEntry => e.kind !== "timer");

/** The saved workouts on the machine. */
const savedOn = (m: Machine, log: readonly Entry[]) =>
  cardio(log).filter((e) => e.machine === m && !e.free).length;

/** The length that the rules give, and why it is another one than last time, or "". */
export function nextLength(m: Machine, all: readonly Entry[], today: number, hold: boolean) {
  /* while a pain or a break holds the machine, an empty workout makes nothing longer */
  const log = hold ? all.filter((e) => e.kind === "timer" || !e.free) : all;
  const len = easyLen(m, log, today, hold);
  const [before, newest] = cardio(log)
    .filter((e) => e.machine === m && e.day <= today && !e.eased && !e.hurt)
    .slice(-2);
  const isHard = (e?: CardioEntry) => e?.feel === "hard" && !e.free;
  const isAgain = isHard(before) && isHard(newest) && before!.planned === newest!.planned;
  /* a step between the tapped lengths goes down the ladder, not down a tapped length */
  const isStep =
    !!newest && FREE[m].includes(newest.id) && !LENGTHS.some((n) => n * 60 === newest.planned);
  if (isAgain && !isStep && len > 10) {
    return { len: LENGTHS[LENGTHS.indexOf(len) - 1]!, why: WHY.stepShorter };
  }
  /* nothing grows while something holds the machine. Running follows its plan */
  const step = hold || m === "run" ? { min: len, more: 0 } : ladderLen(m, all, today, len);
  if (isAgain && step.min * 60 < newest!.planned) return { len: step.min, why: WHY.stepShorter };
  if (step.min > len) return { len: step.min, why: step.more ? WHY.finished(step.more) : "" };
  /* "Too easy" twice makes it a tapped length longer than the last ones */
  const isLonger = !!newest && len > easyLen(m, log, today, true);
  return { len, why: isLonger ? WHY.easyTwice : "" };
}

/**
 * A tapped length holds until the next saved workout there, which forgets it. Then the rule says it.
 * `hold`: something limits the machine today.
 */
export function length(
  m: Machine,
  log: readonly Entry[],
  len: Lengths,
  today: number,
  hold: boolean,
): number {
  const pick = len[m];
  if (typeof pick === "number") return pick;
  return pick?.own === savedOn(m, log) ? pick.len : nextLength(m, log, today, hold).len;
}

export function easyId(m: Machine, log: readonly Entry[], min: number): string | undefined {
  if (min === 10 && FIRST10[m] && !cardio(log).some((e) => e.machine === m)) return FIRST10[m];
  if (m === "run") return undefined;
  const tapped = LENGTHS.indexOf(min as Length);
  return tapped < 0 ? freeId(m, min) : EASY[m][tapped];
}

export const planIds = (plan: string): string[] => PROGRAMS[plan]?.weeks.flatMap((w) => w.s) ?? [];

export type Opening = {
  log: readonly Entry[];
  today: number;
  me: Me;
  /** Every plan that was ever used. Its workouts stay open. */
  opened: readonly string[];
  /** The plan that is followed. */
  plan?: { id: string } | null;
};

/* when the sentence in needs.text is true */
function sentence(id: string, o: Opening): boolean {
  const s = SESSIONS[id]!;
  if (s.needs?.gate) return met(s, o.log);
  const t = s.needs?.text ?? "";
  const all = cardio(o.log);
  const log = all.filter((e) => e.machine === s.machine && !e.hurt);
  const span = (days: number) =>
    log.length > 0 && o.today - Math.min(...log.map((e) => e.day)) >= days;
  const did = (what: string, n = 1) => all.filter((e) => e.id === what && !e.hurt).length >= n;
  const easy = (min: number) =>
    log.some((e) => e.done >= min * 60 * 0.95 && e.feel && e.feel !== "hard");
  if (/jog for/.test(t)) return all.some((e) => !e.hurt && e.steps?.some((x) => x.run));
  if (/four climbs/.test(t))
    return log.filter((e) => e.feel === "ok" && e.steps.some((x) => (x.inc ?? 0) >= 8)).length >= 4;
  if (/four weeks/.test(t)) return span(28);
  if (/six workouts/.test(t)) return log.length >= 6;
  if (/20 easy/.test(t)) return easy(20);
  if (/Two hills/.test(t)) return did("ellip-twohills");
  if (/45 easy/.test(t)) return did("ellip-climb") && easy(45);
  if (/30 easy|30 minutes are/.test(t)) return easy(30);
  if (/30 steady/.test(t)) return did("ellip-steady30");
  if (/Learn to row/.test(t)) return did("row-t1");
  if (/week 7 of Row for fitness|Row for fitness/.test(t)) return did("row-t1", 2);
  /* the workouts of "From week 3" are in the plan itself, which opens them */
  if (/week [345]$|week 7 of Toward 5 km/.test(t)) return false;
  if (/five weeks/.test(t)) return span(35);
  if (/eight weeks/.test(t)) return span(56);
  if (/25 minutes or less/.test(t)) {
    const minutes = Math.max(0, ...log.map((e) => e.done / 60));
    return !s.test || offerTest(id, { ...o.me, minutes });
  }
  return false;
}

/** A hard workout waits for six saved ones without a pain. A plan brings its own. */
export function locked(id: string, o: Opening): boolean {
  const s = SESSIONS[id];
  if (!s || o.opened.some((p) => planIds(p).includes(id))) return false;
  if (o.plan && planIds(o.plan.id).includes(id)) return false;
  if (o.log.some((e) => e.kind !== "timer" && e.id === id)) return false;
  const early =
    Math.max(...s.steps.map((x) => x.effort)) >= 4 && o.log.filter((e) => !e.hurt).length < 6;
  return early || (!!s.needs && !sentence(id, o));
}

/** A plan can be used when its first workout is open. */
export function planOpen(plan: string, o: Opening): boolean {
  const p = PROGRAMS[plan];
  if (!p || o.plan?.id === plan) return !!p;
  return p.needs ? met(p, o.log) : !locked(p.weeks[0]!.s[0]!, o);
}

/** The suggested workout first, then the other easy lengths. A plan has its next one. */
export function suggest(
  m: Machine,
  given: {
    log: readonly Entry[];
    chosen: number;
    plan: { id: string } | null;
    next: NextResult | null;
  },
): { first: string | null; more: string[] } {
  const { chosen } = given;
  const planned = given.plan && PROGRAMS[given.plan.id]?.machine === m;
  const ids = (
    planned || m === "run"
      ? [given.next?.id]
      : [chosen, ...LENGTHS.filter((n) => n !== chosen)].map((n) => easyId(m, given.log, n))
  ).filter((id): id is string => !!id && !!SESSIONS[id]);
  return { first: ids[0] ?? null, more: ids.slice(1, 3) };
}
