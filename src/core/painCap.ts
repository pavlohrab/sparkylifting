/**
 * The most that a person lifts after something hurt. It is worked out from the finished workouts
 * each time and never stored, so a deleted or corrected workout needs no repair.
 */
import { daysBetween } from "./body";
import { easier, heavierKg, lighterKg } from "./loads";
import type { Loaded } from "./loads";
import type { RoutineExercise } from "./routineTypes";
import type { LoggedSet, TargetSet } from "./targetTypes";
import type { DoneExercise, WorkoutRecord } from "./workoutTypes";

export type Capped = Pick<RoutineExercise, "catalogId" | "name" | "stepKg" | "timed" | "program">;

/** One exercise in one workout. */
export type LiftDay = Pick<
  DoneExercise,
  "key" | "pain" | "program" | "planned" | "had" | "asked" | "full" | "state" | "left" | "removed"
> & {
  date: string;
  /** The start of the workout. */
  at: string;
  /** Nothing hurt in the whole workout, and it wasn't too hard. */
  good: boolean;
  hard: boolean;
  /**
   * Made elsewhere, and something hurt in it. Which muscles it was isn't known, so every exercise
   * of it keeps its weight.
   */
  hurtAway?: boolean;
  /** Without warm-ups. */
  sets: LoggedSet[];
};

export type Cap = {
  unit: "kg" | "reps" | "seconds";
  /** On an assisted machine it is the least help. */
  most: number;
  /**
   * The most reps of a set at this weight, or seconds for a `timed` exercise. Only when it hurt and
   * the weight couldn't go down, and otherwise `null`.
   */
  reps: number | null;
};

type AnySet = LoggedSet | TargetSet;

const LEAST_REPS = 3;
const MORE_REPS = 1;
const MORE_SECONDS = 3;

/** Something hurt in the workout, in this exercise or in another. */
export const hadPain = ({ pain, exercises }: WorkoutRecord): boolean =>
  pain || exercises.some((done) => done.pain !== null);

/** The days with this exercise, the oldest first. */
export function liftDays(all: WorkoutRecord[], key: string): LiftDay[] {
  // The few with the exercise first, because sorting all of them is slow and this runs often
  const withIt = all.filter(({ exercises }) => exercises.some((done) => done.key === key));
  return withIt.sort(oldestFirst).flatMap((workout) => {
    const hurt = hadPain(workout);
    const hard = workout.feel === "hard";
    return workout.exercises
      .filter((done) => done.key === key)
      .map(
        ({
          pain,
          program,
          planned,
          had,
          asked,
          full,
          state,
          left,
          removed,
          otherSkipped,
          sets,
        }) => ({
          ...{ key, pain, program, asked, full, state, left, removed },
          ...(had && { had }),
          planned: planned - (left ?? 0),
          date: workout.date,
          at: workout.startedAt,
          // With one of the two left out, fewer sets were done than the routine has
          good: !hurt && !hard && !otherSkipped,
          hard,
          hurtAway: hurt && asked === null,
          sets: sets.filter(({ warmup }) => !warmup),
        }),
      );
  });
}

/** The id decides between two that started at the same time, so that the order is always the same. */
function oldestFirst(a: WorkoutRecord, b: WorkoutRecord): number {
  return (
    daysBetween(b.date, a.date) ||
    // As a number, because the same ISO time can be written in more than one way
    Date.parse(a.startedAt) - Date.parse(b.startedAt) ||
    (a.id < b.id ? -1 : 1)
  );
}

/** Every set and rep that was asked for was done with its weight, and no set of the plan is missing. */
export function allDone(d: LiftDay): boolean {
  if (d.asked === null || d.sets.length < d.planned) return false;
  const e = { catalogId: d.key, stepKg: 0 };
  return d.asked.every((asked, index) => {
    const done = d.sets[index];
    return (
      !!done &&
      (asked.kg === 0 || isAsHard(e, done.kg, asked.kg)) &&
      (done.reps ?? 0) >= (asked.reps ?? 0) &&
      (done.seconds ?? 0) >= (asked.seconds ?? 0)
    );
  });
}

/** A workout with fewer sets that has fewer than the routine. */
export const isShort = ({ left, sets, planned }: LiftDay): boolean =>
  !!left && sets.length < planned + left;

