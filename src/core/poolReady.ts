/**
 * The ready-made pool routines, ported from our prototype. In the form that a public pool gives its
 * parts, one for a public pool needs no ball, partner or goal. It can use the deep corner.
 */
import plans from "../catalog/poolRoutines.json";
import { isArm } from "./allowed";
import type { Body } from "./body";
import { fitToLevel, PARTS, type SwimLevel } from "./poolParts";
import type { Place } from "./poolPlace";
import { affected, loadedBy } from "./poolSubstitute";
import type { PoolPartId } from "./poolTypes";
import type { PoolRoutine } from "./routineTypes";
import { withSpeedRest } from "./swimSpeed";
import { placesOf, type Swimmer } from "./swimNow";

export type PoolPlan = {
  id: string;
  sport: PoolRoutine["sport"];
  place: Place;
  name: string;
  text: string;
  /** What has to be there, or an empty text. */
  needs: string;
  /** A part that has to be free of an injury before the plan opens. */
  waits: PoolPartId | null;
  parts: PoolPartId[];
  /** The study behind it. */
  source: string | null;
  /** Without one it is endurance. */
  goal?: string;
};

export const READY = plans as PoolPlan[];

/** As a routine that isn't saved yet, with every part as long as the level allows. */
export const readyRoutine = (
  { name, sport, place, parts, waits, source, goal }: PoolPlan,
  level: SwimLevel,
  id: string,
  folder: string,
): PoolRoutine => ({
  id,
  name,
  folder,
  sport,
  place,
  ...(waits && { waits }),
  ...(source && { source }),
  ...(goal === "speed" && { goal }),
  parts: parts.map((part) => {
    const fitted = fitToLevel(PARTS[part].usual, level);
    return goal === "speed" ? withSpeedRest(fitted, level) : fitted;
  }),
});

/**
 * Why the routine can't be started yet, or an empty text. It waits while the part that it names is
 * in it and loads a shoulder or an arm that is injured or hurts.
 */
export function waitText(
  { waits, parts }: PoolRoutine,
  body: Body,
  comeback: Swimmer["comeback"],
): string {
  if (!waits || !parts.some(({ part }) => part === waits)) return "";
  const loads = loadedBy(waits, affected(body, comeback)).filter(({ area }) => isArm(area));
  return loads.length ? `Not yet. It loads ${placesOf(loads)}.` : "";
}
