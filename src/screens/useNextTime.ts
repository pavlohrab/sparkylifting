import { useEffect, useState } from "react";
import { type Body, momentOf } from "../core/body";
import { badPlace, keyOf } from "../core/dayPlan";
import type { RoutineExercise } from "../core/routineTypes";
import type { DayItem, TargetView } from "../core/targetTypes";
import { addLog } from "../log";
import { recordNow } from "../services/finishRecord";
import { nextDay, nextTime } from "../services/nextTime";
import { useServices } from "../services/types";
import type { Running } from "../services/workoutTypes";

/** By key, the next target of each exercise that hurt or that the body makes lighter. */
export type Lighter = Record<string, TargetView>;

/**
 * Only those, because `prepare` knows a pain and a mark before the finish, and not yet what was
 * done today. The other targets come with `finish`.
 */
export function useNextTime(running: Running | null): Lighter {
  const { workout, body } = useServices();
  const [lighter, setLighter] = useState<Lighter>({});
  useEffect(() => {
    const lift = running?.day.routine;
    if (!running || lift?.sport !== "lift") return;
    let gone = false;
    const read = async () => {
      const day = nextDay(momentOf(new Date()).day);
      const [view, then] = await Promise.all([workout.prepare(lift, day, []), body.read(day)]);
      const targets = nextTime(view, [recordNow(running)], then, day);
      if (!gone) setLighter(lighterOnly(running, lift.exercises, view.items, targets, then));
    };
    read().catch((error: unknown) =>
      addLog(`[Lifting] Could not work out what comes next time: ${error}`, "ERROR"),
    );
    return () => {
      gone = true;
    };
  }, [running, workout, body]);
  return lighter;
}

function lighterOnly(
  running: Running,
  exercises: RoutineExercise[],
  items: DayItem[],
  targets: Record<string, TargetView>,
  body: Body,
): Lighter {
  const all = exercises.flatMap((e, index) => {
    const key = keyOf(e);
    const target = targets[key];
    const kind = items[index]?.kind;
    const isLighter =
      running.hurt.some((one) => one.key === key) ||
      kind === "out" ||
      (kind === "light" && badPlace(e, body) !== null);
    return target && isLighter ? [[key, target] as const] : [];
  });
  return Object.fromEntries(all);
}
