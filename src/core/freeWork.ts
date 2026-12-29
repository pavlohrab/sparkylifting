/**
 * Which work of an empty or imported workout counts for a routine. It counts when it says something
 * about the routine's own target: the reps are in its range, or the weight is at least its weight.
 * After a pain or an injury it counts again when the routine itself may grow again, and on the way
 * back after a break the routine goes by its own past.
 */
import { isWarmupOrDropSetType } from "../sparkyfitness/dropSetCalculator";
import { isHelp } from "./assisted";
import { daysBetween } from "./body";
import { isHeldBack, LONG_BREAK_DAYS, wasGoodAgain } from "./capped";
import { keyOf } from "./dayPlan";
import { newestFirst, signal, whyKept } from "./history";
import type { OneStep } from "./explain";
import { easier, heavierKg, lighterKg } from "./loads";
import { daysUntil, hadPain, isWeightMissing, liftDays, wasLess } from "./painCap";
import type { LiftDay } from "./painCap";
import { hundredths } from "./plates";
import type { RoutineExercise } from "./routineTypes";
import type { LoggedSet, TargetSet } from "./targetTypes";
import type { DoneExercise, DoneSet, WorkoutRecord } from "./workoutTypes";

/** Fewer reps than this under the range say nothing, and neither does a single under it. */
const UNDER_RANGE = 3;
/** One step more without more weight. */
const MORE_REPS = 1;
const MORE_SECONDS = 5;
/** So many times the routine's own weight is a typing error, and not a weight that was too light. */
const TOO_MANY_TIMES = 3;
/** The heaviest thing hung on the body is compared with this many steps when nothing hung there. */
const FIRST_STEPS = 10;

const isFree = ({ routineId }: WorkoutRecord): boolean => routineId === null;

export type FreeWork = {
  /** All workouts, with only those sets of empty and imported ones that count. */
  workouts: WorkoutRecord[];
  /**
   * The target with what the routine has shown. A workout with fewer sets than it gives at most one
   * step more or less than its own weight.
   */
  fit: (sets: TargetSet[], last: TargetSet[]) => Fitted;
};

/** `step`: the way in which only one step counted, or `kept` when it was too hard for that. */
type Fitted = { sets: TargetSet[]; step: OneStep | null };

/**
 * `null` when the routine goes by its own past alone: it has none, or something holds the exercise
 * back. `held` says that today's body does.
 */
export function withFreeWork(
  all: WorkoutRecord[],
  e: RoutineExercise,
  routineId: string,
  today: string,
  held: boolean,
): FreeWork | null {
  const key = keyOf(e);
  const own = all.filter((w) => w.routineId === routineId);
  const ownDays = liftDays(own, key).filter(({ sets }) => sets.length > 0);
  const history = liftDays(all, key);
  const lastOwn = ownDays.at(-1);
  if (!lastOwn || held || isAway(history, e, lastOwn, today)) return null;
  if (isTooHardTwice(all, key, history)) return null;
  const counted = ownDays.findLast((day) => whyKept(history, day) === null) ?? lastOwn;
  const ownWorkout = own.find((w) => w.startedAt === counted.at)!;
  const ownSets = setsOf(ownWorkout, key).filter(isWorking);
  const from = ownSets.length > 0 ? ownSets : counted.sets;
  const ownKg = from.map(({ kg }) => kg).reduce((a, b) => (isHarderKg(e, b, a) ? b : a));
  // A light workout elsewhere shows nothing after an injury, and one of the routine was as planned
  const ownAt = new Set(ownDays.map(({ at }) => at));
  const isEnough = (day: LiftDay) =>
    ownAt.has(day.at) || day.sets.some(({ kg }) => easier(e, kg, ownKg) === ownKg);
  const since = goodSince(all, history, e, today, isEnough);
  if (since === null) return null;
  /** A lighter day or a muscle that wasn't rested. */
  const isLess = (done: DoneExercise) => done.state !== null || wasLess(done);
  const workouts = all.map((workout) => {
    if (!isFree(workout)) return workout;
    const exercises = workout.exercises.flatMap((done) => {
      if (done.key !== key) return [done];
      const counts = workout.date > since && !isLess(done);
      const sets = counts ? telling(done.sets, e, from) : [];
      // What it asked for was not the routine's, so it counts like a workout from another app
      const asNone = { asked: null, full: null, left: undefined, planned: sets.length };
      return sets.length > 0 ? [{ ...done, ...asNone, sets }] : [];
    });
    return { ...workout, exercises };
  });

  const newer = workouts
    .filter((w) => isFree(w) && setsOf(w, key).length > 0 && newestFirst(w, ownWorkout) < 0)
    .sort(newestFirst);
  // A day on a muscle that wasn't rested waits for the next one, wherever it was
  const [last] = newer;
  const waits = all.some(
    (w) =>
      isFree(w) &&
      newestFirst(w, last ?? ownWorkout) < 0 &&
      w.exercises.some((done) => done.key === key && done.sets.length > 0 && isLess(done)),
  );
  if (waits) return null;
  // After a pain only the work since then can say more than the routine's own past
  if (since !== "" && !last) return null;

  const ofRoutine = Array.from({ length: e.sets }, (_, i) => toShown(e, from[i] ?? from.at(-1)!));
  // One that felt too hard never raises the routine
  const shown = newer
    .filter(({ feel }) => feel !== "hard")
    .reduceRight((known, w) => more(e, known, setsOf(w, key)), ofRoutine);
  return {
    workouts,
    fit: (sets, done) => {
      const lastSets = last ? setsOf(last, key) : [];
      if (!last || !isSameSets(lastSets, done)) return { sets, step: null };
      const known = { done: lastSets.length, shown, ofRoutine, ownKg };
      if (last.feel !== "hard") return fitted(e, sets, { ...known, hard: false });
      // What the routine was at before it, which can be lighter than the most that was shown
      const before = newer.find(({ feel }) => feel !== "hard");
      const was = before ? atMost(e, known, setsOf(before, key)) : ofRoutine;
      return fitted(e, sets, { ...known, shown: was, hard: true });
    },
  };
}

