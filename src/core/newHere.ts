/**
 * A phone that only has the workouts of others knows nothing of what held a weight back there. So an
 * exercise that was never done on it asks for no more weight than was last done.
 */
import { lightWhy } from "./dayPlan";
import { easier } from "./loads";
import { daysUntil, isWeightMissing, wasLess } from "./painCap";
import type { Capped, LiftDay } from "./painCap";
import type { DayItem, TargetSet, TargetView } from "./targetTypes";

const WHY = "Same weight as last time, until you have done it once on this phone.";

/**
 * A day of others, or one here that asked for the full weight with a body that could take it. Only
 * such a day says how heavy the exercise may be.
 */
const isProof = (day: LiftDay): boolean =>
  day.sets.length > 0 &&
  !wasLess(day) &&
  (day.asked === null || (day.pain === null && !["injury", "hurt", "back"].includes(day.state!)));

/** No set gets heavier than the one that was last done in its place. Run it after `capped`. */
export function newHere(
  view: TargetView,
  item: DayItem | null,
  e: Capped,
  history: LiftDay[],
  today: string,
): TargetView {
  const proofs = daysUntil(history, today).filter(isProof);
  const done = proofs.at(-1)?.sets;
  if (!done || proofs.some(({ asked }) => asked !== null)) return view;

  let isLower = false;
  const cut = (set: TargetSet, index: number): TargetSet => {
    const last = done[index] ?? done.at(-1)!;
    const kg = isWeightMissing(last, e) ? set.kg : easier(e, set.kg, last.kg);
    isLower ||= kg !== set.kg;
    return kg === set.kg ? set : { ...set, kg };
  };
  // The full target too, or the day would count as a lighter one and the weight would wait for ever
  const [sets, full] = [view.sets.map(cut), view.full.map(cut)];
  if (!isLower) return view;

  // A pain and a long break have a reason of their own. The one of a lighter day names a weight
  const isOwnWhy = view.from !== "pain" && view.from !== "light" && view.from !== "day";
  const because = item?.kind === "light" ? item.because : null;
  const why = because ? lightWhy(because, e, sets) : isOwnWhy ? WHY : view.why;
  return { ...view, sets, full, why };
}