/** The sets that the lighter workout left out, never with more than `like` has. */
export function notAsked(
  { key, full, left }: Pick<DoneExercise, "key" | "full" | "left">,
  like: TargetSet | undefined,
): TargetSet[] {
  if (!left || !like) return [];
  const least = (a: number | null, b: number | null) =>
    a === null || b === null ? b : Math.min(a, b);
  const e = { catalogId: key, stepKg: 0 };
  return (full ?? []).slice(-left).map(({ kg, reps, seconds }) => ({
    kg: kg === 0 ? like.kg : easier(e, kg, like.kg),
    reps: least(reps, like.reps),
    seconds: least(seconds, like.seconds),
  }));
}

/** The day asked for the full target, as when the person chose to do it as planned. */
export const wasFull = ({ asked, full }: Pick<DoneExercise, "asked" | "full">): boolean =>
  !!asked?.every((set, index) => {
    const goal = full?.[index];
    return set.kg === goal?.kg && set.reps === goal.reps && set.seconds === goal.seconds;
  });

/**
 * The day asked for less than the full target, so it says nothing about the next one. A workout from
 * another app asked for nothing, and it counts.
 */
export const wasLess = (day: Pick<DoneExercise, "asked" | "full">): boolean =>
  day.asked !== null && !wasFull(day);

/**
 * The days that count today. A date after today comes from a phone that went back over a time zone.
 * A pain counts all the same, and a day without one waits for its date.
 */
export const daysUntil = (history: LiftDay[], today: string): LiftDay[] =>
  history.filter(({ pain, date }) => pain !== null || date <= today);

/** An exercise can come twice in one workout, and that is one time. */
export function workoutsOf(history: LiftDay[]): [LiftDay, ...LiftDay[]][] {
  const workouts: [LiftDay, ...LiftDay[]][] = [];
  for (const day of history) {
    const last = workouts.at(-1);
    if (last?.[0].at === day.at) last.push(day);
    else workouts.push([day]);
  }
  return workouts;
}

/** How many workouts in a row it hurt, up to the last one. An exercise can come twice in one. */
export function painsInRow(history: LiftDay[], today: string): number {
  const tried = daysUntil(history, today).filter(
    ({ pain, sets }) => pain !== null || sets.length > 0,
  );
  const hurtAt = new Set(tried.filter(({ pain }) => pain !== null).map(({ at }) => at));
  const lastWithoutPain = tried.findLastIndex(({ at }) => !hurtAt.has(at));
  return new Set(tried.slice(lastWithoutPain + 1).map(({ at }) => at)).size;
}

/** The most for the next time, or `null` without a limit. `history` has the oldest day first. */
export function painCap(history: LiftDay[], e: Capped, today: string): Cap | null {
  let cap: Cap | null = null;
  /**
   * The highest target since the pain, in the unit of the cap. The cap is over when it gets there.
   * `null` when no plan and no set had one.
   */
  let goal: number | null = null;
  let goodDays = 0;
  /** The day of the last good workout. Two on one day are one step, from the next day on. */
  let lastGood: string | null = null;

  const days = daysUntil(history, today);
  /** The sets of the last day that had any. */
  let lifted: LoggedSet[] = [];

  for (const day of days) {
    const before = lifted;
    if (day.sets.length) lifted = day.sets;
    if (day.pain) {
      const sets = setsThatHurt(day, e, cap, before);
      const next = capAfterPain(sets, day.program, e, cap);
      if (!next) continue;
      const known = next.unit === cap?.unit ? goal : null;
      goal = harder(e, next.unit, known, goalOnPain(day, sets, e, next.unit));
      cap = next;
      goodDays = 0;
      continue;
    }

    if (!cap) continue;
    goal = harder(e, cap.unit, goal, hardest(e, cap.unit, day.full ?? []));
    if (!isGoodDay(days, day.date) || !reachesCap(day, e, cap)) continue;
    if (day.date === lastGood || day.date >= today) continue;
    lastGood = day.date;

    // The first good workout keeps the cap, and each one after it adds a step
    goodDays += 1;
    if (isAtGoal(day, e, cap, goal)) cap = null;
    else if (goodDays > 1) cap = oneStepUp(day, e, cap);
  }
  return cap;
}

/** If all of the exercise on `date` was as planned, without pain and not too hard. */
export const isGoodDay = (days: LiftDay[], date: string): boolean =>
  days
    .filter((day) => day.date === date)
    // Fewer sets than the routine don't show that more weight is fine
    .every((day) => day.good && allDone(day) && !isShort(day));

