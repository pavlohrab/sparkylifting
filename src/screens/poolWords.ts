/** What the builder and Train say about a pool routine, from the rows of `show`. */
import type { SwimLevel } from "../core/poolParts";
import { intensityOf, partText } from "../core/poolParts";
import { atWall, isHalfway, type Need, type Place, publicForm } from "../core/poolPlace";
import type { PoolPart, PoolPartId, Sport } from "../core/poolTypes";
import type { PoolRoutine } from "../core/routineTypes";
import { amountsText, doseText } from "../core/swim";
import { placesOf, swimSize, type Swimmer, type SwimRow, swum } from "../core/swimNow";
import { affected } from "../core/poolSubstitute";
import type { SwimServices } from "../services/swimsTypes";

export const SPORT_NAME = { swim: "Swimming", polo: "Water polo" } as const satisfies Record<
  Exclude<Sport, "lift">,
  string
>;

/** The most important one first, because a note names only one. */
const MISSING: [Need, string][] = [
  ["ball", "ball"],
  ["partner", "partner"],
  ["goal", "goal"],
  ["board", "board"],
  ["buoy", "pull buoy"],
  ["room", "room"],
  ["deep", "deep corner"],
];

/** A routine from before there was a place is for a team training. */
export const placeOf = ({ place }: PoolRoutine): Place => place ?? "team";

/** What `show` needs to know of a routine. A builder asks nothing, so nothing is accepted. */
export const planOf = (parts: PoolPart[], place: Place): Parameters<SwimServices["show"]>[0] => ({
  parts,
  place,
  noCornerFrom: null,
  asPlanned: [],
  accepted: {},
});

/** The part as it is written, in the form of the place. */
export function formOf(part: PoolPart, place: Place, poolMeters: number, level: SwimLevel) {
  return place === "alone"
    ? publicForm(part, poolMeters, level)
    : { part: atWall(part, poolMeters, level), ...partText(part) };
}

/** "1,200 m, about 35 min" */
export function sizeText(rows: SwimRow[], pace: number | null): string {
  if (!rows.some(({ now }) => now)) return "Nothing is left for today.";
  const { meters, isAbout, minutes } = swimSize(rows, pace);
  return `${meters ? `${isAbout ? "About " : ""}${meters.toLocaleString("en")} m, ` : ""}about ${minutes} min`;
}

/** Why the whole plan is different today, or an empty text. */
export function changeText(rows: SwimRow[]): string {
  const loads = rows.flatMap((row) => row.loads);
  if (loads.length) {
    const places = placesOf(loads);
    const many = /^both | and |s$/.test(places);
    const start = places.charAt(0).toUpperCase() + places.slice(1);
    return `${start} ${many ? "change" : "changes"} this plan today.`;
  }
  // Without a load or something missing, the stage is why
  return rows.find(({ why, lacks }) => why && !lacks.length)?.why ?? "";
}

/** What comes today for one part, or an empty text. `written` is its form in the routine. */
export function noteOf(rows: SwimRow[], index: number, written: PoolPart): string {
  const row = rows[index];
  // The rows are read a moment after a change
  if (!row || row.planned.part !== written.part) return "";
  const now = row.now ?? (row.joined === null ? null : (rows[row.joined]?.now ?? null));
  const what =
    now?.part === "lunge" ? "lunges" : now?.part === "jump" ? "jumps" : row.name.toLowerCase();
  const missing = MISSING.find(([need]) => row.lacks.includes(need))?.[1];
  if (missing) return `No ${missing} here. ${now ? `You do ${what}.` : "We leave it out."}`;
  if (!now) return "Not today.";
  // Freestyle in place of freestyle is only another dose
  const isSameName = partText(now).name === partText(written).name;
  if (now.part !== written.part && !isSameName) return `Today you do ${what}.`;
  if (row.joined !== null) return "Today you do it earlier.";
  return doseText(now) === doseText(written) ? "" : `Today ${doseText(now)}.`;
}

/** How to do the part today. As it is written when something else comes. */
export const howOf = (row: SwimRow | undefined, written: PoolPart, how: string): string =>
  row?.now?.part === written.part ? row.how : how;

/** An injured shoulder or arm keeps the hands in the drawings low. */
export const hasLowHands = ({ body, comeback }: Swimmer): boolean =>
  affected(body, comeback).some(({ area }) => area === "shoulder" || area === "arm");

export type Drawing = { part: PoolPartId; lowHands: boolean; alone: boolean };

/** The picture of a routine: a part that is swum today, or `null` when nothing is left. */
export function drawingOf(rows: SwimRow[], swimmer: Swimmer, place: Place): Drawing | null {
  const left = swum(rows);
  // Not the easy swim that most of them start with
  const main = left.find(({ part }) => part !== "easy") ?? left[0];
  if (!main) return null;
  return { part: main.part, lowHands: hasLowHands(swimmer), alone: place === "alone" };
}

/**
 * "2 × 4 lengths (100 m)", the same in a running training, in Add parts and in a finished one. In
 * meters for a part that doesn't end at a wall, and where nobody knows the pool.
 */
export function lengthsSaid(part: PoolPart, poolMeters: number | undefined): string {
  const { repeats, meters, seconds, reps } = part;
  if (!meters || seconds || reps || !poolMeters || meters % poolMeters) return amountsText(part);
  const count = meters / poolMeters;
  const each = `${count} ${count === 1 ? "length" : "lengths"} (${meters} m)`;
  return repeats > 1 ? `${repeats} × ${each}` : each;
}

/** With its intensity. */
export const partSaid = (part: PoolPart, poolMeters: number | undefined) =>
  `${lengthsSaid(part, poolMeters)}, ${intensityOf(part)}%`;

/** "1 length each". In a long pool it says when a repeat doesn't end at a wall. */
export function lengthsText(part: PoolPart, poolMeters: number): string {
  const { repeats, meters, seconds } = part;
  if (isHalfway(part, poolMeters)) return "This doesn’t end at a wall in your pool.";
  if (!meters || seconds || meters % poolMeters) return "";
  const count = meters / poolMeters;
  return `${count} ${count === 1 ? "length" : "lengths"}${repeats > 1 ? " each" : ""}`;
}
