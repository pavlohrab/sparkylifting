/**
 * The targets as Finish shows them. They are those of `prepare`, and only the reason is said about
 * the next time instead of today.
 */
import { isHelp } from "../core/assisted";
import { dayBefore } from "../core/body";
import type { Body } from "../core/body";
import { lightAgain } from "../core/capped";
import { badPlace, keyOf } from "../core/dayPlan";
import { easier } from "../core/loads";
import { hardest, liftDays } from "../core/painCap";
import type { LiftDay } from "../core/painCap";
import type { RoutineExercise } from "../core/routineTypes";
import type { DayItem, TargetView } from "../core/targetTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { DayView } from "./workoutTypes";

/** After this many days no muscle is tired or sore from a workout. */
const REST_DAYS = 3;

/** The day for which `prepare` says what comes next time. */
export const nextDay = (today: string): string => dayBefore(today, -REST_DAYS);

/** `view` is what `prepare` says for `day`, and `body` is the one of that day. */
export function nextTime(
  view: DayView,
  all: WorkoutRecord[],
  body: Body,
  day: string,
): Record<string, TargetView> {
  if (view.routine.sport !== "lift") return view.targets;
  const targets = { ...view.targets };
  view.routine.exercises.forEach((e, index) => {
    const key = keyOf(e);
    const item = view.items[index];
    const target = targets[key];
    if (!item || !target) return;
    if (item.kind === "out") {
      targets[key] = {
        ...target,
        sets: [],
        why: `Not next time, because of ${badPlace(e, body)}.`,
      };
      return;
    }
    const why = whyNext(e, target, item, liftDays(all, key), body, day);
    if (why) targets[key] = { ...target, why };
  });
  return targets;
}

/** `null` when the reason of `prepare` holds for the next time too. */
function whyNext(
  e: RoutineExercise,
  target: TargetView,
  item: DayItem,
  history: LiftDay[],
  body: Body,
  day: string,
): string | null {
  const { pains, from } = target;
  // From the third pain in a row the reason of `prepare` is to see a physiotherapist
  if (pains >= 3) return null;
  if (pains > 0) return hurtWhy(e, target, history);
  const place = item.kind === "light" ? badPlace(e, body) : null;
  if (place) return becauseOf(e, target, place);
  const light = from === "light" ? lightAgain(history, day) : null;
  if (light?.kind === "again" && light.hard)
    return "Next time it is light again, because it felt too hard.";
  return null;
}

/** `null` when nothing is less than what hurt, as with an empty bar. */
function hurtWhy(e: RoutineExercise, { sets }: TargetView, history: LiftDay[]): string | null {
  const hurt = history.findLast(({ pain }) => pain !== null);
  if (!hurt) return null;
  const done = [...hurt.sets, ...(hurt.pain?.bar ?? [])];
  /** What was asked for then, or what was done when nothing was. */
  const was = (unit: "kg" | "reps" | "seconds") =>
    hardest(e, unit, hurt.full ?? []) ?? hardest(e, unit, done);
  const kg = hardest(e, "kg", sets);
  const wasKg = e.stepKg > 0 ? was("kg") : null;
  if (wasKg !== null && kg !== wasKg) {
    const swap = "If it hurts again, swap it.";
    if (kg === null) return `It hurt, so next time it is without extra weight. ${swap}`;
    if (easier(e, kg, wasKg) === kg) {
      return isHelp(e.catalogId)
        ? `It hurt, so next time you get more help: ${kg} kg.`
        : `It hurt, so next time it is lighter: ${kg} kg. ${swap}`;
    }
  }
  const unit = e.timed ? "seconds" : "reps";
  const amount = hardest(e, unit, sets);
  const wasAmount = was(unit);
  if (amount === null || wasAmount === null || amount >= wasAmount) return null;
  return e.timed
    ? "Hold it shorter next time, because it hurt."
    : "Do fewer reps next time, because it hurt.";
}

/** A pain or an injury makes the next one lighter. */
function becauseOf(e: RoutineExercise, { sets }: TargetView, place: string): string {
  const because = `because of ${place}.`;
  if (e.stepKg === 0)
    return `${e.timed ? "Hold it shorter" : "Do fewer reps"} next time, ${because}`;
  const weights = [...new Set(sets.map(({ kg }) => kg).filter((kg) => kg > 0))];
  if (weights.length === 0) return `Start light next time, ${because}`;
  const last = weights.pop();
  const listed = weights.length > 0 ? `${weights.join(", ")} and ${last}` : `${last}`;
  return `Next time ${listed} kg${isHelp(e.catalogId) ? " of help" : ""}, ${because}`;
}
