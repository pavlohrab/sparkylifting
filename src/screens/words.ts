/** Numbers in words, for the builder. */
import type { InjuryArea, Side } from "../core/body";

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
/** "1 set", "2 sets" */
export const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** "1 minute 30 seconds" */
export function timeSaid(seconds: number): string {
  const [minutes, left] = [Math.floor(seconds / 60), Math.floor(seconds % 60)];
  const parts = [minutes && counted(minutes, "minute"), left && counted(left, "second")];
  return parts.filter(Boolean).join(" ") || "0 seconds";
}

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const AREA_NAME: Record<InjuryArea, string> = {
  shoulder: "shoulder",
  arm: "elbow or hand",
  back: "back",
  hip: "hip or groin",
  knee: "knee",
  ankle: "ankle or foot",
  head: "head",
  other: "something else",
  chest: "chest",
  abs: "abs",
  lats: "lats",
};

/** Such as "left shoulder". The side is the person's own. */
export const injuryName = ({ area, side }: { area: InjuryArea; side: Side | null }) =>
  side ? `${side} ${AREA_NAME[area]}` : AREA_NAME[area];

/** On Finish, of what has no tick. */
export const notTicked = (count: number, noun: string) =>
  `${counted(count, noun)} ${count === 1 ? "isn’t" : "aren’t"} ticked and won’t be saved.`;

/** From this text size on buttons go under a name, so that no word is cut in two. */
export const LARGE_TEXT = 1.3;
