/**
 * The guessed weight of a first time, in the running workout. It isn't saved on a set: a set still
 * has it while nothing of the exercise is ticked with a weight and nobody typed that weight.
 */
import type { LiveSession, LiveSet } from "./running";
import type { TargetView } from "./targetTypes";

/**
 * The ids of the open sets that still show the guess. Each card is judged by its own working sets,
 * also when the exercise is in the workout twice.
 */
export function guessedIds(s: LiveSession, key: string, target: TargetView | undefined): string[] {
  const guess = target?.first ? target.sets[0]?.kg : 0;
  if (!guess) return [];
  return s.exercises
    .filter((e) => e.key === key)
    .flatMap(({ sets }) => {
      const working = sets.filter(({ warmup }) => !warmup);
      // A tick without a weight says nothing about the guess
      if (working.some(({ kg, completedAt }) => completedAt !== null && kg > 0)) return [];
      // The same number from a set that it was typed into is the person's own
      if (working.some(({ kg, kgTyped }) => kgTyped && kg === guess)) return [];
      return working.filter(({ kg }) => kg === guess).map(({ id }) => id);
    });
}

/** Without the guesses, so that a weight nobody lifted never counts as one that hurt. */
export function withoutGuess(
  s: LiveSession,
  key: string,
  target: TargetView | undefined,
): LiveSession {
  const ids = guessedIds(s, key, target);
  if (ids.length === 0) return s;
  const empty = (set: LiveSet) => (ids.includes(set.id) ? { ...set, kg: 0 } : set);
  return { ...s, exercises: s.exercises.map((e) => ({ ...e, sets: e.sets.map(empty) })) };
}
