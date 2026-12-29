/**
 * The finished workouts as they are listed and corrected, and how strong a person got. All of it is
 * read from the log, so a corrected or deleted workout needs no repair.
 */
import { isHelp } from "./assisted";
import { dayBefore } from "./body";
import { byId } from "../catalog/types";
import { gearOf, type GearKind } from "./gear";
import { swimParts } from "./pastSwims";
import type { Sport } from "./poolTypes";
import { metersSwum } from "./swimNow";
import type { LoggedSet } from "./targetTypes";
import { workoutKg } from "./volume";
import type { DoneExercise, DoneSet, WorkoutRecord } from "./workoutTypes";

export type WorkoutEntry = {
  sessionId: string;
  date: string;
  name: string;
  sport: Sport | "cardio";
  minutes: number;
  kgLifted: number;
  meters: number;
  /** Some meters were swum by time and are an estimate. */
  isAbout?: true;
  /** The drawings of its first three exercises that have one. */
  gear: GearKind[];
};

/**
 * `sets` goes by place. `null` removes the set of that place, and those after the last old one are
 * new. So a set that stays keeps its own times and effort.
 */
export type SetsChange = { entryId: string; sets: (LoggedSet | null)[] };

/** The best weight of each week that has one, the oldest first. With `help` less is better. */
export type StrengthLine = { key: string; name: string; help: boolean; kgs: number[] };

/** This week and the seven before it. */
export const WEEKS = 8;

const gearFor = (key: string): GearKind[] => {
  const exercise = byId(key);
  const kind = exercise && gearOf(exercise);
  return kind ? [kind] : [];
};

/** A finished cardio workout, as far as the list and the numbers need it. */
export type CardioDone = {
  uid: string;
  date: string;
  name: string;
  finishedAt: string;
  minutes: number;
};

type Placed = Pick<WorkoutRecord, "id" | "date" | "finishedAt">;

const newestFirst = (a: Placed, b: Placed): number =>
  b.date.localeCompare(a.date) ||
  Date.parse(b.finishedAt) - Date.parse(a.finishedAt) ||
  b.id.localeCompare(a.id);

export const oldestFirst = (a: Placed, b: Placed): number => newestFirst(b, a);

/** As Finish and Saved have them. What a swim did by time is an estimate from the pace. */
export function metersOf(
  { sport, exercises }: WorkoutRecord,
  pace: number | null,
): { meters: number; isAbout: boolean } {
  const counted = exercises
    .flatMap(({ sets }) => sets)
    .reduce((sum, set) => sum + (set.meters ?? 0), 0);
  const estimate = sport === "lift" ? null : metersSwum(swimParts(exercises), pace);
  return estimate?.isAbout ? estimate : { meters: counted, isAbout: false };
}

function entryOf(w: WorkoutRecord, pace: number | null): WorkoutEntry {
  const { id, date, name, sport, startedAt, finishedAt, exercises } = w;
  const { meters, isAbout } = metersOf(w, pace);
  const time = Date.parse(finishedAt) - Date.parse(startedAt);
  return {
    ...{ sessionId: id, date, name, sport },
    minutes: Math.max(1, Math.round(time / 60_000)),
    kgLifted: workoutKg(exercises),
    meters,
    ...(isAbout && { isAbout }),
    gear: exercises.flatMap(({ key }) => gearFor(key)).slice(0, 3),
  };
}

/** Only those that are shown are worked out, because a long log has many. */
export const entriesOf = (
  all: WorkoutRecord[],
  from = 0,
  to = Infinity,
  cardio: CardioDone[] = [],
  pace: number | null = null,
): WorkoutEntry[] =>
  [
    ...all.map((w) => ({ ...w, entry: () => entryOf(w, pace) })),
    ...cardio.map(({ uid, date, name, finishedAt, minutes }) => {
      const same = { date, name, minutes, sport: "cardio" as const, kgLifted: 0, meters: 0 };
      return { id: uid, date, finishedAt, entry: () => ({ sessionId: uid, ...same, gear: [] }) };
    }),
  ]
    .sort(newestFirst)
    .slice(from, to)
    .map((one) => one.entry());

/** The Monday of the week of a day. */
export const mondayOf = (day: string): string =>
  dayBefore(day, (new Date(day).getUTCDay() + 6) % 7);

export const firstDayShown = (today: string): string => dayBefore(mondayOf(today), 7 * (WEEKS - 1));

