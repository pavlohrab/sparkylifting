/**
 * A phone that only has the workouts of others knows nothing of what held a weight back there. So an
 * exercise that was never done on it asks for no more weight than was last done.
 */
import { lightWhy } from "./dayPlan";
import { isWarmupOrDropSetType } from "./history";
import { easier, lighterKg } from "./loads";
import { daysUntil, isWeightMissing, wasLess } from "./painCap";
import type { Capped, LiftDay } from "./painCap";
import type { DayItem, LoggedSet, TargetSet, TargetView } from "./targetTypes";
import type { DoneSet } from "./workoutTypes";

const WHY = "Same weight as last time, until you have done it once on this phone.";

/**
 * A day of others, or one here that asked for the full weight with a body that could take it. Only
 * such a day says how heavy the exercise may be.
 */
const isProof = (day: LiftDay): boolean =>
  day.sets.length > 0 &&
  !wasLess(day) &&
  (day.asked === null || (day.pain === null && !["injury", "hurt", "back"].includes(day.state!)));

/** Without drop sets, which no target has. A day of the history has the sets as they were saved. */
const working = (sets: LoggedSet[]): LoggedSet[] =>
  sets.filter((set) => !isWarmupOrDropSetType((set as Partial<DoneSet>).setType));

/** No set gets heavier than the one that was last done in its place. Run it after `capped`. */
export function newHere(
  view: TargetView,
  item: DayItem | null,
  e: Capped,
  history: LiftDay[],
  today: string,
): TargetView {
  const proofs = daysUntil(history, today).filter(isProof);
  if (proofs.some(({ asked }) => asked !== null)) return view;
  const hasWeight = (set: LoggedSet) => !isWeightMissing(set, e);
  const done = proofs.map(({ sets }) => working(sets)).findLast((sets) => sets.some(hasWeight));
  if (!done) return view;

  let isLower = false;
  const cut = (set: TargetSet, index: number): TargetSet => {
    const at = done[index];
    const last = at && hasWeight(at) ? at : done.findLast(hasWeight)!;
    const kg = easier(e, set.kg, last.kg);
    isLower ||= kg !== set.kg;
    return kg === set.kg ? set : { ...set, kg };
  };
  // The full target too, or the day would count as a lighter one and the weight would wait for ever
  const full = view.full.map(cut);
  const sets = view.sets.map(cut).map((set, index) => {
    // A lighter day stays lighter, also when the full target came down to its weight
    const wasLighter = item?.kind === "light" && view.sets[index]!.kg !== view.full[index]?.kg;
    return wasLighter && set.kg === full[index]?.kg ? { ...set, kg: lighterKg(e, set.kg) } : set;
  });
  if (!isLower) return view;

  // A pain and a long break have a reason of their own. The one of a lighter day names a weight
  const isOwnWhy = view.from !== "pain" && view.from !== "light" && view.from !== "day";
  const because = item?.kind === "light" ? item.because : null;
  const why = because ? lightWhy(because, e, sets) : isOwnWhy ? WHY : view.why;
  return { ...view, sets, full, why };
}
