/**
 * The calories of a pool training, by the formulas of `cardio/core/calories.ts`. Net, so without the
 * energy at rest. The intensity counts once: in the speed of what is swum, or as the effort of what
 * is done in one place. The pace of a part is left out, because it says the effort again.
 */
import { NET, show, swim } from "../cardio/core/calories";
import { intensityOf, PARTS } from "./poolParts";
import type { Intensity, PoolPart, PoolPartId } from "./poolTypes";

/** The speed of the research for a swimmer with no known pace, in m/s. */
const USUAL_SPEED = 0.7;

/** Our estimate: the six steps over the five efforts of the table. */
const EFFORT: Record<Intensity, number> = { 50: 1, 60: 2, 70: 3, 80: 4, 90: 4.5, 100: 5 };

const STROKE: Partial<Record<PoolPartId, string>> = {
  back: "back",
  backpolo: "back",
  breast: "breast",
  fly: "fly",
  medley: "medley",
  medley2: "medley",
  strokes: "medley",
  mednofly: "medley",
  medfree: "medley",
  mednobr: "medley",
  mednoleg: "medley",
};

/** Swimming that is planned in time, not in meters. */
const SWUM_BY_TIME: PoolPartId[] = ["four", "counter"];

function ofPart(part: PoolPart & { done: number }, pace: number | null, kg: number): number {
  const { meters, seconds = 0, done } = part;
  const intensity = intensityOf(part);
  // The steady pace of the person is that of 70%. The step from there is our estimate.
  const speed = ((pace ? 100 / pace : USUAL_SPEED) * intensity) / 70;
  const stroke = STROKE[part.part] ?? "crawl";
  const distance = meters || (SWUM_BY_TIME.includes(part.part) ? seconds * speed : 0);
  if (distance) return swim({ meters: distance * done, secPer100: 100 / speed, stroke }, kg);
  const effort = EFFORT[intensity];
  const table = PARTS[part.part].loads.includes("eggbeater") ? NET.tread! : NET.polo!;
  const met = (table[Math.floor(effort)]! + table[Math.ceil(effort)]!) / 2;
  return (met * kg * seconds * done) / 3600;
}

/** `done` of each part was swum. Null without a weight, and under 10 kcal. */
export function poolKcal(
  parts: (PoolPart & { done: number })[],
  pace: number | null,
  kg: number | null,
): number | null {
  if (!kg) return null;
  const sum = parts.reduce((total, part) => total + ofPart(part, pace, kg), 0);
  return show(sum) > 0 ? sum : null;
}

export const kcalText = (kcal: number) => `About ${show(kcal)} kcal`;
