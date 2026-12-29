/**
 * How strong each muscle got. Each exercise is compared only with itself, so one that is swapped or
 * new says nothing by itself. All of it is read from the log.
 */
import { byId, type Muscle } from "../catalog/types";
import { isHelp } from "./assisted";
import { dayBefore } from "./body";
import type { BodyState } from "./bodyState";
import { singleOf } from "./firstWeight";
import { isHungOn } from "./painCap";
import { oldestFirst } from "./pastWorkouts";
import type { DoneSet, WorkoutRecord } from "./workoutTypes";

/** `missing`: the exercise has help, and nobody filled in how much. */
export type Best = { kg: number; reps: number | null; seconds: number | null; missing?: true };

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
/**
 * The body in what is lifted: help is taken from it, and a weight hung on it is added. Nobody needs
 * to know the body weight.
 */
const BODY = 100;
/** Help down to none follows a small help. After a bigger one, 0 is a help that nobody filled in. */
const LITTLE_HELP_KG = 10;
/** The body says that these were lighter because of a pain. */
const HURT: BodyState[] = ["injury", "hurt", "back"];

type Kind = "weight" | "help" | "hung";
type Day = { date: string; best: Best; single: number };
/** `hurt` has the days it hurt, also without a set. `helped` is the last help that was noted. */
type Exercise = {
  key: string;
  name: string;
  kind: Kind;
  days: Day[];
  hurt: string[];
  helped: number | null;
};

function kindOf(key: string): Kind {
  // A band is help too, and it has no weight
  if (isHelp(key) && byId(key)?.metrics.includes("weight")) return "help";
  return isHungOn({ catalogId: key, stepKg: 0 }) ? "hung" : "weight";
}

/** 0 without a weight. */
function singleFor(kind: Kind, { kg, reps, missing }: Best): number {
  if (missing) return 0;
  const load = { weight: kg, help: Math.max(0, BODY - kg), hung: BODY + kg }[kind];
  return singleOf(load, reps ?? 0);
}

/** Above 0 when `a` is the better set: by the single, without a weight by reps, then seconds. */
const better = (kind: Kind, a: Best, b: Best): number =>
  singleFor(kind, a) - singleFor(kind, b) ||
  (a.reps ?? 0) - (b.reps ?? 0) ||
  (a.seconds ?? 0) - (b.seconds ?? 0);

const bestOf = (kind: Kind, sets: Best[]): Best =>
  sets.reduce((best, set) => (better(kind, set, best) > 0 ? set : best));

const counts = (s: DoneSet): boolean => !s.warmup && ((s.reps ?? 0) > 0 || (s.seconds ?? 0) > 0);

type OfDay = Map<string, { name: string; sets: DoneSet[]; hurt: boolean }>;

/** A day counts once, also when it was saved as two workouts. The oldest first. */
function daysOf(all: WorkoutRecord[], today: string): Map<string, OfDay> {
  const days = new Map<string, OfDay>();
  const lifts = all.filter((w) => w.sport === "lift" && w.date <= today).sort(oldestFirst);
  for (const { date, pain, exercises } of lifts) {
    const ofDay: OfDay = days.get(date) ?? new Map();
    for (const done of exercises) {
      const one = ofDay.get(done.key);
      ofDay.set(done.key, {
        name: done.name,
        sets: [...(one?.sets ?? []), ...done.sets.filter(counts)],
        // A pain that names no exercise can be about any of them
        hurt: !!one?.hurt || pain || done.pain !== null || HURT.includes(done.state),
      });
    }
    days.set(date, ofDay);
  }
  return days;
}

function bestSetOf(exercise: Exercise, set: DoneSet): Best {
  const { kg, reps, seconds } = set;
  if (exercise.kind !== "help") return { kg, reps, seconds };
  if (kg > 0) exercise.helped = kg;
  else if (exercise.helped === null || exercise.helped > LITTLE_HELP_KG) {
    return { kg, reps, seconds, missing: true };
  }
  return { kg, reps, seconds };
}

function exercisesOf(all: WorkoutRecord[], today: string): Exercise[] {
  const found = new Map<string, Exercise>();
  for (const [date, ofDay] of daysOf(all, today)) {
    for (const [key, { name, sets, hurt }] of ofDay) {
      const one = found.get(key) ?? {
        ...{ key, name, kind: kindOf(key), days: [], hurt: [], helped: null },
      };
      found.set(key, one);
      if (hurt) one.hurt.push(date);
      if (!sets.length) continue;
      const best = bestOf(
        one.kind,
        sets.map((set) => bestSetOf(one, set)),
      );
      one.name = name;
      one.days.push({ date, best, single: singleFor(one.kind, best) });
    }
  }
  return [...found.values()].filter(({ days }) => days.length > 0);
}

/**
 * The best single of each month with two workouts or more, this month first. A month with a pain
 * isn't compared, so that a pain never shows as a fall.
 */
function monthsOf({ days, hurt }: Exercise, starts: string[]): (number | null)[] {
  const counted = days.slice(LEARNING).filter(({ single }) => single > 0);
  return starts.map((start, i) => {
    const end = starts[i - 1];
    const isIn = (date: string) => date >= start && (!end || date < end);
    if (hurt.some(isIn)) return null;
    const month = counted.filter(({ date }) => isIn(date));
    return month.length > 1 ? Math.max(...month.map(({ single }) => single)) : null;
  });
}

/** The mean change of each month, multiplied, in percent. */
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
  // Not rounded, only without the dust of the division
  return known > 0 ? Math.round((total - 1) * 1e8) / 1e6 : null;
}

function liftedOf({ key, name, kind, days }: Exercise, from: string): Lifted {
  const shown = days.filter(({ date }) => date >= from);
  const [first, last] = [shown[0]!, shown.at(-1)!];
  // A lighter day doesn't take the place of the best one of the last weeks
  const near = dayBefore(last.date, MONTH - 1);
  const now = bestOf(
    kind,
    shown.filter(({ date }) => date >= near).map(({ best }) => best),
  );
  return {
    ...{ key, name, help: kind === "help", now, date: last.date },
    first: shown.length > 1 ? first.best : null,
  };
}

/** The row of an exercise with these main muscles. */
export function rowOf(key: string, main: readonly Muscle[]): string | undefined {
  // Its main muscles start with the glutes, but it is the hamstrings that people train it for
  if (key.includes("deadlift")) return "Hamstrings and glutes";
  return ROWS.find(([, muscles]) => muscles.some((muscle) => main.includes(muscle)))?.[0];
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
  const placed = shown.map((e) => ({
    e,
    row: rowOf(e.key, byId(e.key)?.primary ?? own[e.key] ?? []),
  }));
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
