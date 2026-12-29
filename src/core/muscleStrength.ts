/**
 * How strong each muscle got. Each exercise is compared only with itself, so one that is swapped or
 * new says nothing by itself. All of it is read from the log.
 */
import { byId, type Muscle } from "../catalog/types";
import { isHelp } from "./assisted";
import { dayBefore } from "./body";
import { singleOf } from "./firstWeight";
import { oldestFirst } from "./pastWorkouts";
import type { DoneSet, WorkoutRecord } from "./workoutTypes";

export type Best = { kg: number; reps: number | null; seconds: number | null };

/** `first` is `null` with only one day. */
export type Lifted = {
  key: string;
  name: string;
  help: boolean;
  first: Best | null;
  now: Best;
  date: string;
};

/** `percent` is `null` when there is nothing to compare. */
export type MuscleRow = {
  muscle: string;
  percent: number | null;
  main: Lifted;
  exercises: Lifted[];
};

/** In the order of the rows. An exercise goes to the first one that has a main muscle of it. */
const ROWS: [string, Muscle[]][] = [
  ["Chest", ["chest"]],
  ["Shoulders", ["front-delts", "side-delts", "rear-delts", "rotator-cuff"]],
  ["Back", ["lats", "upper-back", "traps", "lower-back"]],
  ["Biceps", ["biceps"]],
  ["Triceps", ["triceps"]],
  ["Quads", ["quads"]],
  ["Hamstrings and glutes", ["hamstrings", "glutes"]],
  ["Calves", ["calves"]],
  ["Core", ["abs", "obliques"]],
];

/** Days of one step of the percent. The list shows the last `MONTHS` of them. */
const MONTH = 28;
const MONTHS = 3;
/** A new exercise gets better because it is learned, which isn't strength. */
const LEARNING = 6;
/** With help, what is lifted is this much less the help. Nobody needs to know the body weight. */
const HELP_FROM = 100;

type Day = { date: string; best: Best; single: number };
type Exercise = { key: string; name: string; help: boolean; days: Day[] };

const singleFor = (help: boolean, { kg, reps }: Best): number =>
  singleOf(help ? Math.max(0, HELP_FROM - kg) : kg, reps ?? 0);

/** Above 0 when `a` is the better set: by the single, without a weight by reps, then seconds. */
const better = (help: boolean, a: Best, b: Best): number =>
  singleFor(help, a) - singleFor(help, b) ||
  (a.reps ?? 0) - (b.reps ?? 0) ||
  (a.seconds ?? 0) - (b.seconds ?? 0);

const bestOf = (help: boolean, sets: Best[]): Best =>
  sets.reduce((best, set) => (better(help, set, best) > 0 ? set : best));

const counts = (s: DoneSet): boolean => !s.warmup && ((s.reps ?? 0) > 0 || (s.seconds ?? 0) > 0);

/** Every exercise with each workout that has a set of it, the oldest first. */
function exercisesOf(all: WorkoutRecord[], today: string): Exercise[] {
  const found = new Map<string, Exercise>();
  const lifts = all.filter((w) => w.sport === "lift" && w.date <= today).sort(oldestFirst);
  for (const { date, exercises } of lifts) {
    const ofDay = new Map<string, { name: string; sets: DoneSet[] }>();
    for (const { key, name, sets } of exercises) {
      const done = sets.filter(counts);
      if (!done.length) continue;
      const one = ofDay.get(key);
      ofDay.set(key, { name, sets: one ? [...one.sets, ...done] : done });
    }
    for (const [key, { name, sets }] of ofDay) {
      const one = found.get(key) ?? { key, name, help: isHelp(key), days: [] };
      const { kg, reps, seconds } = bestOf(one.help, sets);
      const best = { kg, reps, seconds };
      // Without a weight there is no single to compare
      const single = one.help || kg > 0 ? singleFor(one.help, best) : 0;
      one.name = name;
      one.days.push({ date, best, single });
      found.set(key, one);
    }
  }
  return [...found.values()];
}

/** The best single of each month with two workouts or more, this month first. */
function monthsOf({ days }: Exercise, starts: string[]): (number | null)[] {
  const counted = days.slice(LEARNING).filter(({ single }) => single > 0);
  return starts.map((start, i) => {
    const end = starts[i - 1];
    const month = counted.filter(({ date }) => date >= start && (!end || date < end));
    return month.length > 1 ? Math.max(...month.map(({ single }) => single)) : null;
  });
}

/** The mean change of each month, multiplied. One month alone says too little. */
function percentOf(exercises: (number | null)[][]): number | null {
  let total = 1;
  let known = 0;
  for (let month = 0; month < MONTHS; month++) {
    const changes = exercises.flatMap((months) => {
      const now = months[month];
      const before = months[month + 1];
      return now && before ? [now / before - 1] : [];
    });
    if (!changes.length) continue;
    total *= 1 + changes.reduce((sum, change) => sum + change, 0) / changes.length;
    known += 1;
  }
  return known > 1 ? Math.round((total - 1) * 100) : null;
}

function liftedOf({ key, name, help, days }: Exercise, from: string): Lifted {
  const shown = days.filter(({ date }) => date >= from);
  const [first, last] = [shown[0]!, shown.at(-1)!];
  // A lighter day doesn't take the place of the best one of the last weeks
  const near = dayBefore(last.date, MONTH - 1);
  const now = bestOf(
    help,
    shown.filter(({ date }) => date >= near).map(({ best }) => best),
  );
  return {
    ...{ key, name, help, now, date: last.date },
    first: shown.length > 1 ? first.best : null,
  };
}

/** `own` has the main muscles of the exercises that aren't in the catalog. */
export function muscleRows(
  all: WorkoutRecord[],
  today: string,
  own: Record<string, readonly Muscle[]> = {},
): { rows: MuscleRow[]; others: Lifted[] } {
  // The first day of this month and of each one before it
  const starts = Array.from({ length: MONTHS + 1 }, (_, i) =>
    dayBefore(today, MONTH * (i + 1) - 1),
  );
  const from = starts[MONTHS - 1]!;
  const often = (e: Exercise): number => e.days.filter(({ date }) => date >= from).length;
  const shown = exercisesOf(all, today)
    .map((e) => ({ e, count: often(e) }))
    .filter(({ count }) => count > 0)
    // The main exercise first: the most workouts, then the latest
    .sort((a, b) => b.count - a.count || b.e.days.at(-1)!.date.localeCompare(a.e.days.at(-1)!.date))
    .map(({ e }) => e);
  const rowOf = ({ key }: Exercise): string | undefined => {
    // Its main muscles start with the glutes, but it is the hamstrings that people train it for
    if (key.includes("deadlift")) return "Hamstrings and glutes";
    const main = byId(key)?.primary ?? own[key] ?? [];
    return ROWS.find(([, muscles]) => muscles.some((muscle) => main.includes(muscle)))?.[0];
  };
  const placed = shown.map((e) => ({ e, row: rowOf(e) }));
  const rows = ROWS.flatMap(([muscle]) => {
    const inRow = placed.filter(({ row }) => row === muscle).map(({ e }) => e);
    if (!inRow.length) return [];
    const exercises = inRow.map((e) => liftedOf(e, from));
    const percent = percentOf(inRow.map((e) => monthsOf(e, starts)));
    return [{ muscle, percent, main: exercises[0]!, exercises }];
  });
  const others = placed.filter(({ row }) => !row).map(({ e }) => liftedOf(e, from));
  return { rows, others };
}
