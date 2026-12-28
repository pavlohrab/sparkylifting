/** What a screen says about an exercise that a pain or an injury made lighter. */
import type { DayItem, TargetView } from "../core/targetTypes";

export const LIGHTER = "Lighter today";

/** `null` when neither made it lighter. */
export function lighterToday(
  target: TargetView | undefined,
  item: DayItem | undefined,
): string | null {
  // At the empty bar nothing gets lighter, and its sentence says what to do
  const isPain = target?.from === "pain" && !/swap|empty bar/i.test(target.why);
  return isPain || item?.kind === "light" ? LIGHTER : null;
}