const setsOf = ({ exercises }: WorkoutRecord, key: string): DoneSet[] =>
  exercises.filter((done) => done.key === key).flatMap(({ sets }) => sets);

const isWorking = (set: DoneSet): boolean => !set.warmup && !isWarmupOrDropSetType(set.setType);

const isSameSets = (a: DoneSet[], b: TargetSet[]): boolean =>
  a.length === b.length && a.every(({ kg, reps }, i) => kg === b[i]!.kg && reps === b[i]!.reps);

/** The workouts without empty and imported ones that felt too hard. `null` when that leaves none out. */
export function withoutHardFree(all: WorkoutRecord[], key: string): WorkoutRecord[] | null {
  const [last] = all.filter((w) => setsOf(w, key).length > 0).sort(newestFirst);
  if (!last || !isFree(last) || last.feel !== "hard") return null;
  return all.filter((w) => !isFree(w) || w.feel !== "hard");
}

/** Too hard on the last two days, wherever they were. That makes the routine lighter, as always. */
function isTooHardTwice(all: WorkoutRecord[], key: string, history: LiftDay[]): boolean {
  const lastDay = history.findLast(({ sets }) => sets.length > 0)?.date;
  return !!lastDay && (signal(all, key, lastDay)?.too_hard_streak ?? 0) >= 2;
}

/** On the way back after a break, or lighter again, or still under the limit of a pain. */
function isAway(history: LiftDay[], e: RoutineExercise, lastOwn: LiftDay, today: string): boolean {
  // A break since the last day of the routine, whatever was done on its way back
  const days = daysUntil(history, today)
    .filter(({ sets, date }) => sets.length > 0 && date >= lastOwn.date)
    .map(({ date }) => date);
  const afterBreak = days.some(
    (date, i) => i > 0 && daysBetween(days[i - 1]!, date) >= LONG_BREAK_DAYS,
  );
  const stopped = daysBetween(days.at(-1) ?? lastOwn.date, today) >= LONG_BREAK_DAYS;
  return afterBreak || stopped || isHeldBack(history, e, today);
}

/**
 * After a pain or an injury, the day on which the exercise was done as planned without pain and
 * its limit was over. The work of later days counts. `""` when nothing hurt, `null` without such a day.
 */
