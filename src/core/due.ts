/**
 * Which muscles got too few sets lately, to remind you of them. A helping muscle counts half a
 * set, which `setsPerMuscle` has done already.
 */
import type { Muscle } from "../catalog/types";
import { daysBetween } from "./body";
import type { Body } from "./body";
import { stateOf } from "./bodyState";
import type { BodyState } from "./bodyState";

/** The sets of one muscle in one workout. */
export type MuscleSets = { muscle: Muscle; date: string; sets: number };

/** Today and the seven days before. */
const COUNTED_DAYS = 8;
/** After this long without a workout we don't remind. */
const PAUSED_DAYS = 28;

/** Whether a muscle in this state may be asked to train. */
function canTrain(state: BodyState): boolean {
  switch (state) {
    case "injury":
    case "hurt":
    case "back":
    case "sore":
      return false;
    case "tired":
    case null:
      return true;
  }
}

/** The `watched` muscles with fewer than `minSets` in the last days, the fewest first. */
export function dueMuscles(
  sets: MuscleSets[],
  today: string,
  opts: {
    minSets: number;
    watched: Muscle[];
    planned: Muscle[];
    snoozedUntil: string | null;
    body: Body;
  },
): { muscle: Muscle; sets: number }[] {
  const { minSets, watched, planned, snoozedUntil, body } = opts;
  if (snoozedUntil !== null && today < snoozedUntil) return [];
  if (!sets.some(({ date }) => daysBetween(date, today) < PAUSED_DAYS)) return [];

  const trainedToday = new Set(
    sets.filter(({ date }) => date === today).map((each) => each.muscle),
  );
  const recent = sets.filter(({ date }) => daysBetween(date, today) < COUNTED_DAYS);
  return watched
    .filter((muscle) => !planned.includes(muscle) && !trainedToday.has(muscle))
    .filter((muscle) => canTrain(stateOf(muscle, body, today)))
    .map((muscle) => ({
      muscle,
      sets: recent
        .filter((each) => each.muscle === muscle)
        .reduce((sum, each) => sum + each.sets, 0),
    }))
    .filter((each) => each.sets < minSets)
    .sort((a, b) => a.sets - b.sets);
}
