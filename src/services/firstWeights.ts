/**
 * A first weight for a new exercise in a workout. It goes around `prepare`, so Train, the preview of
 * Finish and the review stay without it.
 */
import shares from "../catalog/firstWeight.json";
import { byId } from "../catalog/types";
import { keyOf, stateToday } from "../core/dayPlan";
import { firstWeight, lightestKg, type Guess } from "../core/firstWeight";
import { lighterKg } from "../core/loads";
import { rowOf } from "../core/muscleStrength";
import { liftDays } from "../core/painCap";
import { routineExercise, type RoutineExercise } from "../core/routineTypes";
import { addLog } from "../log";
import type { DayView, FirstFrom } from "./workoutTypes";

/** The sentence of `explain` for a first time, which the line of the guess takes the place of. */
const OWN_PICK = /\s*This is your first time, so [^.]*\./;

/** Whether an exercise gets a guess today, and which. */
export function guessFor(
  e: RoutineExercise,
  { workouts, body, today, suggest }: FirstFrom,
): Guess | null {
  const { catalogId, program, timed, repsMin, stepKg } = e;
  if (!suggest || !catalogId || program || timed) return null;
  if (liftDays(workouts, catalogId).length > 0) return null;
  const state = stateToday(e, body, today);
  if (state !== null && state !== "tired" && state !== "back") return null;
  const guess = firstWeight({ key: catalogId, repsMin, stepKg }, workouts, today);
  if (!guess || state === null) return guess;
  // One step lower, and none at all when that is lighter than a first weight may be
  const kg = lighterKg(e, guess.kg);
  return kg < lightestKg(byId(catalogId)!, stepKg) ? null : { ...guess, kg };
}

export type NewExercise = { key: string; name: string; kg: number };

const NEW_MOST = 3;
/** The reps that the weight of a new exercise is said for. */
export const NEW_REPS = 8;

/**
 * Common exercises of a muscle that weren't done yet, with the weight that a workout would start
 * them with. One from the same move comes first, then the more common one. `done` has the keys of
 * those that are listed as done.
 */
export function newExercises(muscle: string, from: FirstFrom, done: string[] = []): NewExercise[] {
  const found = Object.entries(shares).flatMap(([key, { move }]) => {
    const exercise = byId(key);
    if (!exercise || exercise.rank <= 0 || done.includes(key)) return [];
    if (rowOf(key, exercise.primary) !== muscle) return [];
    const guess = guessFor({ ...routineExercise(exercise), repsMin: NEW_REPS }, from);
    if (!guess) return [];
    const far = shares[guess.from as keyof typeof shares].move !== move;
    return [{ one: { key, name: exercise.name, kg: guess.kg }, far, rank: exercise.rank }];
  });
  found.sort((a, b) => Number(a.far) - Number(b.far) || b.rank - a.rank);
  return found.slice(0, NEW_MOST).map(({ one }) => one);
}

/** The workout has to start all the same, so a guess that fails is no guess. */
function triedGuess(e: RoutineExercise, from: FirstFrom): Guess | null {
  try {
    return guessFor(e, from);
  } catch (error) {
    addLog(`[Lifting] Could not guess a first weight: ${error}`, "ERROR");
    return null;
  }
}

export async function withFirstWeights(day: DayView, from: FirstFrom): Promise<DayView> {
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
    const guess = triedGuess(e, from);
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
