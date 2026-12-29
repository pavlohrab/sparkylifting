/** What the running workout becomes after a setting changed how a target is made. */
import { changeSet } from "../core/running";
import type { LiveExercise } from "../core/running";
import { asLastTime } from "../core/targets";
import type { TargetSet } from "../core/targetTypes";
import { toTarget } from "./finishRecord";
import { asFew } from "./lighterStart";
import type { DayView, Running } from "./workoutTypes";

const isAs = (a: TargetSet, b: TargetSet | undefined) =>
  !!b && a.kg === b.kg && a.reps === b.reps && a.seconds === b.seconds;

/**
 * Only an exercise that isn't started: no set of it is done or typed, and it didn't hurt. The number
 * of sets stays. When the body changed since the start, no set gets harder.
 */
export function retarget(r: Running, day: DayView): Running {
  let { session } = r;
  const targets = { ...r.day.targets };
  const kindIn = (view: DayView, key: string) => view.items.find((item) => item.key === key)?.kind;
  for (const { key, sets } of r.session.exercises) {
    const [old, next] = [r.day.targets[key], day.targets[key]];
    const isTouched = (live: LiveExercise) =>
      live.sets.some((set) => set.completedAt !== null || set.typed) ||
      live.sets
        .filter(({ warmup }) => !warmup)
        .some((set, i) => !isAs(toTarget(set), old?.sets[i] ?? old?.sets.at(-1)));
    // A routine can have an exercise twice, and both have one target
    const isStarted =
      r.hurt.some((hurt) => hurt.key === key) ||
      r.session.exercises.some((live) => live.key === key && isTouched(live));
    if (!old || !next || isStarted) continue;
    const working = sets.filter(({ warmup }) => !warmup);
    const isSameBody = kindIn(r.day, key) === kindIn(day, key);
    const given = asFew(
      isSameBody ? next : asLastTime(key, next, working.map(toTarget)),
      // A lighter workout keeps its fewer sets
      old,
    );
    working.forEach((set, i) => {
      const to = given.sets[i] ?? given.sets.at(-1);
      if (to)
        session = changeSet(session, set.id, { kg: to.kg, reps: to.reps, seconds: to.seconds });
    });
    const { first: _, ...had } = old;
    const guess = given.first && { first: given.first };
    targets[key] = isSameBody ? given : { ...had, sets: given.sets, why: given.why, ...guess };
  }
  return { ...r, session, day: { ...r.day, targets } };
}
