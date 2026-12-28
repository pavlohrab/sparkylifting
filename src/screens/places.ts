import type { InjuryArea } from "../core/body";

/** The places that can hurt, as the person says them. */
export const PLACES: [string, InjuryArea][] = [
  ["Shoulder", "shoulder"],
  ["Elbow or hand", "arm"],
  ["Back", "back"],
  ["Hip or groin", "hip"],
  ["Knee", "knee"],
  ["Ankle or foot", "ankle"],
];
