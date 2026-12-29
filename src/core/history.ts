/**
 * What the finished workouts say about one exercise: the sets of the last times, and the answers
 * to how it felt. The rules for the next weight need both. SparkyFitness makes them on its server,
 * in getRecentSessionsForExercise and buildCoachingSignal, and these follow the same rules.
 */
import { VARIATION_WINDOW_DAYS } from "../sparkyfitness/adaptiveCoaching";
import { PROGRESSION_HISTORY_SESSIONS } from "../sparkyfitness/progression";
import type {
  ExerciseCoachingSignal,
  ExerciseRecentSessionSet,
  WorkoutFeedbackDifficulty,
} from "../sparkyfitness/types";
import { daysBetween, inOrder } from "./body";
import type { BodyState } from "./bodyState";
import { LONG_BREAK_DAYS, wasHeld } from "./capped";
import { allDone, isShort, liftDays, notAsked, wasLess } from "./painCap";
import type { Capped, LiftDay } from "./painCap";
import type { ProgramDone } from "./programs";
import type { Hold } from "./targets";
import type { LoggedSet, TargetSet } from "./targetTypes";
import type { DoneExercise, DoneSet, Feel, WorkoutRecord } from "./workoutTypes";

// The code outside core/ may not import it from sparkyfitness/.
export { isWarmupOrDropSetType } from "../sparkyfitness/dropSetCalculator";

const METERS_PER_KM = 1000;
/** The streaks look at this many of the last days with the exercise. */
const STREAK_DAYS = 3;

const DIFFICULTY: Record<Feel, WorkoutFeedbackDifficulty> = {
  easy: "too_easy",
  ok: "just_right",
  hard: "too_hard",
};

/** One exercise of one workout. */
type Session = { workout: WorkoutRecord; done: DoneExercise };

/** Every time the exercise was in a workout, the newest first. */
function sessionsOf(all: WorkoutRecord[], key: string): Session[] {
  const withIt = all.filter((w) => w.exercises.some((d) => d.key === key));
  return withIt.sort(newestFirst).flatMap((workout) =>
    workout.exercises
      .filter((done) => done.key === key)
      .map((done) => ({ workout, done }))
      .reverse(),
  );
}

/** The id decides between two that finished at the same time, so that the order is always the same. */
export function newestFirst(a: WorkoutRecord, b: WorkoutRecord): number {
  return (
    inOrder(b.date, a.date) ||
    // As a number, because the same ISO time can be written in more than one way
    Date.parse(b.finishedAt) - Date.parse(a.finishedAt) ||
    (a.id < b.id ? 1 : -1)
  );
}

/**
 * The sets of the last times, the newest first. With a `routineId` only those of that routine, or
 * all when it has none or when its last one is 21 days older than the last one anywhere. With
 * `free` those of empty and imported workouts count with the routine's: give the workouts of
 * `withFreeWork`. A day that
 * `whyKept` has a reason for is left out, because the next full target would start from it. It
 * counts only when there is no other, and a day that was made lighter only as the very last choice.
 */
export const pastSets = (
  all: WorkoutRecord[],
  key: string,
  routineId: string | null,
  asIfAway = false,
): ExerciseRecentSessionSet[][] => pastSetsBoth(all, key, routineId, asIfAway)[0];

