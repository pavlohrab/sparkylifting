/**
 * A routine of the plan that fits today's body better, and two hard days in a row for the same
 * muscles. Ported from our prototype. Both are rules of thumb, and neither ever says that a muscle
 * is rested.
 */
import type { Muscle } from "../catalog/types";
import { type Body, partOf } from "./body";
import { stateOf } from "./bodyState";
import { leftOut } from "./dayPlan";
import { decide } from "./dayPlanRules";
import { PARTS, poolMinutes } from "./poolParts";
import { waitText } from "./poolReady";
import { affected, loadedBy } from "./poolSubstitute";
import type { PoolPart } from "./poolTypes";
import { isPool, type PoolRoutine, type Routine, type RoutineExercise } from "./routineTypes";
import { minutesOf, steadyPace, type Swimmer, swimNow, swum } from "./swimNow";
import { setsPerMuscle } from "./volume";
import type { Plan } from "./week";

/** A muscle is needed when it has at least this share of the most worked one. */
const NEEDED = 0.5;
/** A swim under this many minutes without a hard part is fine the day after a hard one. */
const SHORT_MINUTES = 25;

function needed(work: Partial<Record<Muscle, number>>): Muscle[] {
  const top = Math.max(0, ...Object.values(work));
  return (Object.keys(work) as Muscle[]).filter((muscle) => work[muscle]! >= top * NEEDED);
}

const isShortAndEasy = (parts: PoolPart[], pace: number | null): boolean =>
  parts.length > 0 &&
  parts.every(
    ({ part }) => PARTS[part].trains !== "power" && part !== "four" && part !== "counter",
  ) &&
  minutesOf(parts, pace) < SHORT_MINUTES;

const unique = (muscles: Muscle[]): Muscle[] => [...new Set(muscles)];

/**
 * `bad`: what an injury or a pain closes. `tired`: what it needs and isn't rested. `canStart`: it
 * can be offered in place of another.
 */
type Clash = { bad: Muscle[]; tired: Muscle[]; canStart: boolean };

/** Also a muscle that is sore or just back, because `stateOf` names only the strongest. */
const tiredOf = (muscles: Muscle[], body: Body): Muscle[] =>
  muscles.filter((muscle) => body.tired[muscle]);

function liftClash(exercises: RoutineExercise[], body: Body): Clash {
  const bad = exercises.filter((e) => leftOut(e, body)).map((e) => decide(e, body)!.muscle);
  const work = setsPerMuscle(exercises);
  return {
    bad: unique(bad),
    tired: tiredOf(needed(work), body),
    // Not one that a pain or an injury only makes lighter. Nobody can judge unknown muscles.
    canStart: exercises.length > 0 && exercises.every((e) => e.muscles && !decide(e, body)),
  };
}

/** Judged by what is swum today, with no yes to anything that the body closes. */
function poolClash(routine: PoolRoutine, swimmer: Swimmer, today: string): Clash {
  const { body, comeback, pace } = swimmer;
  const rows = swimNow(
    {
      ...{ parts: routine.parts, place: routine.place ?? "team", noBall: false, easy: false },
      ...{ noCornerFrom: null, asPlanned: [], accepted: {}, done: {} },
    },
    swimmer,
  );
  const parts = swum(rows);
  const main = rows.filter(({ planned }) => planned.part !== "easy");
  // In a comeback the easy swim that stays of every plan is the swim
  const isLeft =
    !!comeback || (main.length > 0 ? main : rows).some(({ now, joined }) => now || joined !== null);
  const all = affected(body, comeback);
  const waits = waitText(routine, body, comeback) ? loadedBy(routine.waits!, all) : [];
  const closed = isLeft && parts.length > 0 ? [] : rows.flatMap(({ loads }) => loads);
  const need = needed(poolMinutes(parts, steadyPace(pace), { rest: true }));
  return {
    bad: unique([
      ...[...waits, ...closed].flatMap(({ muscles }) => muscles),
      ...need.filter((muscle) => stateOf(muscle, { ...body, injuries: [] }, today) === "hurt"),
    ]),
    tired: isShortAndEasy(parts, pace) ? [] : tiredOf(need, body),
    canStart: isLeft && parts.length > 0 && waits.length === 0,
  };
}

