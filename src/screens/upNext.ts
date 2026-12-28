/** The plan, and the routine of it that comes next. */
import { isPool, type Routine } from "../core/routineTypes";
import { nextRoutine, type Plan } from "../core/week";
import type { LiftingServices } from "../services/types";

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type UpNext = {
  plan: Plan;
  /** Those that count today. */
  saved: Routine[];
  /** `title` is such as "Gym B is next". `isToday` is false for a fixed day later in the week. */
  next: { routine: Routine; title: string; isToday: boolean } | null;
};

/** `null` without a plan. */
export async function upNext(
  { plan: plans, routines, swims }: LiftingServices,
  today: string,
): Promise<UpNext | null> {
  const [plan, all, choice, { on }] = await Promise.all([
    plans.read(),
    routines.list(),
    plans.choice(today),
    swims.settings(),
  ]);
  if (!plan) return null;
  // With swimming off, a pool routine is as if it weren't there
  const saved = on ? all : all.filter((routine) => !isPool(routine));
  // A fixed day that is done today counts even when the plan starts later
  const history = await plans.done(plan.start < today ? plan.start : today);
  const found = nextRoutine(plan, history, today, choice, saved);
  const routine = saved.find(({ id }) => id === found?.routineId);
  if (!found || !routine) return { plan, saved, next: null };
  const { weekday } = found;
  const isToday = weekday === new Date(`${today}T00:00:00Z`).getUTCDay();
  const when = weekday === null ? "next" : isToday ? "today" : `on ${DAYS[weekday]}`;
  return {
    plan,
    saved,
    next: { routine, title: `${routine.name} is ${when}`, isToday: weekday === null || isToday },
  };
}