/** `pastSets` of the routine and of all workouts, with one read of the history. */
export function pastSetsBoth(
  all: WorkoutRecord[],
  key: string,
  routineId: string | null,
  /** As if nothing had hurt in a workout from elsewhere, so what would be asked without that. */
  asIfAway = false,
  free = false,
): [ofRoutine: ExerciseRecentSessionSet[][], anywhere: ExerciseRecentSessionSet[][]] {
  const history = liftDays(all, key);
  const withSets = sessionsOf(all, key)
    .map(({ workout, done }) => {
      const [day] = liftDays([{ ...workout, exercises: [done] }], key);
      return {
        ...{ routineId: workout.routineId, date: workout.date, less: wasLess(done) },
        counts: !!day && whyKept(history, asIfAway ? { ...day, hurtAway: false } : day) === null,
        sets: setsWithValues(done.sets),
      };
    })
    .filter(({ sets }) => sets.length > 0);
  const options = [
    withSets.filter(({ counts }) => counts),
    withSets.filter(({ less }) => !less),
    withSets,
  ];
  const past = options.find((option) => option.length > 0) ?? [];
  const isOwn = (session: (typeof past)[number]) =>
    routineId !== null && session.routineId === routineId;
  // Without a past of its own the routine takes all of them anyway
  const ofRoutine = past.some(isOwn)
    ? past.filter((session) => isOwn(session) || (free && session.routineId === null))
    : [];
  const [last, lastOfRoutine] = [past[0], ofRoutine[0]];
  const isRecent =
    !!last && !!lastOfRoutine && daysBetween(lastOfRoutine.date, last.date) < LONG_BREAK_DAYS;
  const newest = (sessions: typeof past) =>
    sessions.slice(0, PROGRESSION_HISTORY_SESSIONS).map(({ sets }) => sets);
  return [newest(isRecent ? ofRoutine : past), newest(past)];
}

/**
 * Why the full target stays as it was after this day, and `null` when the next one follows from its
 * sets. Missing sets count when it was too hard twice in a row, because a target that is too heavy
 * would wait forever.
 */
export function whyKept(
  history: LiftDay[],
  day: LiftDay,
): Exclude<Hold["reason"], "repeat"> | null {
  if (day.state === "injury") return "injury";
  if (day.state === "hurt" || day.pain !== null || day.hurtAway) return "pain";
  if (day.state === "back" || wasLess(day)) return "day";
  if (isKeptShort(day)) return wasHardAgain(history, day) ? null : "day";
  return isUnfinished(day) && !wasHardAgain(history, day) ? "unfinished" : null;
}

/** A workout with fewer sets that did all of them leaves the target as it was. */
const isKeptShort = (day: LiftDay): boolean => isShort(day) && allDone(day);

/** A set of the routine is missing. A workout from another app asked for nothing, and it is complete. */
export const isUnfinished = ({ asked, sets, planned }: LiftDay): boolean =>
  asked !== null && sets.length < planned;

/** The full target waits since the first of `days`. */
export type Waiting = {
  /** The days after the last one that counts, the oldest first. */
  days: LiftDay[];
  /** Why it stayed after the last of them. */
  reason: Hold["reason"];
  /** The target that waits when no day counts yet, and otherwise `null`. */
  sets: TargetSet[] | null;
};

/** `null` when the next target follows from the last day. `history` has the oldest day first. */
export function waiting(history: LiftDay[]): Waiting | null {
  const lastCounted = history.findLastIndex(
    (day) => day.sets.length > 0 && whyKept(history, day) === null,
  );
  const days = history.slice(lastCounted + 1);
  // It can hurt before the first set. That day has no sets, and the target waits all the same
  const last =
    days.findLast(({ sets }) => sets.length > 0) ?? (lastCounted >= 0 ? days.at(-1) : undefined);
  const reason = last && whyKept(history, last);
  if (!last || !reason) return null;
  if (lastCounted >= 0) return { days, reason, sets: null };
  const from = days.findLast((day) => day.sets.length > 0 && !wasLess(day)) ?? last;
  return { days, reason, sets: fullOf(from) };
}

/**
 * The sets of the last day again, when that day kept the weight and wasn't finished, or when it was
 * too hard on a sore muscle. Otherwise the target that waited since then would be more. `null` when
 * nothing stands against that.
 */