/** If the pain of day `a` alone allows less than the one of day `b`. */
export function isEasierAfter(a: LiftDay, b: LiftDay, e: Capped, today: string): boolean {
  const [one, other] = [painCap([a], e, today), painCap([b], e, today)];
  if (!one || !other || one.unit !== other.unit) return false;
  return easierCap(e, other, one) === one;
}

/**
 * The reps or seconds for an exercise without a weight that loads what hurts since `since`: one
 * step under what was done before that, and at least one. It doesn't go down again with each
 * workout. `null` when there is no number to lower.
 */
export function easedMost(
  history: LiftDay[],
  e: Capped,
  since: string,
  full: TargetSet[],
): number | null {
  const start = Date.parse(since);
  const before = history.findLast(({ at, sets }) => sets.length > 0 && Date.parse(at) < start);
  // Never done before it: what was asked for first after it, so that it stays the same
  const first = history.find((day) => Date.parse(day.at) >= start && day.full?.length);
  const amount = leastAmount(before?.sets ?? first?.full ?? full, e);
  return amount === null ? null : Math.max(1, Math.min(lessAmount(amount), amount - 1));
}

// ---- Down after a pain

function capAfterPain(
  sets: AnySet[],
  isProgram: boolean,
  e: Capped,
  before: Cap | null,
): Cap | null {
  const kg = kgThatHurt(sets, isProgram, e);
  if (kg === null) {
    const amount = leastAmount(sets, e);
    if (amount === null) return before;
    const less = lessAmount(amount);
    const most = before && before.unit !== "kg" ? Math.min(before.most, less) : less;
    return { unit: e.timed ? "seconds" : "reps", most, reps: null };
  }

  const most = oneStepDown(e, kg);
  // At the smallest weight the reps go down
  const amount =
    most === kg
      ? leastAmount(
          sets.filter((set) => set.kg === kg),
          e,
        )
      : null;
  const next: Cap = { unit: "kg", most, reps: amount === null ? null : lessAmount(amount) };
  return before?.unit === "kg" ? easierCap(e, before, next) : next;
}

/**
 * The sets before the pain, each with its weight. With none done, those that were asked for then.
 * A pain from another phone before any set has neither, so it counts for the sets of the day before,
 * at most at the weight of an earlier pain.
 */
function setsThatHurt(day: LiftDay, e: Capped, before: Cap | null, lifted: LoggedSet[]): AnySet[] {
  const { pain, sets, asked } = day;
  const held =
    before?.unit === "kg"
      ? lifted.map((set) => ({ ...set, kg: easier(e, set.kg, before.most) }))
      : lifted;
  const options = [sets.slice(0, pain?.after ?? 0), pain?.bar ?? [], sets, asked ?? [], held];
  const hurt = options.find((option) => option.length > 0) ?? [];
  return hurt.map((set, index) =>
    isWeightMissing(set, e) ? { ...set, kg: missingKg(day, index, e, before) } : set,
  );
}

/** With a weight hung on the body, 0 kg is a set without it. Anywhere else nobody noted the weight. */
export const isWeightMissing = ({ kg }: AnySet, e: Loaded): boolean =>
  kg === 0 && e.stepKg > 0 && !isHungOn(e);

/** The weight asked for in this set, or the one of the plan, and at most the cap. 0 without any. */
function missingKg({ asked, full }: LiftDay, index: number, e: Capped, before: Cap | null): number {
  const planned = kgOfSet(asked, index) || kgOfSet(full, index);
  if (before?.unit !== "kg") return planned;
  return planned === 0 ? before.most : easier(e, planned, before.most);
}

/** A set more than planned has the weight of the last one. */
const kgOfSet = (sets: TargetSet[] | null, index: number): number =>
  (sets?.[index] ?? sets?.at(-1))?.kg ?? 0;

/** The lightest weight, and in a program the heaviest. `null` when it goes by reps or seconds. */
function kgThatHurt(sets: AnySet[], isProgram: boolean, e: Capped): number | null {
  if (e.stepKg === 0) return null;
  const weights = sets.map(({ kg }) => kg).filter((kg) => kg > 0 || isHungOn(e));
  if (weights.length === 0) return null;
  return weights.reduce((a, b) => (isProgram ? harderKg(e, a, b) : easier(e, a, b)));
}

