/** What the sync needs of a server. */
import type { ServerExercise } from "../core/match";
import type {
  CreatePresetSessionRequest,
  ExerciseHistoryResponse,
  LiftingExercisePayload,
  PresetSessionResponse,
  SaveWorkoutPlanPayload,
  UpdatePresetSessionRequest,
  UpdateWorkoutSessionFeedbackRequest,
  WorkoutPlanTemplate,
  WorkoutPreset,
  WorkoutPresetCreatePayload,
  WorkoutSessionFeedbackResponse,
} from "./serverTypes";

/**
 * A refusal is an `ApiError`. After any other error we got no answer, and the server may still have
 * done the work.
 */
export interface SyncServer {
  /** All pages. */
  exercises(): Promise<ServerExercise[]>;
  createExercise(p: LiftingExercisePayload, animationUri: string | null): Promise<ServerExercise>;
  /** All pages, only those of this user. */
  presets(): Promise<WorkoutPreset[]>;
  /**
   * `null` creates. SparkyFitness answers 403 for a preset that is gone, here and in
   * `removePreset`, and the caller gets a 404.
   */
  savePreset(serverId: string | null, body: WorkoutPresetCreatePayload): Promise<WorkoutPreset>;
  removePreset(serverId: string): Promise<void>;
  plans(): Promise<WorkoutPlanTemplate[]>;
  activePlans(today: string): Promise<WorkoutPlanTemplate[]>;
  /** `null` creates. */
  savePlan(
    serverId: string | null,
    body: SaveWorkoutPlanPayload,
    today: string,
  ): Promise<WorkoutPlanTemplate>;
  removePlan(serverId: string): Promise<void>;
  /** Kg of the last weigh-in on or before the day. Null without one. */
  weight(day: string): Promise<number | null>;
  createWorkout(body: CreatePresetSessionRequest): Promise<PresetSessionResponse>;
  getWorkout(id: string): Promise<PresetSessionResponse>;
  updateWorkout(id: string, body: UpdatePresetSessionRequest): Promise<PresetSessionResponse>;
  deleteWorkout(id: string): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  readFeedback(id: string): Promise<WorkoutSessionFeedbackResponse>;
  feedback(id: string, body: UpdateWorkoutSessionFeedbackRequest): Promise<void>;
  /** 100 on a page, newest first. */
  history(page: number): Promise<ExerciseHistoryResponse>;
}