export function heldAgain(history: LiftDay[], e: Capped & { repsMin?: number }): Hold | null {
  const last = history.findLast(({ sets }) => sets.length > 0);
  if (!last || last.pain !== null) return null;
  // Its reps say what was done and not what was asked, so they are at most the bottom of the range
  if (last.hurtAway) {
    const sets = fullOf(last).map((set) => ({
      ...set,
      reps: set.reps === null ? null : Math.min(set.reps, e.repsMin ?? set.reps),
    }));
    return { sets, reason: "pain" };
  }
  if (!last.asked) return null;
  const { state } = last;
  const isHeld = (state === "sore" || state === "tired") && wasHeld(history, e, last.at, state);
  const sets = isHeld ? [...last.asked, ...notAsked(last, last.asked.at(-1))] : fullOf(last);
  const isMissing = isHeld && last.sets.length < last.planned;
  if (isMissing || whyKept(history, last) === "unfinished") return { sets, reason: "unfinished" };
  if (!isHeld && isKeptShort(last) && whyKept(history, last) === "day")
    return { sets, reason: "day" };
  const wasSoreAndHard = state === "sore" && last.hard && !wasLess(last) && allDone(last);
  const isLeft = isHeld && (!allDone(last) || (state === "sore" && last.hard));
  return wasSoreAndHard || isLeft ? { sets, reason: "day" } : null;
}

/** The first time there is no weight to keep, so it is the one that the person chose. */
function fullOf({ full, sets, planned }: LiftDay): TargetSet[] {
  const isFirstKg = !full?.some(({ kg }) => kg > 0) && sets.some(({ kg }) => kg > 0);
  if (full && full.length > 0 && !isFirstKg) return full;
  return sameSets(sets, Math.max(planned, sets.length));
}

/** This many sets. A missing one repeats the last. */
export function sameSets(sets: (LoggedSet | TargetSet)[], count: number): TargetSet[] {
  return Array.from({ length: count }, (_, index) => sets[index] ?? sets.at(-1))
    .filter((set) => set !== undefined)
    .map(({ kg, reps, seconds }) => ({ kg, reps, seconds }));
}

/**
 * The sets that `replay` counts, in the order of `history`. The weight of a program waits while the
 * exercise hurts, while the body makes it lighter, and on the way back after a long break. When it
 * was too hard twice in a row, the sets that are missing count as missed.
 */
export const programSets = (history: LiftDay[]): ProgramDone[][] =>
  history
    .filter((day) => [null, "unfinished"].includes(whyKept(history, day)))
    .map((day) => (wasHardAgain(history, day) ? [...day.sets, ...missingSets(day)] : day.sets));

const missingSets = ({ asked, sets }: LiftDay): ProgramDone[] =>
  (asked ?? [])
    .slice(sets.length)
    .map(({ kg }) => ({ kg, reps: 0, seconds: null, warmup: false, missing: true }));

function wasHardAgain(history: LiftDay[], day: LiftDay): boolean {
  const before = history.findLast(({ date }) => date < day.date);
  if (!before || !wasTooHard(day)) return false;
  // A day that only repeated the weight for a tired muscle was too hard as well
  return wasTooHard(before) || (before.hard && before.pain === null && before.state === "tired");
}

/** Too hard because of the weight and not of the body. */
export const wasTooHard = (day: LiftDay): boolean =>
  day.hard && day.pain === null && !explainsHardDay(day.state) && !wasLess(day);

function setsWithValues(sets: DoneSet[]): ExerciseRecentSessionSet[] {
  return sets
    .map(({ kg, reps, seconds, meters, warmup, setType }) => ({
      setType: setType ?? (warmup ? "warmup" : null),
      weight: kg === 0 ? null : kg,
      reps,
      duration: seconds,
      distance: meters === null ? null : meters / METERS_PER_KM,
    }))
    .filter((set) => [set.weight, set.reps, set.duration, set.distance].some((v) => v !== null))
    .map((set, index) => ({ setNumber: index + 1, ...set }));
}

