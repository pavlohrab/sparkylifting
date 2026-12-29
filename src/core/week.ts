/**
 * The training plan: how much it trains in a week, and which routine comes next.
 * What comes next is worked out from the finished workouts each time, so it is never stored.
 */
import type { Muscle } from "../catalog/types";
import type { Routine } from "./routineTypes";
import { setsPerMuscle } from "./volume";

/** A day is a local date such as `2026-12-27`, so two of them can be compared as text. */
export type Plan = {
  start: string;
  /** Routine ids. The first one follows the last one. */
  order: string[];
  /** From 1 to 7. It only counts for a plan in order. */
  daysPerWeek: number;
  /** `in-order` waits for a missed workout, and `fixed` skips it. */
  mode: "in-order" | "fixed";
  /** The day of each routine id for `fixed`, where 0 is Sunday. */
  weekday: Record<string, number>;
};

/** Another routine for one day. It doesn't change the plan. */
export type TodayChoice = { date: string; routineId: string };

type Workout = { routineId: string | null; date: string };

const DAYS_IN_WEEK = 7;

/** In UTC every day has 24 hours, so a clock change can't move the date. */
const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

/** The routines that have a fixed day. Without any, a `fixed` plan goes in order. */
const withFixedDay = ({ mode, weekday }: Plan, order: string[]): string[] =>
  mode === "fixed" ? [...new Set(order)].filter((id) => weekday[id] !== undefined) : [];

/** The sets for each muscle in an average week, rounded to half a set. */
export function plannedWeek(plan: Plan, routines: Routine[]): Partial<Record<Muscle, number>> {
  const byId = new Map(routines.map((routine) => [routine.id, routine]));
  const order = plan.order.filter((id) => byId.has(id));
  const fixed = withFixedDay(plan, order);
  const planned = fixed.length > 0 ? fixed : order;
  const timesPerWeek = fixed.length > 0 ? 1 : plan.daysPerWeek / order.length;

  const items = planned.flatMap((id) => {
    const routine = byId.get(id);
    return routine?.sport === "lift" ? routine.exercises : [];
  });
  const week = setsPerMuscle(
    items.map(({ muscles, sets }) => ({ muscles, sets: sets * timesPerWeek })),
  );
  for (const muscle of Object.keys(week) as Muscle[]) {
    week[muscle] = Math.round((week[muscle] ?? 0) * 2) / 2;
  }
  return week;
}

/** The `watched` muscles that get fewer than `minSets` in a week. */
export function missingMuscles(
  plan: Plan,
  routines: Routine[],
  watched: Muscle[],
  minSets: number,
): Muscle[] {
  const week = plannedWeek(plan, routines);
  return watched.filter((muscle) => (week[muscle] ?? 0) < minSets);
}

/**
 * Goes through the workouts day by day. Only the routine that is next moves the plan on.
 * We don't know which workout of a day was first, so we take them in the order of the plan.
 */
function nextInOrder(order: string[], workouts: Workout[]): string | undefined {
  const idsByDay = new Map<string, (string | null)[]>();
  for (const { date, routineId } of workouts) {
    idsByDay.set(date, [...(idsByDay.get(date) ?? []), routineId]);
  }
  let next = 0;
  for (const date of [...idsByDay.keys()].sort()) {
    const left = idsByDay.get(date) ?? [];
    const findNext = () => left.findIndex((id) => id === order[next]);
    for (let found = findNext(); found >= 0; found = findNext()) {
      left.splice(found, 1);
      next = (next + 1) % order.length;
    }
  }
  return order[next];
}

/**
 * The routine to train next, or `null` when the plan has none. A choice for today comes first,
 * until it is done. `weekday` is the day of the workout, and `null` when the plan goes in order.
 * The ones that are not in `routines` are left out of the plan.
 */
export function nextRoutine(
  plan: Plan,
  history: Workout[],
  today: string,
  choice: TodayChoice | null,
  routines: { id: string }[],
): { routineId: string; weekday: number | null } | null {
  const exists = (id: string) => routines.some((routine) => routine.id === id);
  const order = plan.order.filter(exists);
  if (order.length === 0) return null;

  const fixed = withFixedDay(plan, order);
  const isDoneToday = (id: string) =>
    history.some(({ routineId, date }) => routineId === id && date === today);

  if (choice?.date === today && exists(choice.routineId) && !isDoneToday(choice.routineId)) {
    return { routineId: choice.routineId, weekday: fixed.length > 0 ? weekdayOf(today) : null };
  }

  if (fixed.length === 0) {
    const routineId = nextInOrder(
      order,
      history.filter(({ date }) => date >= plan.start),
    );
    return routineId === undefined ? null : { routineId, weekday: null };
  }

  const from = plan.start > today ? plan.start : today;
  // One day more than a week, for a plan whose only day is today
  for (let days = 0; days <= DAYS_IN_WEEK; days++) {
    const weekday = (weekdayOf(from) + days) % DAYS_IN_WEEK;
    const isToday = days === 0 && from === today;
    const routineId = fixed.find(
      (id) => plan.weekday[id] === weekday && !(isToday && isDoneToday(id)),
    );
    if (routineId !== undefined) return { routineId, weekday };
  }
  return null;
}

/** The routines of the plan, each once, from `next` on. Fixed days go by day. */
export function fromNext(plan: Plan, next: string): string[] {
  const order = [...new Set(plan.order)];
  const fixed = withFixedDay(plan, order);
  const start = plan.weekday[next] ?? 0;
  const daysAfter = (id: string) => (plan.weekday[id]! - start + DAYS_IN_WEEK) % DAYS_IN_WEEK;
  const turns = fixed.length > 0 ? [...fixed].sort((a, b) => daysAfter(a) - daysAfter(b)) : order;
  const at = turns.indexOf(next);
  return at < 0 ? turns : [...turns.slice(at), ...turns.slice(0, at)];
}

/**
 * The routines in the order in which Train shows them: those of the plan from the next one on, and
 * the others by the one that was done the longest ago, or never.
 */
export function byTurn<R extends { id: string }>(
  routines: R[],
  plan: Plan | null,
  history: Workout[],
  today: string,
  choice: TodayChoice | null,
): R[] {
  const next = plan && nextRoutine(plan, history, today, choice, routines);
  const planned = (next ? [next.routineId, ...fromNext(plan, next.routineId)] : []).flatMap(
    (id) => routines.find((routine) => routine.id === id) ?? [],
  );
  const last = ({ id }: R) =>
    history.reduce((day, w) => (w.routineId === id && w.date > day ? w.date : day), "");
  const others = [...routines].sort((a, b) => last(a).localeCompare(last(b)));
  return [...new Set([...planned, ...others])];
}

/** The plan as it is after the routine is deleted. */
export function withoutRoutine(plan: Plan, routineId: string): Plan {
  return {
    ...plan,
    order: plan.order.filter((id) => id !== routineId),
    weekday: Object.fromEntries(Object.entries(plan.weekday).filter(([id]) => id !== routineId)),
  };
}