const clashOf = (routine: Routine, swimmer: Swimmer, today: string): Clash =>
  isPool(routine) ? poolClash(routine, swimmer, today) : liftClash(routine.exercises, swimmer.body);

/** The muscles that speak against this routine today. */
export function clashes(r: Routine, swimmer: Swimmer, today: string): Muscle[] {
  const { bad, tired } = clashOf(r, swimmer, today);
  return unique([...bad, ...tired]);
}

/**
 * The routine to do instead of `next`, or `null`. No lift of it loads what is injured or hurts, and it
 * clashes with fewer muscles. `plan` holds the routines of the plan, from `next` on, without the pool
 * ones while swimming is off. `unreadable` is `BodyServices.unreadable`: with a mark or an injury
 * that can't be read, nothing is known to fit better.
 */
export function betterToday(
  next: Routine,
  plan: Routine[],
  swimmer: Swimmer,
  today: string,
  unreadable: number,
): Routine | null {
  const worst = clashes(next, swimmer, today).length;
  if (unreadable > 0 || worst === 0) return null;
  let best: { routine: Routine; count: number } | null = null;
  for (const routine of plan) {
    if (routine.id === next.id) continue;
    const { bad, tired, canStart } = clashOf(routine, swimmer, today);
    if (!canStart || bad.length > 0 || tired.length >= (best?.count ?? worst)) continue;
    best = { routine, count: tired.length };
  }
  return best?.routine ?? null;
}

/** The big parts of the body, as `partOf` calls them. Arms and abs can work two days in a row. */
const BIG = ["shoulders", "chest", "back", "legs"];
const DAYS_IN_WEEK = 7;

/** As written, without a body. `null` for a day that is easy enough, which is only a swim. */
function hardNeed(routine: Routine): Muscle[] | null {
  if (!isPool(routine)) return needed(setsPerMuscle(routine.exercises));
  if (isShortAndEasy(routine.parts, null)) return null;
  return needed(poolMinutes(routine.parts, steadyPace(null), { rest: true }));
}

/** Days are 0 for Sunday. `names` are those of the two routines, and `muscles` what both work. */
export type HardDays = {
  first: number;
  second: number;
  names: [string, string];
  muscles: Muscle[];
};

/**
 * Two days of a fixed plan in a row that work the shoulders, or two muscles of the chest, back or
 * legs, both times. The week is counted from Monday.
 */
export function hardDaysInARow(plan: Plan, routines: Routine[]): HardDays[] {
  if (plan.mode !== "fixed") return [];
  const days = [...new Set(plan.order)].flatMap((id) => {
    const routine = routines.find((each) => each.id === id);
    const day = plan.weekday[id];
    const need = routine && hardNeed(routine);
    return routine && day !== undefined && need ? [{ day, need, name: routine.name }] : [];
  });
  days.sort((a, b) => ((a.day + 6) % DAYS_IN_WEEK) - ((b.day + 6) % DAYS_IN_WEEK));
  return days.flatMap((first) =>
    days.flatMap((second) => {
      if ((first.day + 1) % DAYS_IN_WEEK !== second.day) return [];
      const muscles = first.need.filter(
        (muscle) => second.need.includes(muscle) && BIG.includes(partOf(muscle)),
      );
      const isMuch = muscles.length >= 2 || muscles.some((m) => partOf(m) === "shoulders");
      if (!isMuch) return [];
      const names: [string, string] = [first.name, second.name];
      return [{ first: first.day, second: second.day, names, muscles }];
    }),
  );
}
