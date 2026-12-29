/**
 * Where to start with a new exercise: a careful weight from the closest exercise done. The shares of
 * our list say how heavy one exercise is next to another. A guess is worked out each time and never
 * saved.
 */
import shares from "../catalog/firstWeight.json";
import { byId, type CatalogExercise } from "../catalog/types";
import { daysBetween } from "./body";
import { bestSingleKg, EMPTY_BAR_KG } from "./loads";
import type { DoneSet, WorkoutRecord } from "./workoutTypes";

/**
 * `share` is the best single as part of the barbell bench press (100). `two`: the person holds two
 * dumbbells, and the share is for one of them.
 */
export type Share = { move: string; tool: "free" | "machine"; share: number; two?: boolean };
export type Shares = Readonly<Record<string, Share>>;
/** `from` is the key of the exercise that the guess comes from. */
export type Guess = { kg: number; from: string; name: string };

type To = { key: string; repsMin: number; stepKg: number };

const SHARES = shares as Shares;

const MOST_REPS = 12;
const LIGHTEST_DUMBBELL_KG = 4;
/** The same move with free weights counts for this long, everything else for less. */
const CLOSE_DAYS = 60;
const FAR_DAYS = 28;
/** Moves that vary more from one exercise to the next, so they start lower. */
const WIDE_MOVES = ["triceps", "shrug", "lunge"];
/** Only the same move says something about these. */
const OWN_ONLY = [
  "fly",
  "lateral-raise",
  "reverse-fly",
  "pushdown",
  "lunge",
  "goblet",
  "hip-thrust",
];
/** With free weights these come only from the same move with free weights. */
const FREE_ONLY = ["squat", "deadlift", "romanian"];
/** One dumbbell is noted under the first ratio of strength, both over the second. */
const ONE_UNDER = 1.2;
const BOTH_OVER = 1.6;

export const singleOf = (kg: number, reps: number): number =>
  bestSingleKg(kg, Math.min(reps, MOST_REPS));

/** The last day of an exercise: its working sets, and whether it hurt then. */
type Day = { date: string; sets: DoneSet[]; hurt: boolean };

function lastDays(workouts: WorkoutRecord[], today: string, list: Shares): Map<string, Day> {
  const days = new Map<string, Day>();
  for (const { date, pain, exercises } of workouts) {
    if (date > today) continue;
    for (const done of exercises) {
      if (!Object.hasOwn(list, done.key)) continue;
      // An import can bring sets of 0 kg or without reps, which say nothing about a weight
      const sets = done.sets.filter((s) => !s.warmup && s.kg > 0 && (s.reps ?? 0) > 0);
      const hurt = pain || done.pain !== null || done.state === "hurt";
      if (!sets.length && !hurt) continue;
      const day = days.get(done.key);
      if (!day || date > day.date) days.set(done.key, { date, sets, hurt });
      else if (date === day.date) {
        days.set(done.key, { date, sets: [...day.sets, ...sets], hurt: day.hurt || hurt });
      }
    }
  }
  return days;
}

type Source = Share & { exercise: CatalogExercise; age: number; single: number };

/** The set with the reps closest to the ones asked, the heavier one when two are as close. */
function singleNear(sets: DoneSet[], reps: number): number {
  const off = (s: DoneSet) => Math.abs((s.reps ?? 0) - reps);
  const [set] = [...sets].sort((a, b) => off(a) - off(b) || b.kg - a.kg);
  return singleOf(set!.kg, set!.reps!);
}

/** The exercises that a guess can come from: done, known, and without pain the last time. */
function sourcesOf(to: To, workouts: WorkoutRecord[], today: string, list: Shares): Source[] {
  return [...lastDays(workouts, today, list)].flatMap(([key, day]) => {
    const exercise = byId(key);
    if (!exercise || day.hurt || key === to.key) return [];
    const age = daysBetween(day.date, today);
    return [{ ...list[key]!, exercise, age, single: singleNear(day.sets, to.repsMin) }];
  });
}

