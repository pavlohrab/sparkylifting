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
import { daysBetween } from "./body";
import type { BodyState } from "./bodyState";
import { wasLess } from "./painCap";
import type { LiftDay } from "./painCap";
import type { ProgramDone } from "./programs";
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
function newestFirst(a: WorkoutRecord, b: WorkoutRecord): number {
  return (
    daysBetween(a.date, b.date) ||
    // As a number, because the same ISO time can be written in more than one way
    Date.parse(b.finishedAt) - Date.parse(a.finishedAt) ||
    (a.id < b.id ? 1 : -1)
  );
}

/**
 * The sets of the last times, the newest first. With a `routineId` only those of that routine,
 * or all when it has none yet. A day that was made lighter is left out, because the next full target
 * would start from it. It counts only when there is no other.
 */
export function pastSets(
  all: WorkoutRecord[],
  key: string,
  routineId: string | null,
): ExerciseRecentSessionSet[][] {
  const withSets = sessionsOf(all, key)
    .map(({ workout, done }) => ({
      routineId: workout.routineId,
      less: wasLess(done),
      sets: setsWithValues(done.sets),
    }))
    .filter(({ sets }) => sets.length > 0);
  const atFull = withSets.filter(({ less }) => !less);
  const past = atFull.length > 0 ? atFull : withSets;
  const ofRoutine = past.filter((session) => routineId !== null && session.routineId === routineId);
  return (ofRoutine.length > 0 ? ofRoutine : past)
    .slice(0, PROGRESSION_HISTORY_SESSIONS)
    .map(({ sets }) => sets);
}

/**
 * The sets that `replay` counts, in the order of `history`. The weight of a program waits while the
 * exercise hurts, while the body makes it lighter, and on the way back after a long break. When it
 * was too hard twice in a row, the sets that are missing count as missed.
 */
export const programSets = (history: LiftDay[]): ProgramDone[][] =>
  history
    .filter((day) => day.pain === null && !wasLess(day) && !isBad(day.state))
    .map((day) => (wasHardAgain(history, day) ? [...day.sets, ...missingSets(day)] : day.sets));

const missingSets = ({ asked, sets }: LiftDay): ProgramDone[] =>
  (asked ?? [])
    .slice(sets.length)
    .map(({ kg }) => ({ kg, reps: 0, seconds: null, warmup: false, missing: true }));

function wasHardAgain(history: LiftDay[], day: LiftDay): boolean {
  const before = history.findLast(({ date }) => date < day.date);
  return wasTooHard(day) && before !== undefined && wasTooHard(before);
}

/** Too hard because of the weight and not of the body. */
const wasTooHard = (day: LiftDay): boolean =>
  day.hard && day.pain === null && !explainsHardDay(day.state) && !wasLess(day);

const isBad = (state: BodyState): boolean =>
  state === "injury" || state === "hurt" || state === "back";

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

/** How the exercise went in the last 28 days, or `null` when it wasn't done. */
export function signal(
  all: WorkoutRecord[],
  key: string,
  today: string,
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
  const answers = days.slice(0, STREAK_DAYS).map((date) => answerOfDay(sessionsOn(date)));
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
function answerOfDay(sessions: Session[]): Answer {
  const feel = sessions
    .map(({ workout, done }) => (saysNothing(done) ? null : workout.feel))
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