/** The easier one of two in the same unit. At the same weight it is the one with fewer reps. */
function easierCap(e: Capped, a: Cap, b: Cap): Cap {
  if (a.unit !== "kg") return a.most <= b.most ? a : b;
  if (a.most !== b.most) return easier(e, a.most, b.most) === a.most ? a : b;
  return (a.reps ?? Infinity) <= (b.reps ?? Infinity) ? a : b;
}

/** A quarter less and at least 3, but never more than what hurt. */
const lessAmount = (amount: number): number =>
  Math.min(amount, Math.max(LEAST_REPS, Math.floor(amount * 0.75)));

/** What the plan wanted when it hurt. A plan without a weight counts to the weight that hurt. */
function goalOnPain(
  { full }: LiftDay,
  hurt: AnySet[],
  e: Capped,
  unit: Cap["unit"],
): number | null {
  return hardest(e, unit, full ?? []) ?? hardest(e, unit, hurt);
}

// ---- Up after good workouts

function reachesCap({ sets, full }: LiftDay, e: Capped, cap: Cap): boolean {
  if (cap.unit !== "kg") return mostAmount(sets, e) >= cap.most;
  const atWeight = sets.filter(({ kg }) => isAsHard(e, kg, cap.most));
  // A plan with fewer reps than the cap is done with its own reps
  const reps = Math.min(cap.reps ?? 0, mostAmount(full ?? [], e));
  return atWeight.length > 0 && mostAmount(atWeight, e) >= reps;
}

function isAtGoal(day: LiftDay, e: Capped, cap: Cap, goal: number | null): boolean {
  if (cap.unit !== "kg") return goal === null || cap.most >= goal;
  if (!hasAllReps(day, e, cap)) return false;
  // On an assisted machine one step of help always stays, also when the plan has less
  const hasNoHarderStep = kgUp(e, cap.most) === cap.most;
  return goal === null || hasNoHarderStep || isAsHard(e, cap.most, goal);
}

/** The reps come back first, then the weight. */
function oneStepUp(day: LiftDay, e: Capped, cap: Cap): Cap {
  const more = e.timed ? MORE_SECONDS : MORE_REPS;
  if (cap.unit !== "kg") return { ...cap, most: cap.most + more };
  if (cap.reps !== null && !hasAllReps(day, e, cap)) return { ...cap, reps: cap.reps + more };
  return { unit: "kg", most: kgUp(e, cap.most), reps: null };
}

const hasAllReps = ({ full }: LiftDay, e: Capped, { reps }: Cap): boolean =>
  reps === null || reps >= mostAmount(full ?? [], e);

// ---- Weights and reps

/** The weight hangs on the body, as for a weighted dip. Only then is 0 kg a weight to go down to. */
const isHungOn = ({ catalogId }: Loaded): boolean => !!catalogId?.startsWith("weighted-");

function oneStepDown(e: Capped, kg: number): number {
  const less = lighterKg(e, kg);
  return less === kg && isHungOn(e) ? 0 : less;
}

const kgUp = (e: Capped, kg: number): number =>
  kg === 0 && isHungOn(e) ? e.stepKg : heavierKg(e, kg);

const isAsHard = (e: Loaded, kg: number, than: number): boolean => easier(e, kg, than) === than;

const harderKg = (e: Loaded, a: number, b: number): number => (isAsHard(e, a, b) ? a : b);

/** The harder one of two goals, where `null` is none. */
function harder(e: Capped, unit: Cap["unit"], a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return unit === "kg" ? harderKg(e, a, b) : Math.max(a, b);
}

/** The hardest set, by its weight or by its reps or seconds. `null` when no set has any. */
export function hardest(e: Capped, unit: Cap["unit"], sets: AnySet[]): number | null {
  const found = unit === "kg" ? sets.map(({ kg }) => kg).filter((kg) => kg > 0) : amounts(sets, e);
  return found.reduce<number | null>((a, b) => harder(e, unit, a, b), null);
}

/** The reps, or the seconds of a `timed` exercise. */
const amounts = (sets: AnySet[], { timed }: Capped): number[] =>
  sets.map(({ reps, seconds }) => (timed ? seconds : reps) ?? 0).filter((amount) => amount > 0);

const mostAmount = (sets: AnySet[], e: Capped): number => Math.max(0, ...amounts(sets, e));

function leastAmount(sets: AnySet[], e: Capped): number | null {
  const found = amounts(sets, e);
  return found.length === 0 ? null : Math.min(...found);
}