type Answer = {
  difficulty: ExerciseCoachingSignal["last_difficulty"];
  pain: ExerciseCoachingSignal["last_pain"];
};

/**
 * How the exercise went in the last 28 days, or `null` when it wasn't done. `wasHeldTired` tells by
 * the start of a workout if it only repeated the weight, because then "too hard" is about that weight.
 */
export function signal(
  all: WorkoutRecord[],
  key: string,
  today: string,
  wasHeldTired: (at: string) => boolean = () => false,
): ExerciseCoachingSignal | null {
  // A date after today comes from a phone that went back over a time zone. It counts as today.
  const recent = sessionsOf(all, key)
    .map(({ workout, done }) => ({
      workout: workout.date > today ? { ...workout, date: today } : workout,
      done,
    }))
    .filter(({ workout }) => daysBetween(workout.date, today) <= VARIATION_WINDOW_DAYS);
  const days = [...new Set(recent.map(({ workout }) => workout.date))];
  const [lastDate] = days;
  if (lastDate === undefined) return null;

  const sessionsOn = (date: string) => recent.filter(({ workout }) => workout.date === date);
  const answers = days
    .slice(0, STREAK_DAYS)
    .map((date) => answerOfDay(sessionsOn(date), wasHeldTired));
  const lastSets = sessionsOn(lastDate)
    .flatMap(({ done }) => done.sets)
    .filter(({ warmup }) => !warmup);
  return {
    exercise_id: key,
    last_performed_date: lastDate,
    days_since_last_performed: daysBetween(lastDate, today),
    last_difficulty: answers[0]?.difficulty ?? null,
    last_pain: answers[0]?.pain ?? null,
    too_easy_streak: streak(answers, ({ difficulty }) => difficulty === "too_easy"),
    too_hard_streak: streak(answers, ({ difficulty }) => difficulty === "too_hard"),
    pain_streak: streak(answers, ({ pain }) => pain === "exercise"),
    avg_rpe: average(lastSets.map(({ rpe }) => rpe)),
    avg_rir: average(lastSets.map(({ rir }) => rir)),
    // The server counts one day less than it looks back
    sessions_in_variation_window: days.filter(
      (date) => daysBetween(date, today) < VARIATION_WINDOW_DAYS,
    ).length,
  };
}

/** One answer for all workouts of a day: the newest `feel` that counts, and pain in any of them. */
function answerOfDay(sessions: Session[], wasHeldTired: (at: string) => boolean): Answer {
  const feel = sessions
    .map(({ workout, done }) => {
      const isHard = workout.feel === "hard" && wasHeldTired(workout.startedAt);
      return saysNothing(done) && !isHard ? null : workout.feel;
    })
    .find((given) => given !== null);
  const hurtHere = sessions.some(({ done }) => done.pain !== null);
  const hurtSomewhere = sessions.some(({ workout }) => workout.pain);
  return {
    difficulty: feel ? DIFFICULTY[feel] : null,
    pain: hurtHere ? "exercise" : hurtSomewhere ? "session" : null,
  };
}

/** A lighter day says nothing about the full target, however it felt. */
const saysNothing = (done: DoneExercise): boolean => explainsHardDay(done.state) || wasLess(done);

/** A hard day on a muscle that is sore or hurts says nothing about the weight. */
function explainsHardDay(state: BodyState): boolean {
  switch (state) {
    case "sore":
    case "back":
    case "hurt":
    case "injury":
      return true;
    case "tired":
    case null:
      return false;
  }
}

/** How many answers in a row match, from the newest on. */
function streak(answers: Answer[], matches: (answer: Answer) => boolean): number {
  const end = answers.findIndex((answer) => !matches(answer));
  return end === -1 ? answers.length : end;
}

function average(values: (number | null)[]): number | null {
  const given = values.filter((value) => value !== null);
  return given.length === 0 ? null : given.reduce((sum, value) => sum + value, 0) / given.length;
}
