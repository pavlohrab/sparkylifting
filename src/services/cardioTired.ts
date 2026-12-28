/** Hard cardio leaves the legs not rested. It only holds a weight, and lowers none. */
import { byId, type Muscle } from "../catalog/types";
// Each file by its name, because a test copies these files one by one and finds no folder
import { isHard } from "../cardio/core/rules/effort";
import { mainMuscles, muscles, notRested } from "../cardio/core/rules/muscles";
import type { ExerciseLookup } from "../cardio/core/types";
import type { Record_ } from "../cardio/services/types";
import type { Body } from "../core/body";
import type { MusclesOf, Training } from "../core/trained";

const LEGS: Muscle[] = ["quads", "hamstrings", "glutes", "calves", "adductors"];

export const cardioMuscles: ExerciseLookup = (id) => byId(id);

const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

export function withCardio(tired: Body["tired"], stored: unknown[], today: string): Body["tired"] {
  const all = { ...tired };
  // A record of another version may lack the steps
  const log = (stored as Record_[]).map((one) => ({ ...{ steps: [] }, ...one }));
  for (const entry of log) {
    const ago = Math.max(0, dayNumber(today) - entry.day);
    // No workout needs more than 3 days, and the body is read too often to work out every one
    if (!(ago < 3) || !isHard(entry)) continue;
    const need = notRested(entry, log, cardioMuscles);
    for (const muscle of LEGS) {
      const left = Math.min(3, (need[muscle as keyof typeof need] ?? 0) - ago);
      if (left > (all[muscle]?.daysLeft ?? 0)) {
        all[muscle] = { daysLeft: left as 1 | 2 | 3, from: entry.name };
      }
    }
  }
  return all;
}

/**
 * The cardio workouts as the end of a pain reads them: a good one is a day without pain for the
 * muscles that it trains, as a lift is.
 */
export function cardioTraining(stored: unknown[]) {
  const workouts: Training[] = [];
  const of: [string, NonNullable<ReturnType<MusclesOf["get"]>>][] = [];
  for (const one of stored as Record_[]) {
    const { uid, date, startedAt, finishedAt, name, feel, hurt } = one;
    if (!date || !finishedAt) continue;
    const read = { ...{ steps: [] }, ...one };
    // A pain counts for every muscle that worked, a good day only for the main ones
    const main = (
      hurt ? Object.keys(muscles(read, cardioMuscles)) : mainMuscles(read, cardioMuscles)
    ) as Muscle[];
    const key = `cardio:${uid}`;
    const done = {
      ...{ key, planned: 1, left: 0, pain: null, step: null },
      sets: [{ warmup: false }],
    };
    of.push([key, { main, helping: [] }]);
    workouts.push({
      ...{ date, startedAt, finishedAt, name, sport: "lift", feel: feel ?? null },
      ...{ pain: !!hurt, exercises: [done], ...(one.watch && { unasked: true as const }) },
    });
  }
  return { workouts, muscles: of };
}
