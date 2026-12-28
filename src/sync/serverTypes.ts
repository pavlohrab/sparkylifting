/**
 * What the sync sends to SparkyFitness and reads from it. A request has every field and refuses an
 * unknown one. An answer has only the fields that we read and keeps the others, because an edit has
 * to send them back.
 */
import { z } from "zod";
import type { ServerExercise } from "../core/match";

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/services/api/exerciseApi.ts
// Copyright and license: see LICENSE.
const parseJsonValue = (raw: unknown): unknown => {
  let value = raw;
  for (let i = 0; i < 3; i += 1) {
    if (typeof value !== "string" || value.trim().length === 0) {
      return value;
    }
    try {
      value = JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
};

const parseStringArrayValue = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return raw.flatMap(parseStringArrayValue);
  }
  if (typeof raw !== "string") {
    return [];
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return [];
  }

  const parsed = parseJsonValue(trimmed);
  if (Array.isArray(parsed)) {
    return parsed.flatMap(parseStringArrayValue);
  }
  if (typeof parsed === "string" && parsed !== trimmed) {
    return parseStringArrayValue(parsed);
  }
  if (trimmed === "[]") {
    return [];
  }
  return [trimmed];
};

const parseJsonArray = (raw: unknown): string[] => {
  const parsed = parseJsonValue(raw);
  if (Array.isArray(parsed)) {
    return parsed.flatMap(parseStringArrayValue);
  }
  return [];
};

const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);

export function toServerExercise(row: unknown): ServerExercise {
  const r = row as Record<string, unknown>;
  return {
    id: String(r.id),
    name: String(r.name),
    source: String(r.source ?? ""),
    source_id: textOrNull(r.source_id),
    category: textOrNull(r.category),
    modality: textOrNull(r.modality),
    health_activity_type: textOrNull(r.health_activity_type),
    equipment: parseJsonArray(r.equipment),
    primary_muscles: parseJsonArray(r.primary_muscles),
    secondary_muscles: parseJsonArray(r.secondary_muscles),
    instructions: parseJsonArray(r.instructions),
  };
}

// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/constants/exercise.ts
// Copyright and license: see LICENSE.
// Workout sources that support nested exercise editing after creation.
const EDITABLE_SOURCES = new Set(["manual", "sparky", "workout plan"]);

function normalizeSource(source: string | null | undefined): string | null {
  if (source == null) return null;
  return source.trim().toLowerCase();
}

export function canEditGroupedWorkout(source: string | null | undefined): boolean {
  const normalized = normalizeSource(source);
  if (normalized == null) {
    return true;
  }
  return EDITABLE_SOURCES.has(normalized);
}

// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/constants/exercise.ts
// Copyright and license: see LICENSE.
const modality = z.enum([
  "weight_reps",
  "reps_only",
  "bodyweight_reps",
  "weight_duration",
  "weight_distance",
  "duration",
  "duration_distance",
]);
const loadConvention = z.enum(["total", "per_hand", "per_side"]);

// From SparkyFitness v1.14.1 (cb7c3f260),
// SparkyFitnessMobile/src/lifting/api/createExercise.ts and src/services/api/exerciseApi.ts
// Copyright and license: see LICENSE.
export const liftingExercisePayloadSchema = z.strictObject({
  name: z.string(),
  category: z.string(),
  modality: modality.optional(),
  health_activity_type: z.string().optional(),
  load_convention: loadConvention.optional(),
  bodyweight_percentage: z.number().optional(),
  calories_per_hour: z.number().optional(),
  description: z.string().nullable(),
  equipment: z.array(z.string()).optional(),
  primary_muscles: z.array(z.string()).optional(),
  secondary_muscles: z.array(z.string()).optional(),
  instructions: z.array(z.string()).optional(),
  level: z.string().optional(),
  force: z.string().optional(),
  mechanic: z.string().optional(),
  images: z.array(z.string()).optional(),
  shared_with_public: z.boolean().optional(),
  /** Our catalog id. The server allows one exercise per user, source and id. */
  source_id: z.string(),
});
export type LiftingExercisePayload = z.infer<typeof liftingExercisePayloadSchema>;

// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/schemas/api/WorkoutPresets.api.zod.ts
// Copyright and license: see LICENSE.
const progressionMode = z.enum(["rep_goal", "fixed", "step_load", "manual", "double_progression"]);
const incrementType = z.enum(["weight", "reps"]);
const workoutFormat = z.enum(["standard", "interval", "tabata", "amrap", "emom", "for_time"]);

export const presetSetFields = {
  set_number: z.number().int().positive(),
  set_type: z.string().nullable().optional(),
  reps: z.number().nullable().optional(),
  weight: z.number().nullable().optional(),
  /** Seconds. */
  duration: z.number().int().nullable().optional(),
  /** Km. */
  distance: z.number().nullable().optional(),
  rest_time: z.number().nullable().optional(),
  notes: z.string().nullable().optional(),
};
const presetSetRequest = z.strictObject(presetSetFields);

/** What an edit has to send back besides the fields that we change. */
export const presetExerciseExtras = {
  image_url: z.string().nullable().optional(),
  equipment_brand: z.string().nullable().optional(),
  ramp_increment: z.number().nullable().optional(),
  failures_allowed: z.number().int().min(0).nullable().optional(),
  deload_percent: z.number().nullable().optional(),
  amrap_bonus_reps: z.number().int().positive().nullable().optional(),
  amrap_bonus_multiplier: z.number().gt(1).nullable().optional(),
  rep_step: z.number().int().positive().nullable().optional(),
  machine_id: z.uuid().nullable().optional(),
};

const presetExerciseRequest = z
  .strictObject({
    ...presetExerciseExtras,
    exercise_id: z.string().min(1),
    sort_order: z.number().int().min(0).optional(),
    superset_group: z.number().int().nullable().optional(),
    progression_mode: progressionMode.nullable().optional(),
    rep_goal: z.number().int().positive().nullable().optional(),
    increment_type: incrementType.nullable().optional(),
    increment_value: z.number().positive().nullable().optional(),
    rep_range_min: z.number().int().positive().nullable().optional(),
    sets: z.array(presetSetRequest).optional(),
  })
  .refine(
    (e) =>
      e.progression_mode !== "double_progression" ||
      ((e.rep_goal ?? 12) >= 2 && (e.rep_range_min ?? 1) < (e.rep_goal ?? 12)),
    { message: "The bottom of the reps must be below the top", path: ["rep_range_min"] },
  );

export const workoutPresetCreateRequestSchema = z.strictObject({
  name: z.string().min(1),
  description: z.string().nullable().optional(),
  is_public: z.boolean().optional(),
  workout_format: workoutFormat.optional(),
  time_cap_seconds: z.number().int().positive().nullable().optional(),
  exercises: z.array(presetExerciseRequest).max(100).optional(),
});
export type WorkoutPresetCreatePayload = z.infer<typeof workoutPresetCreateRequestSchema>;

const presetSet = z.looseObject({ id: z.number(), ...presetSetFields });

export const workoutPresetSchema = z.looseObject({
  id: z.number(),
  user_id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  is_public: z.boolean().nullable(),
  workout_format: workoutFormat,
  time_cap_seconds: z.number().int().nullable().optional(),
  exercises: z.array(
    z.looseObject({
      ...presetExerciseExtras,
      exercise_id: z.string(),
      sort_order: z.number().nullable().optional(),
      superset_group: z.number().int().nullable(),
      progression_mode: progressionMode.nullable().optional(),
      rep_goal: z.number().int().nullable().optional(),
      increment_type: incrementType.nullable().optional(),
      increment_value: z.number().nullable().optional(),
      rep_range_min: z.number().int().nullable().optional(),
      sets: z.array(presetSet),
    }),
  ),
});
export type WorkoutPreset = z.infer<typeof workoutPresetSchema>;

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/types/workoutPlans.ts
// Copyright and license: see LICENSE.
const scheduleType = z.enum(["weekly", "sequential"]);
const entryMode = z.enum(["prompt", "prefill"]);
/** A request may have either. The columns of the server are numbers, and so are its answers. */
const rowId = z.union([z.string(), z.number()]);