function goodSince(
  all: WorkoutRecord[],
  history: LiftDay[],
  e: RoutineExercise,
  today: string,
  isEnough: (day: LiftDay) => boolean,
): string | null {
  const hurtAt = new Set(all.filter(hadPain).map(({ startedAt }) => startedAt));
  const isBad = ({ at, state }: LiftDay) =>
    hurtAt.has(at) || state === "injury" || state === "hurt" || state === "back";
  const lastBad = history.findLast(isBad);
  if (!lastBad) return "";
  const later = history.filter(({ date }) => date > lastBad.date && date < today);
  const good = later.find((day) => isEnough(day) && wasGoodAgain(history, e, day.date, today));
  return good?.date ?? null;
}

/** The working sets that count. The lighter ones that led up to the weight are left out. */
function telling(sets: DoneSet[], e: RoutineExercise, own: LoggedSet[]): DoneSet[] {
  const ownKgs = own.map(({ kg }) => kg);
  const ownKg = ownKgs.reduce((a, b) => (easier(e, a, b) === a ? b : a));
  const ownLeast = ownKgs.reduce((a, b) => easier(e, a, b));
  const floor = Math.min(e.repsMin, Math.max(2, e.repsMin - UNDER_RANGE));
  const isAsHeavy = (kg: number, than: number) => easier(e, kg, than) === than;
  const found = sets.filter((set) => {
    const amount = amountOf(e, set);
    if (amount === null || !isWorking(set)) return false;
    if (ownKg > 0 && isWeightMissing(set, e)) return false;
    const isInRange = amount >= e.repsMin && amount <= e.repsMax;
    return isInRange || (isAsHeavy(set.kg, ownKg) && amount >= floor);
  });
  if (found.length === 0) return [];
  // The routine's own sets can go up too, and then the lighter ones belong to it
  if (found.some(({ kg }) => isAsHeavy(kg, ownKg)))
    found.splice(0, found.length, ...found.filter(({ kg }) => isAsHeavy(kg, ownLeast)));
  else {
    const top = found.map(({ kg }) => kg).reduce((a, b) => (easier(e, a, b) === a ? b : a));
    found.splice(
      0,
      found.findIndex(({ kg }) => kg === top),
    );
  }
  // Nobody noted the routine's weight, so a few sets have nothing to be a step above
  const isUnknown = ownKg === 0 && own.some((set) => isWeightMissing(set, e));
  return isUnknown && found.length < e.sets ? [] : found;
}

// ---- One step more than what was shown

/** What each set of the routine was done with, by the routine or by a workout with all its sets. */
type Shown = { kg: number; amount: number };

const amountOf = (e: RoutineExercise, set: LoggedSet | TargetSet): number | null =>
  e.timed ? set.seconds : set.reps;

const toShown = (e: RoutineExercise, set: LoggedSet): Shown => ({
  kg: set.kg,
  amount: amountOf(e, set) ?? 0,
});

const isHarderKg = (e: RoutineExercise, kg: number, than: number): boolean =>
  kg !== than && easier(e, kg, than) === than;

/** `known` with a workout that had all sets in the range. With fewer it shows nothing more. */
function more(e: RoutineExercise, known: Shown[], sets: DoneSet[]): Shown[] {
  const all = sets.map((set) => toShown(e, set)).filter(({ amount }) => amount >= e.repsMin);
  // Every set was done with at least the weight of the lightest of the heaviest ones
  const hardestFirst = [...all].sort((a, b) =>
    a.kg === b.kg ? b.amount - a.amount : isHarderKg(e, a.kg, b.kg) ? -1 : 1,
  );
  const least = hardestFirst[e.sets - 1];
  const top = known.map(({ kg }) => kg).reduce((a, b) => (isHarderKg(e, b, a) ? b : a));
  if (!least || isTypingError(e, least.kg, top)) return known;
  return known.map((was) => {
    if (isHarderKg(e, least.kg, was.kg)) return least;
    return least.kg === was.kg && least.amount > was.amount ? least : was;
  });
}

function isTypingError(e: RoutineExercise, kg: number, top: number): boolean {
  if (isHelp(e.catalogId)) return kg * TOO_MANY_TIMES < top;
  const isUnknown = isWeightMissing({ kg: top, reps: null, seconds: null }, e);
  return !isUnknown && kg > TOO_MANY_TIMES * (top || FIRST_STEPS * e.stepKg);
}

