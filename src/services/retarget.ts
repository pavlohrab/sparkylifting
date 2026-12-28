/** What the running workout becomes after a setting changed how a target is made. */
import { changeSet } from "../core/running";
import type { TargetSet } from "../core/targetTypes";
import { toTarget } from "./finishRecord";
import type { DayView, Running } from "./workoutTypes";

const isAs = (a: TargetSet, b: TargetSet | undefined) =>
  !!b && a.kg === b.kg && a.reps === b.reps && a.seconds === b.seconds;

/**
 * Only an exercise that isn't started: no set of it is done or typed, and it didn't hurt. The number
 * of sets stays.
 */
export function retarget(r: Running, day: DayView): Running {
  let { session } = r;
  const targets = { ...r.day.targets };
  for (const { key, sets } of r.session.exercises) {
    const [old, next] = [r.day.targets[key], day.targets[key]];
    const working = sets.filter(({ warmup }) => !warmup);
    const isStarted =
      sets.some(({ completedAt }) => completedAt !== null) ||
      working.some((set, i) => !isAs(toTarget(set), old?.sets[i] ?? old?.sets.at(-1))) ||
      r.hurt.some((hurt) => hurt.key === key);
    if (!old || !next || isStarted) continue;
    working.forEach((set, i) => {
      const to = next.sets[i] ?? next.sets.at(-1);
      if (to)
        session = changeSet(session, set.id, { kg: to.kg, reps: to.reps, seconds: to.seconds });
    });
    targets[key] = next;
  }
  return { ...r, session, day: { ...r.day, targets } };
}
