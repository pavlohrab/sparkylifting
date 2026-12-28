/**
 * What your body is like today. For each muscle, the strongest of what was marked, what has just
 * healed and what isn't rested. Everything that starts or suggests training asks here.
 */
import type { Muscle } from "../catalog/types";
import { daysBetween, musclesOf } from "./body";
import type { Body, Injury, InjuryArea, Mark, Side } from "./body";

/** The strongest first. `back` is the first time back after a pain or an injury. */
export type BodyState = "injury" | "hurt" | "back" | "sore" | "tired" | null;

/** Soreness counts on the day of the mark and on the day after. */
export const SORE_DAYS = 2;

/** The area that a hurting muscle belongs to. */
export const AREA_OF: Record<Muscle, InjuryArea> = {
  "front-delts": "shoulder",
  "side-delts": "shoulder",
  "rear-delts": "shoulder",
  "rotator-cuff": "shoulder",
  biceps: "arm",
  triceps: "arm",
  forearms: "arm",
  "upper-back": "back",
  traps: "back",
  "lower-back": "back",
  lats: "lats",
  chest: "chest",
  serratus: "chest",
  abs: "abs",
  obliques: "abs",
  glutes: "hip",
  adductors: "hip",
  abductors: "hip",
  "hip-flexors": "hip",
  quads: "knee",
  hamstrings: "knee",
  calves: "ankle",
  shins: "ankle",
  neck: "head",
};

export function stateOf(muscle: Muscle, body: Body, today: string): BodyState {
  const marks = body.marks.filter((mark) => mark.muscle === muscle);
  if (body.injuries.some(({ area }) => musclesOf(area).includes(muscle))) return "injury";
  if (marks.some(({ kind }) => kind === "hurt")) return "hurt";
  const sore = marks.filter(({ from }) => daysBetween(from.day, today) < SORE_DAYS);
  const healed = lastOver(body, body.trainedMuscles[muscle] ?? null, (entry) =>
    isMark(entry) ? entry.muscle === muscle : musclesOf(entry.area).includes(muscle),
  );
  // Only training ends `back`. A soreness that came later stands before it while it lasts. It has
  // the same moment when a pain was changed to a soreness.
  const end = healed?.to && timeOf(healed.to.at);
  if (end && !sore.some(({ from }) => timeOf(from.at) >= end)) return "back";
  if (sore.length > 0) return "sore";
  return body.tired[muscle] ? "tired" : null;
}

/**
 * The last pain or injury that is over and that nothing was trained after, of those that `hits`
 * picks. `trainedAt` is the start of a workout, so what healed during that workout still counts.
 */
export function lastOver(
  body: Body,
  trainedAt: string | null,
  hits: (entry: Mark | Injury) => boolean,
): Mark | Injury | null {
  // Never before its start, also when the clock of the phone went back in between
  const endOf = ({ from, to }: Mark | Injury) =>
    to ? Math.max(timeOf(from.at), timeOf(to.at)) : 0;
  const entries = body.over.filter(
    (entry) =>
      !(isMark(entry) && entry.kind === "sore") &&
      !(trainedAt && endOf(entry) < timeOf(trainedAt)) &&
      !wasMistake(entry, body) &&
      hits(entry),
  );
  // Several can end at once, such as the muscles of a shoulder. The id decides then.
  entries.sort((a, b) => endOf(b) - endOf(a) || (a.id < b.id ? -1 : 1));
  return entries[0] ?? null;
}

/** Opened and closed on the same day, and no workout was finished in between or as it was opened. */
function wasMistake({ from, to }: Mark | Injury, { workouts }: Body): boolean {
  if (from.day !== to?.day) return false;
  const [start, end] = [timeOf(from.at), timeOf(to.at)];
  // The clock went back, so nobody knows what was in between
  if (end < start) return false;
  return !workouts.some(({ finishedAt }) => {
    const finished = timeOf(finishedAt);
    return start <= finished && finished < end;
  });
}

/** Every injury and every hurting muscle, each area once. */
export function areasOf(body: Body): InjuryArea[] {
  const hurting = body.marks.filter(({ kind }) => kind === "hurt");
  return [
    ...new Set([
      ...body.injuries.map(({ area }) => area),
      ...hurting.map(({ muscle }) => AREA_OF[muscle]),
    ]),
  ];
}

/** The injured sides of an area, left first. */
export function sidesOf(body: Body, area: InjuryArea): Side[] {
  const sides: Side[] = ["left", "right"];
  return sides.filter((side) => body.injuries.some((i) => i.area === area && i.side === side));
}

const isMark = (entry: Mark | Injury): entry is Mark => "muscle" in entry;

/** As a number, because the same ISO time can be written in more than one way. */
const timeOf = (at: string): number => Date.parse(at);