type Before = Pick<Known, "shown" | "ofRoutine" | "ownKg">;

type Known = {
  /** How many sets the last workout had, and if it was too hard. */
  done: number;
  hard: boolean;
  shown: Shown[];
  /** The routine's own sets, and the heaviest of them. */
  ofRoutine: Shown[];
  ownKg: number;
};

/** The sets of a workout outside the routine, between one step less and what was shown. */
function atMost(e: RoutineExercise, { shown, ofRoutine, ownKg }: Before, sets: DoneSet[]): Shown[] {
  return shown.map((most, index) => {
    const set = toShown(e, sets[index] ?? sets.at(-1)!);
    const kg = onSteps(e, set.kg, ownKg);
    const leastKg = lighterKg(e, ofRoutine[index]!.kg);
    if (kg === most.kg) return { kg, amount: Math.min(set.amount, most.amount) };
    if (isHarderKg(e, kg, most.kg)) return most;
    const isTooLow = sets.length < e.sets && isHarderKg(e, leastKg, kg);
    return isTooLow ? { kg: leastKg, amount: e.repsMin } : { kg, amount: set.amount };
  });
}

function fitted(
  e: RoutineExercise,
  sets: TargetSet[],
  { done, hard, shown, ofRoutine, ownKg }: Known,
): Fitted {
  const isShort = done < e.sets;
  let step: OneStep | null = null;
  const next = sets.map((given, index): TargetSet => {
    // A set that it didn't have is as its last one
    const from = index < done ? given : (sets[done - 1] ?? given);
    const was = shown[index] ?? shown.at(-1)!;
    if (isWeightMissing({ ...from, kg: was.kg }, e)) return from;
    const set = { ...from, kg: onSteps(e, from.kg, ownKg) };
    const upKg = was.kg === 0 ? e.stepKg : heavierKg(e, was.kg);
    const mostKg = hard ? was.kg : upKg;
    const keptAmount = Math.min(e.repsMax, was.amount || e.repsMin);
    if (isHarderKg(e, set.kg, mostKg)) {
      if (hard) step = "kept";
      else if (isShort) step = "up";
      return withAmount(e, { ...set, kg: mostKg }, hard ? keptAmount : e.repsMin);
    }
    const leastKg = lighterKg(e, (ofRoutine[index] ?? ofRoutine.at(-1)!).kg);
    if (isShort && isHarderKg(e, leastKg, set.kg)) {
      step = "down";
      return withAmount(e, { ...set, kg: leastKg }, e.repsMin);
    }
    const amount = amountOf(e, set);
    const more = e.timed ? MORE_SECONDS : MORE_REPS;
    const most = hard ? keptAmount : Math.max(e.repsMin, was.amount + more);
    const isLimited = hard || isShort;
    if (!isLimited || set.kg !== was.kg || amount === null || amount <= most) return set;
    step = hard ? "kept" : "up";
    return withAmount(e, set, most);
  });
  return { sets: next, step };
}

/** Another bar or pounds give a weight between the steps of the routine, and it takes the easier one. */
function onSteps(e: RoutineExercise, kg: number, ownKg: number): number {
  if (e.stepKg === 0 || kg === 0) return kg;
  const way = isHelp(e.catalogId) ? -1 : 1;
  const [step, own] = [hundredths(e.stepKg), hundredths(ownKg)];
  const steps = Math.floor((way * (hundredths(kg) - own)) / step);
  const fitting = (own + way * steps * step) / 100;
  return fitting > 0 ? fitting : kg;
}

const withAmount = (e: RoutineExercise, set: TargetSet, amount: number): TargetSet =>
  e.timed ? { ...set, seconds: amount } : { ...set, reps: amount };

/** If the sets that count of an empty or imported workout after `since` went past `best`, by `isPast`. */
export function freeWentPast(
  all: WorkoutRecord[],
  e: RoutineExercise,
  since: string,
  best: LoggedSet[],
  isPast: (sets: LoggedSet[]) => boolean,
): boolean {
  return all
    .filter((w) => isFree(w) && !hadPain(w) && w.date > since)
    .flatMap(({ exercises }) => exercises.filter((done) => done.key === keyOf(e)))
    .map((done) => telling(done.sets, e, best))
    .some((sets) => sets.length > 0 && isPast(sets));
}