/**
 * The best weight of the sets that count, and `null` when none does. With help less is better, and
 * 0 is no help at all.
 */
export function bestKgOf(key: string, sets: DoneSet[]): number | null {
  const kgs = sets
    .filter((s) => !s.warmup && ((s.reps ?? 0) > 0 || (s.seconds ?? 0) > 0))
    .map(({ kg }) => kg);
  if (!kgs.length) return null;
  return isHelp(key) ? Math.min(...kgs) : Math.max(...kgs);
}

export function strengthOf(all: WorkoutRecord[], today: string): StrengthLine[] {
  const from = firstDayShown(today);
  const lines = new Map<string, { name: string; weeks: Map<string, number> }>();
  const lifts = [...all]
    .filter((w) => w.sport === "lift" && w.date >= from && w.date <= today)
    .sort(newestFirst);
  for (const { date, exercises } of lifts) {
    for (const { key, name, sets } of exercises) {
      // A set without a weight is no point of a line
      const kg = bestKgOf(
        key,
        sets.filter((s) => s.kg > 0),
      );
      if (kg === null) continue;
      const line = lines.get(key) ?? { name, weeks: new Map<string, number>() };
      const best = isHelp(key) ? Math.min : Math.max;
      const week = mondayOf(date);
      line.weeks.set(week, best(kg, line.weeks.get(week) ?? kg));
      lines.set(key, line);
    }
  }
  return [...lines]
    .filter(([, { weeks }]) => weeks.size > 1)
    .map(([key, { name, weeks }]) => ({
      ...{ key, name, help: isHelp(key) },
      kgs: [...weeks].sort(([a], [b]) => a.localeCompare(b)).map(([, kg]) => kg),
    }));
}

/** A change that can't be made. The message is for the person. */
export class NothingLeft extends Error {
  constructor(message = "One set has to stay. To remove everything, delete the workout.") {
    super(message);
  }
}

/**
 * A set keeps what the change doesn't say. A new one was done with the set before it, and it is
 * checked off only where the others are, because SparkyFitness takes the unchecked for not done.
 */
function changedSets(
  old: DoneSet[],
  sets: SetsChange["sets"],
  checkedAt: string | null,
): DoneSet[] {
  const result: DoneSet[] = [];
  sets.forEach((set, index) => {
    if (!set) return;
    const { kg, reps, seconds, warmup } = set;
    const said = { kg, reps, seconds, warmup };
    const same = old[index];
    if (same) {
      result.push({ ...same, ...said, setType: same.warmup === warmup ? same.setType : null });
      return;
    }
    result.push({
      ...said,
      ...{ meters: null, setType: null, restSeconds: null, rir: null, rpe: null },
      startedAt: null,
      completedAt: checkedAt && (result.at(-1)?.completedAt ?? checkedAt),
    });
  });
  return result;
}

/** The pain stays. When no set before it is left, it has the sets that hurt. */
function changedExercise(
  e: DoneExercise,
  sets: SetsChange["sets"],
  checkedAt: string | null,
): DoneExercise {
  const next = { ...e, sets: changedSets(e.sets, sets, checkedAt) };
  if (!e.pain || e.pain.after === 0) return next;
  const hurt = e.sets
    .map((set, place) => ({ ...set, place }))
    .filter((s) => !s.warmup)
    .slice(0, e.pain.after);
  // Not a count of what is left, because a set from after the pain didn't hurt
  const after = hurt.filter(({ place }) => sets[place]).length;
  if (after > 0) return { ...next, pain: { ...e.pain, after } };
  const bar = hurt.map(({ kg, reps, seconds }) => ({ kg, reps, seconds }));
  return { ...next, pain: { after, bar } };
}

export function changedWorkout(w: WorkoutRecord, changes: SetsChange[]): WorkoutRecord {
  const isChecked = w.exercises.some(({ sets }) => sets.some((set) => set.completedAt));
  const checkedAt = isChecked ? w.finishedAt : null;
  const exercises = w.exercises
    .map((e) => {
      const change = changes.find(({ entryId }) => entryId === e.entryId);
      return change ? changedExercise(e, change.sets, checkedAt) : e;
    })
    .filter(({ sets, pain }) => sets.length > 0 || pain !== null);
  if (!exercises.some(({ sets }) => sets.length > 0)) throw new NothingLeft();
  return { ...w, exercises };
}
