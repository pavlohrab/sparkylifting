// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/schemas/api/ExerciseEntries.api.zod.ts
// Copyright and license: see LICENSE. Changes: one type of the file, written out without its schema.
export type ExerciseRecentSessionSet = {
  setNumber: number;
  setType: string | null;
  weight: number | null;
  reps: number | null;
  // Integer SECONDS. Optional: pre-modality servers omit it.
  duration?: number | null;
  // Km. Optional: pre-distance servers omit it.
  distance?: number | null;
};

// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/schemas/database/WorkoutFeedback.zod.ts
// Copyright and license: see LICENSE. Changes: one type of the file, written out without its schema.
export type WorkoutFeedbackDifficulty = 'too_easy' | 'just_right' | 'too_hard';

// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/schemas/api/WorkoutCoaching.api.zod.ts
// Copyright and license: see LICENSE. Changes: one type of the file, written out without its schema.
/**
 * What happened recently for one exercise, from the user's own log. The
 * rules that turn this into an adjustment live in
 * `utils/adaptiveCoaching.ts`.
 */
export type ExerciseCoachingSignal = {
  exercise_id: string;
  last_performed_date: string;
  days_since_last_performed: number | null;
  /** Exercise-level answer, else the session's. */
  last_difficulty: WorkoutFeedbackDifficulty | null;
  /**
   * `exercise` — pain was felt in this exercise. `session` — pain was
   * reported for the session without naming exercises.
   */
  last_pain: 'exercise' | 'session' | null;
  too_easy_streak: number;
  too_hard_streak: number;
  pain_streak: number;
  /** Working-set averages from the last session, when logged. */
  avg_rpe: number | null;
  avg_rir: number | null;
  /** Distinct days it was done in the variation window. */
  sessions_in_variation_window: number;
};

// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/schemas/api/WorkoutPresets.api.zod.ts
// Copyright and license: see LICENSE. Changes: one type of the file, written out without its schema.
export type WorkoutFormat =
  'standard' | 'interval' | 'tabata' | 'amrap' | 'emom' | 'for_time';
