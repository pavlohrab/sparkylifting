/**
 * A first weight for a new exercise in a workout. It goes around `prepare`, so Train, the preview of
 * Finish and the review stay without it.
 */
import type { Body } from "../core/body";
import { keyOf, stateToday } from "../core/dayPlan";
import { firstWeight, type Guess } from "../core/firstWeight";
import { lighterKg } from "../core/loads";
import { liftDays } from "../core/painCap";
import type { RoutineExercise } from "../core/routineTypes";
import type { WorkoutRecord } from "../core/workoutTypes";
import type { DayView } from "./workoutTypes";

/** `workouts` are those of `body.forTargets`, with what hurt in the ones that weren't finished. */
export type From = { workouts: WorkoutRecord[]; body: Body; today: string; suggest: boolean };

/** The sentence of `explain` for a first time, which the line of the guess takes the place of. */
const OWN_PICK = /\s*This is your first time, so [^.]*\./;

/** Whether an exercise gets a guess today, and which. */
export function guessFor(
  e: RoutineExercise,
  { workouts, body, today, suggest }: From,
): Guess | null {
  const { catalogId, program, timed, repsMin, stepKg } = e;
  if (!suggest || !catalogId || program || timed) return null;
  if (liftDays(workouts, catalogId).length > 0) return null;
  const state = stateToday(e, body, today);
  if (state !== null && state !== "tired" && state !== "back") return null;
  const guess = firstWeight({ key: catalogId, repsMin, stepKg }, workouts, today);
  if (!guess || state === null) return guess;
  return { ...guess, kg: lighterKg(e, guess.kg) };
}

export async function withFirstWeights(day: DayView, from: From): Promise<DayView> {
  const { routine } = day;
  if (routine.sport !== "lift") return day;
  let { items, changes } = day;
  const targets = { ...day.targets };
  for (const e of routine.exercises) {
    const key = keyOf(e);
    const target = targets[key];
    const item = items.find((one) => one.key === key);
    // A weight that is there already stays
    if (!target || item?.kind === "out" || target.sets.some(({ kg }) => kg > 0)) continue;
    const guess = guessFor(e, from);
    if (!guess) continue;
    // The first time back, the sentence about the pain stands alone
    const isBack = stateToday(e, from.body, from.today) === "back";
    const line = isBack ? "" : `First time. A light guess from your ${guess.name}.`;
    const why = [target.why.replace(OWN_PICK, "").trim(), line].filter(Boolean).join(" ");
    const sets = target.sets.map((set) => ({ ...set, kg: guess.kg }));
    targets[key] = { ...target, sets, why, first: guess.name };
    if (item && item.kind !== "planned") {
      const shown = { ...item, sets: item.sets && sets, why };
      items = items.map((one) => (one === item ? shown : one));
      changes = changes.map((one) => (one.key === key ? { ...one, why } : one));
    }
  }
  return { ...day, items, changes, targets };
}