export const saveWorkoutPlanPayloadSchema = z.strictObject({
  plan_name: z.string(),
  description: z.string(),
  start_date: z.string(),
  end_date: z.string().nullable(),
  is_active: z.boolean(),
  schedule_type: scheduleType,
  entry_mode: entryMode,
  assignments: z.array(
    z.strictObject({
      /** Left out, a new row is made. */
      id: rowId.optional(),
      day_of_week: z.number().int().nullable(),
      session_index: z.number().int().nullable(),
      session_name: z.string().nullable(),
      sort_order: z.number().int(),
      workout_preset_id: rowId.optional(),
      exercise_id: z.string().optional(),
      sets: z.array(presetSetRequest),
    }),
  ),
});
export type SaveWorkoutPlanPayload = z.infer<typeof saveWorkoutPlanPayloadSchema>;

export const workoutPlanTemplateSchema = z.looseObject({
  id: z.number(),
  user_id: z.string(),
  plan_name: z.string(),
  description: z.string().nullable().optional(),
  start_date: z.string(),
  end_date: z.string().nullable().optional(),
  is_active: z.boolean(),
  schedule_type: scheduleType,
  entry_mode: entryMode.optional(),
  assignments: z
    .array(
      z.looseObject({
        id: z.number(),
        day_of_week: z.number().int().nullable(),
        session_index: z.number().int().nullable().optional(),
        session_name: z.string().nullable().optional(),
        sort_order: z.number().int().nullable(),
        workout_preset_id: z.number().nullable().optional(),
        exercise_id: z.string().nullable().optional(),
        sets: z.array(z.looseObject(presetSetFields)),
      }),
    )
    .optional(),
});
export type WorkoutPlanTemplate = z.infer<typeof workoutPlanTemplateSchema>;

// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/schemas/api/ExerciseEntries.api.zod.ts
// Copyright and license: see LICENSE.
const setSide = z.enum(["left", "right"]);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/);

const entrySetRequest = z.strictObject({
  id: rowId.nullable().optional(),
  set_number: z.number().int().positive(),
  set_type: z.string().nullable().optional(),
  reps: z.number().nullable().optional(),
  weight: z.number().nullable().optional(),
  duration: z.number().int().nullable().optional(),
  rest_time: z.number().nullable().optional(),
  notes: z.string().nullable().optional(),
  rpe: z.number().nullable().optional(),
  rir: z.number().min(0).max(10).nullable().optional(),
  side: setSide.nullable().optional(),
  completed_at: z.iso.datetime().nullable().optional(),
  started_at: z.iso.datetime().nullable().optional(),
  is_pr: z.boolean().optional(),
  distance: z.number().nullable().optional(),
});

const sessionExerciseRequest = z.strictObject({
  id: z.uuid().optional(),
  exercise_id: z.uuid().nullable(),
  sort_order: z.number().int().min(0).optional(),
  duration_minutes: z.number().min(0).optional(),
  calories_burned: z.number().min(0).optional(),
  notes: z.string().nullable().optional(),
  superset_group: z.number().int().nullable().optional(),
  progression_mode: progressionMode.nullable().optional(),
  rep_goal: z.number().int().positive().nullable().optional(),
  increment_type: incrementType.nullable().optional(),
  increment_value: z.number().positive().nullable().optional(),
  equipment_brand: z.string().nullable().optional(),
  sets: z.array(entrySetRequest).max(200).optional(),
  entry_time: time.nullish(),
  workout_plan_assignment_id: rowId.nullable().optional(),
});

const activityDetailRequest = z.strictObject({
  id: z.string().optional(),
  provider_name: z.string().optional(),
  detail_type: z.string().optional(),
  detail_data: z.unknown().optional(),
});

const sessionFields = {
  description: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  location: z.string().max(255).nullable().optional(),
  finished_at: z.iso.datetime().nullable().optional(),
  activity_details: z.array(activityDetailRequest).max(100).optional(),
};

export const createPresetSessionRequestSchema = z
  .strictObject({
    ...sessionFields,
    /** Made by us. A second create with it gives the stored workout. */
    id: z.uuid().optional(),
    workout_preset_id: z.number().int().nullable().optional(),
    entry_date: day,
    name: z.string().nullable().optional(),
    source: z.string().optional(),
    exercises: z.array(sessionExerciseRequest).max(100).optional(),
    workoutPlanAssignmentId: rowId.nullable().optional(),
  })
  .refine((w) => w.workout_preset_id != null || !!w.name?.trim(), {
    message: "A workout without a preset needs a name",
    path: ["name"],
  })
  .refine((w) => (w.exercises ? w.exercises.length > 0 : w.workout_preset_id != null), {
    message: "A workout needs an exercise",
    path: ["exercises"],
  });
