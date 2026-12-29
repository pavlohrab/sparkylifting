/** How past workouts are said. */
import { isHelp } from "../core/assisted";
import type { WorkoutEntry } from "../core/pastWorkouts";
import type { DoneSet } from "../core/workoutTypes";
import { counted } from "./words";

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** Such as "28 Dec". */
export function dayText(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]}`;
}

/** Empty when nothing of it is known, such as of an import without times and meters. */
export function factsOf({ minutes, kgLifted, meters, isAbout }: WorkoutEntry): string {
  return [
    minutes > 0 && `${minutes} min`,
    kgLifted > 0 && `${kgLifted} kg`,
    meters > 0 && `${isAbout ? "about " : ""}${meters} m`,
  ]
    .filter(Boolean)
    .join(", ");
}

const kgText = (key: string, kg: number) => `${kg} kg${isHelp(key) ? " help" : ""}`;

export function setText(key: string, { kg, reps, seconds, meters }: DoneSet): string {
  let amount = meters === null ? "" : `${meters} m`;
  if (seconds !== null) amount = `${seconds} s`;
  if (reps !== null) amount = kg > 0 ? `${reps}` : counted(reps, "rep");
  if (kg === 0) return amount;
  return amount ? `${kgText(key, kg)} × ${amount}` : kgText(key, kg);
}
