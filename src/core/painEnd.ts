/**
 * The mark of a pain ends by itself, and nobody is asked about it. It ends after two later days
 * with a workout that trained the muscle and had no pain, or three weeks after the pain was last
 * said. A workout from a file of Hevy or a watch doesn't say that nothing hurt, so it doesn't count.
 * It is worked out on each read and never stored, so a deleted or corrected workout needs no repair.
 * A soreness has its own end.
 */
import type { Muscle } from "../catalog/types";
import { dayBefore } from "./body";
import type { Mark, Moment } from "./body";
import type { MusclesOf, Training } from "./trained";

const GOOD_DAYS = 2;
const LONGEST_DAYS = 21;

/** The days on which "It hurts" was said again about a muscle that was marked already. */
export type SaidDays = Partial<Record<Muscle, string>>;

/** The open marks of pains that are over, each with its end. */
export function endedMarks(
  marks: Mark[],
  workouts: Training[],
  muscles: MusclesOf,
  said: SaidDays,
  today: string,
): Mark[] {
  const open = marks.filter(({ kind, to }) => kind === "hurt" && to === null);
  return open.flatMap((mark) => {
    const newer = open.find(
      (other) =>
        other.muscle === mark.muscle && Date.parse(other.from.at) > Date.parse(mark.from.at),
    );
    const own = endOf(mark, workouts, muscles, said[mark.muscle], today);
    const to = newer && (!own || own.day > newer.from.day) ? newer.from : own;
    return to ? [{ ...mark, to: { ...to } }] : [];
  });
}

function endOf(
  { muscle, from }: Mark,
  workouts: Training[],
  muscles: MusclesOf,
  said: string | undefined,
  today: string,
): Moment | null {
  const trains = ({ exercises }: Training) =>
    exercises.some(({ key, pain, sets }) => {
      const of = muscles.get(key);
      const has = !!of && [...of.main, ...of.helping].includes(muscle);
      return has && (pain !== null || sets.some(({ warmup }) => !warmup));
    });
  const isPain = ({ pain, exercises }: Training) =>
    pain || exercises.some((done) => done.pain !== null);
  const trained = workouts.filter(trains);
  const start = [from.day, said ?? "", ...trained.filter(isPain).map(({ date }) => date)]
    .sort()
    .at(-1)!;
  const good = new Map<string, string>();
  for (const workout of trained) {
    const { date, finishedAt } = workout;
    const isGood = !workout.unasked && !isPain(workout);
    if (date > start && date <= today && isGood && !good.has(date)) {
      good.set(date, finishedAt);
    }
  }
  const last = dayBefore(start, -LONGEST_DAYS);
  const day = [...good.keys()].sort()[GOOD_DAYS - 1];
  if (day !== undefined && day <= last) return { day, at: good.get(day)! };
  return last <= today ? { day: last, at: `${last}T00:00:00.000Z` } : null;
}
