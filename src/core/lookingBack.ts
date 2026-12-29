/**
 * New bests and the numbers of the last weeks. All of it is read from the finished workouts, so a
 * corrected or deleted workout needs no repair.
 */
import { isHelp } from "./assisted";
import { dayBefore } from "./body";
import {
  bestKgOf,
  entriesOf,
  firstDayShown,
  metersOf,
  mondayOf,
  oldestFirst,
  WEEKS,
  type CardioDone,
} from "./pastWorkouts";
import { isWeightMissing } from "./painCap";
import { workoutKg } from "./volume";
import type { DoneExercise, WorkoutRecord } from "./workoutTypes";

const PAGE = 20;

/** `reps` or else `seconds` of the set with the most of them at that weight. */
export type Best = {
  key: string;
  name: string;
  help: boolean;
  kg: number;
  reps: number | null;
  seconds: number | null;
};

export type Numbers = {
  weeksInRow: number;
  workouts: number;
  /** `null` when nothing was ever lifted. */
  sets: number | null;
  /**
   * This week and the seven before it, the oldest first. `meters`: swimming and water polo.
   * `minutes`: cardio, and only there with cardio.
   */
  weeks: { monday: string; kg: number; meters: number; minutes?: number }[];
};

/** Of the sets that have this weight. */
function bestOf(key: string, e: DoneExercise, kg: number): Best {
  const same = e.sets.filter((s) => !s.warmup && s.kg === kg);
  const most = (values: (number | null)[]) => Math.max(0, ...values.map((v) => v ?? 0)) || null;
  const reps = most(same.map((s) => s.reps));
  const seconds = reps === null ? most(same.map((s) => s.seconds)) : null;
  return { key, name: e.name, help: isHelp(key), kg, reps, seconds };
}

/** An exercise can come twice in one workout, and that is one time. */
function onceEach(exercises: DoneExercise[]): DoneExercise[] {
  const all = new Map<string, DoneExercise>();
  for (const e of exercises) {
    const one = all.get(e.key);
    const both = one && { ...one, pain: one.pain ?? e.pain, sets: [...one.sets, ...e.sets] };
    all.set(e.key, both ?? e);
  }
  return [...all.values()];
}

/** The reps of a best, or else its seconds. */
const amountOf = ({ reps, seconds }: Best): number => reps ?? seconds ?? 0;

/**
 * A best of this month beat every workout before it, and nothing since has beaten it. A set done in
 * pain is never one, but it has to be beaten all the same. A pain that names no exercise can be about
 * any of them.
 */
export function newBests(all: WorkoutRecord[], today: string): Best[] {
  const month = today.slice(0, 7);
  const record = new Map<string, number>();
  const found = new Map<string, Best>();
  for (const w of [...all].sort(oldestFirst)) {
    if (w.sport !== "lift" || w.date > today) continue;
    for (const e of onceEach(w.exercises)) {
      const { key } = e;
      // A weight that nobody put in is none to beat. With help, 0 is no help
      const sets = isHelp(key)
        ? e.sets
        : e.sets.filter((s) => !isWeightMissing(s, { catalogId: key, stepKg: 1 }));
      const kg = bestKgOf(key, sets);
      if (kg === null) continue;
      const before = record.get(key);
      const beats = before !== undefined && (isHelp(key) ? kg < before : kg > before);
      const counts = w.date.startsWith(month) && !e.pain && !w.pain && kg > 0;
      if (before === undefined) record.set(key, kg);
      else if (beats) {
        record.set(key, kg);
        found.delete(key);
        if (counts) found.set(key, bestOf(key, e, kg));
      } else if (kg === before && counts) {
        const old = found.get(key);
        const next = bestOf(key, e, kg);
        if (old && amountOf(next) > amountOf(old)) found.set(key, next);
      }
    }
  }
  // The newest first
  return [...found.values()].reverse();
}

/** `pages` pages of the list, with what stands above it. */
export function pastOf(
  all: WorkoutRecord[],
  pages: number,
  today: string,
  cardio: CardioDone[] = [],
  pace: number | null = null,
) {
  const from = firstDayShown(today);
  const dates = [...all, ...cardio].map((w) => w.date);
  const days = new Set(dates.filter((date) => date >= from && date <= today));
  return {
    entries: entriesOf(all, 0, pages * PAGE, cardio, pace),
    more: dates.length > pages * PAGE,
    days: [...days].sort(),
    numbers: numbersOf(all, today, cardio, pace),
  };
}

export function numbersOf(
  all: WorkoutRecord[],
  today: string,
  cardio: CardioDone[] = [],
  pace: number | null = null,
): Numbers {
  const past = all.filter((w) => w.date <= today);
  const thisWeek = mondayOf(today);
  const walked = cardio.filter((c) => c.date <= today);
  const trained = new Set([...past, ...walked].map((w) => mondayOf(w.date)));
  // This week can still be trained, so without a workout in it the row goes on
  let monday = trained.has(thisWeek) ? thisWeek : dayBefore(thisWeek, 7);
  let weeksInRow = 0;
  for (; trained.has(monday); monday = dayBefore(monday, 7)) weeksInRow += 1;

  const ofWeek = past.filter((w) => w.date >= thisWeek);
  const lifted = past.some((w) => w.sport === "lift" && w.exercises.length > 0);
  const sets = lifted
    ? ofWeek
        .filter((w) => w.sport === "lift")
        .flatMap((w) => w.exercises.flatMap((e) => e.sets))
        .filter((s) => !s.warmup).length
    : null;

  const first = firstDayShown(today);
  // In hundredths of a kg, as `workoutKg`
  const kg = new Map<string, number>();
  const meters = new Map<string, number>();
  for (const w of past) {
    if (w.date < first) continue;
    const week = mondayOf(w.date);
    kg.set(week, (kg.get(week) ?? 0) + Math.round(workoutKg(w.exercises) * 100));
    if (w.sport !== "lift") meters.set(week, (meters.get(week) ?? 0) + metersOf(w, pace).meters);
  }
  const minutes = new Map<string, number>();
  for (const c of walked) {
    const week = mondayOf(c.date);
    minutes.set(week, (minutes.get(week) ?? 0) + c.minutes);
  }
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    const day = dayBefore(first, -7 * i);
    return {
      ...{ monday: day, kg: (kg.get(day) ?? 0) / 100, meters: meters.get(day) ?? 0 },
      ...(cardio.length > 0 && { minutes: minutes.get(day) ?? 0 }),
    };
  });
  const workouts = ofWeek.length + walked.filter((c) => c.date >= thisWeek).length;
  return { weeksInRow, workouts, sets, weeks };
}
