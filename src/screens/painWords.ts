/** What a screen says about an exercise that a pain or an injury made lighter. */
import type { DayItem, TargetView } from "../core/targetTypes";

export const LIGHTER = "Lighter today";

/** No weight that could be lighter, and nothing fewer. */
const isAsPlanned = ({ sets, full }: TargetView): boolean =>
  !!sets?.every(
    ({ kg, reps, seconds }, i) =>
      kg === 0 && reps === full[i]?.reps && seconds === full[i]?.seconds,
  );

/** `null` when neither made it lighter. */
export function lighterToday(
  target: TargetView | undefined,
  item: DayItem | undefined,
): string | null {
  // At the empty bar nothing gets lighter, and its sentence says what to do
  const isPain = target?.from === "pain" && !target.stays;
  const isDay = item?.kind === "light" && !(target && isAsPlanned(target));
  return isPain || isDay ? LIGHTER : null;
}
