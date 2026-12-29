/**
 * The calories of a pool training, by the formulas of `cardio/core/calories.ts`. Net, so without the
 * energy at rest. What is swum costs per meter what it costs at the steady pace of the person, and
 * the intensity multiplies that: this step is our estimate, because the research has no intensity.
 * What is done in one place takes its effort from the intensity. The pace of a part is left out,
 * because it says the effort again.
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
  // Our estimate: the legs alone cost per meter what the stroke costs
  breastkick: "breast",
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
  const speed = pace ? 100 / pace : USUAL_SPEED;
  const stroke = STROKE[part.part] ?? "crawl";
  const distance = meters || (SWUM_BY_TIME.includes(part.part) ? seconds * speed : 0);
  if (distance) {
    const steady = swim({ meters: distance * done, secPer100: 100 / speed, stroke }, kg);
    // Our estimate: 1% more or less for each percent from 70%
    return steady * (1 + (intensity - 70) / 100);
  }
  const effort = EFFORT[intensity];
  const table = PARTS[part.part].loads.includes("eggbeater") ? NET.tread! : NET.polo!;
  const met = (table[Math.floor(effort)]! + table[Math.ceil(effort)]!) / 2;
  return (met * kg * seconds * done) / 3600;
}

/** As cardio sends without a known weight. */
const USUAL_KG = 70;

/**
 * `done` of each part was swum. Rounded down to 10, so what is shown is what is sent. Null under
 * 10 kcal.
 */
export function poolKcal(
  parts: (PoolPart & { done: number })[],
  pace: number | null,
  kg: number | null,
): number | null {
  const sum = parts.reduce((total, part) => total + ofPart(part, pace, kg || USUAL_KG), 0);
  return show(sum) || null;
}

export const kcalText = (kcal: number) => `About ${show(kcal)} kcal`;