const geometricMean = (values: number[]): number =>
  Math.exp(values.reduce((sum, value) => sum + Math.log(value), 0) / values.length);

/**
 * Whether the weight of two dumbbells is noted for one or for both: their strength against that of
 * all other exercises.
 */
function habitOf(sources: Source[]): "one" | "both" | "unclear" {
  const recent = sources.filter(({ age }) => age <= CLOSE_DAYS);
  const strength = (two: boolean) =>
    recent.filter((s) => !!s.two === two).map((s) => s.single / s.share);
  const pairs = strength(true);
  const others = strength(false);
  if (!pairs.length || !others.length) return "unclear";
  const ratio = geometricMean(pairs) / geometricMean(others);
  if (ratio < ONE_UNDER) return "one";
  return ratio > BOTH_OVER ? "both" : "unclear";
}

/** How close a source is, 0 the closest, with the part of it to start with. `null`: no guess. */
function kindOf(from: Source, to: Share, exercise: CatalogExercise) {
  const same = from.move === to.move;
  const bothFree = from.tool === "free" && to.tool === "free";
  if (same && bothFree) {
    if (from.age > CLOSE_DAYS) return null;
    const part = WIDE_MOVES.includes(to.move) ? 0.65 : from.age < FAR_DAYS ? 0.75 : 0.7;
    return { rank: 0, part };
  }
  if (from.age >= FAR_DAYS || (to.tool === "free" && FREE_ONLY.includes(to.move))) return null;
  if (same) {
    return from.tool === "free" ? { rank: 1, part: 0.65 } : { rank: 2, part: 0.6 };
  }
  // From another move only a compound says something, about an exercise of the same main muscle
  const related =
    from.exercise.mechanic === "compound" &&
    from.exercise.primary.some((muscle) => exercise.primary.includes(muscle));
  return related && !OWN_ONLY.includes(to.move) ? { rank: 3, part: 0.55 } : null;
}

/** The empty bar, the smallest dumbbell or one step. */
function lightestKg({ equipment }: CatalogExercise, stepKg: number): number {
  if (equipment.includes("barbell")) return Math.max(EMPTY_BAR_KG, stepKg);
  if (equipment.includes("dumbbell")) return Math.max(LIGHTEST_DUMBBELL_KG, stepKg);
  return stepKg;
}

/**
 * A light weight for `repsMin` reps of an exercise that wasn't done yet, or null when we aren't
 * sure. The closest kind of source wins, then the latest day, then the lighter result.
 */
export function firstWeight(
  to: To,
  workouts: WorkoutRecord[],
  today: string,
  list: Shares = SHARES,
): Guess | null {
  const target = Object.hasOwn(list, to.key) ? list[to.key] : undefined;
  const exercise = byId(to.key);
  if (!target || !exercise || to.stepKg <= 0) return null;
  const sources = sourcesOf(to, workouts, today, list);
  const habit = habitOf(sources);
  const guesses = sources.flatMap((from) => {
    const kind = kindOf(from, target, exercise);
    if (!kind) return [];
    const halve = from.two && (habit === "both" || (habit === "unclear" && !target.two));
    const single = ((halve ? from.single / 2 : from.single) / from.share) * target.share;
    const kg = (single * kind.part) / bestSingleKg(1, to.repsMin);
    return [{ ...kind, kg, from: from.exercise, age: from.age }];
  });
  const [best] = guesses.sort((a, b) => a.rank - b.rank || a.age - b.age || a.kg - b.kg);
  if (!best) return null;
  // A hair more, so that 59.999999 is 60
  const steps = Math.floor(best.kg / to.stepKg + 1e-9);
  const kg = Math.round(steps * to.stepKg * 100) / 100;
  if (kg < lightestKg(exercise, to.stepKg)) return null;
  return { kg, from: best.from.id, name: best.from.name };
}