export type CreatePresetSessionRequest = z.infer<typeof createPresetSessionRequestSchema>;

export const updatePresetSessionRequestSchema = z.strictObject({
  ...sessionFields,
  name: z.string().min(1).optional(),
  entry_date: day.optional(),
  exercises: z.array(sessionExerciseRequest).min(1).max(100).optional(),
  /** The one that we saw last. Another one is a 409. */
  revision: z.number().int().positive().optional(),
});
export type UpdatePresetSessionRequest = z.infer<typeof updatePresetSessionRequestSchema>;

const entrySet = z.looseObject({
  id: z.number(),
  set_number: z.number(),
  set_type: z.string().nullable(),
  reps: z.number().nullable(),
  weight: z.number().nullable(),
  duration: z.number().int().nullable(),
  distance: z.number().nullable().optional(),
  rest_time: z.number().nullable(),
  rpe: z.number().nullable(),
  rir: z.number().nullable().optional(),
  completed_at: z.string().nullable(),
  started_at: z.string().nullable().optional(),
});

const entryFields = {
  id: z.string(),
  /** `null` when the exercise was deleted. */
  exercise_id: z.string().nullable(),
  duration_minutes: z.number(),
  superset_group: z.number().int().nullable(),
  sets: z.array(entrySet),
  exercise_snapshot: z.looseObject({ name: z.string() }).nullable(),
};

export const presetSessionResponseSchema = z.looseObject({
  type: z.literal("preset"),
  id: z.string(),
  entry_date: z.string().nullable(),
  workout_preset_id: z.number().int().nullable(),
  name: z.string(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  location: z.string().nullable().optional(),
  source: z.string(),
  created_at: z.string().nullable().optional(),
  status: z.enum(["planned", "in_progress", "partial", "completed"]),
  finished_at: z.string().nullable().optional(),
  revision: z.number().int().optional(),
  total_duration_minutes: z.number(),
  exercises: z.array(z.looseObject(entryFields)),
});
export type PresetSessionResponse = z.infer<typeof presetSessionResponseSchema>;

const individualSessionResponseSchema = z.looseObject({
  ...entryFields,
  type: z.literal("individual"),
  name: z.string().nullable(),
  entry_date: z.string().nullable(),
  source: z.string().nullable(),
  created_at: z.string().nullable().optional(),
});

export const exerciseSessionResponseSchema = z.discriminatedUnion("type", [
  individualSessionResponseSchema,
  presetSessionResponseSchema,
]);
export type ExerciseSessionResponse = z.infer<typeof exerciseSessionResponseSchema>;

export const exerciseHistoryResponseSchema = z.looseObject({
  sessions: z.array(exerciseSessionResponseSchema),
  pagination: z.looseObject({
    page: z.number(),
    pageSize: z.number(),
    totalCount: z.number(),
    hasMore: z.boolean(),
  }),
});
export type ExerciseHistoryResponse = z.infer<typeof exerciseHistoryResponseSchema>;

// From SparkyFitness v1.14.1 (cb7c3f260), shared/src/schemas/api/WorkoutCoaching.api.zod.ts
// Copyright and license: see LICENSE.
const difficulty = z.enum(["too_easy", "just_right", "too_hard"]);
const feedbackFields = {
  difficulty: difficulty.nullable(),
  pain: z.boolean(),
  pain_note: z.string().nullable().optional(),
};

export const updateWorkoutSessionFeedbackRequestSchema = z.strictObject({
  session: z.strictObject(feedbackFields).nullable(),
  exercises: z
    .array(z.strictObject({ exercise_entry_id: z.uuid(), ...feedbackFields }))
    .max(100)
    .optional(),
});
export type UpdateWorkoutSessionFeedbackRequest = z.infer<
  typeof updateWorkoutSessionFeedbackRequestSchema
>;

export const workoutSessionFeedbackResponseSchema = z.looseObject({
  exercise_preset_entry_id: z.string(),
  session: z.looseObject(feedbackFields).nullable(),
  exercises: z.array(z.looseObject({ exercise_entry_id: z.string(), ...feedbackFields })),
});
export type WorkoutSessionFeedbackResponse = z.infer<typeof workoutSessionFeedbackResponseSchema>;
