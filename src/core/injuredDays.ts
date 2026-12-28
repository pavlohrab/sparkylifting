/**
 * A lift from a file of Hevy that was done while an injury was open that loads it sets no target,
 * also after the injury has healed. It is worked out each time, and the workout stays as it is.
 */
import { byId } from "../catalog/types";
import { NO_BODY } from "./body";
import type { Injury } from "./body";
import { decide } from "./dayPlanRules";
import type { MusclesOf } from "./trained";
import type { WorkoutRecord } from "./workoutTypes";

const wasOpen = ({ from, to }: Injury, { startedAt, finishedAt }: WorkoutRecord): boolean =>
  Date.parse(finishedAt) >= Date.parse(from.at) &&
  (!to || Date.parse(startedAt) < Date.parse(to.at));

/** The workouts without those lifts. `injuries` has the healed ones too. */
export function withoutInjured(
  workouts: WorkoutRecord[],
  injuries: Injury[],
  muscles: MusclesOf,
): WorkoutRecord[] {
  return workouts.map((workout) => {
    if (workout.from !== "hevy") return workout;
    const open = injuries.filter((injury) => wasOpen(injury, workout));
    if (open.length === 0) return workout;
    const body = { ...NO_BODY, injuries: open };
    const exercises = workout.exercises.filter(({ key }) => {
      const lift = { catalogId: byId(key) ? key : null, muscles: muscles.get(key) ?? null };
      return decide(lift, body) === null;
    });
    return { ...workout, exercises };
  });
}
