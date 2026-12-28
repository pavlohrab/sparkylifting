/** A made-up SparkyFitness in memory, with only the rules that the sync relies on. */
import type { ServerExercise } from "../../src/core/match";
import { ApiError, NoAnswerError } from "../../src/sync/http";
import { canEditGroupedWorkout, toServerExercise } from "../../src/sync/serverTypes";
import type {
  CreatePresetSessionRequest,
  ExerciseSessionResponse,
  PresetSessionResponse,
  UpdateWorkoutSessionFeedbackRequest,
  WorkoutPlanTemplate,
  WorkoutPreset,
} from "../../src/sync/serverTypes";
import type { SyncServer } from "../../src/sync/syncTypes";

const USER = "user";
const PAGE_SIZE = 100;

type Data = {
  exercises: ServerExercise[];
  presets: WorkoutPreset[];
  plans: WorkoutPlanTemplate[];
  workouts: ExerciseSessionResponse[];
  feedback: Record<string, UpdateWorkoutSessionFeedbackRequest>;
  /** Kg of the last weigh-in. */
  weight?: number;
};

type SentExercise = NonNullable<CreatePresetSessionRequest["exercises"]>[number];

const refuse = (status: number): never => {
  throw new ApiError(status, "");
};

let isKnownChecked = true;
/** For the tests of one part, which link ids that the server doesn't list. */
export const allowMadeUpIds = () => void (isKnownChecked = false);

/** The database refuses a row that names one that isn't there, or that has a taken id. */
const check = (holds: boolean, status: number, body = "") => {
  if (isKnownChecked && !holds) throw new ApiError(status, body);
};

/** The item with this id, or a 404. */
function indexOf(items: { id: string | number }[], id: string): number {
  const index = items.findIndex((item) => String(item.id) === id);
  return index < 0 ? refuse(404) : index;
}

export function fakeServer(start: Partial<Omit<Data, "feedback">> = {}) {
  const data: Data = {
    exercises: [],
    presets: [],
    plans: [],
    workouts: [],
    ...structuredClone(start),
    feedback: {},
  };
  const requests: string[] = [];
  const lost = new Set<keyof SyncServer>();
  const failing = new Map<keyof SyncServer, number>();
  let presetIds = Math.max(0, ...data.presets.map((p) => p.id));
  let planIds = Math.max(0, ...data.plans.map((p) => p.id));
  let dayIds = Math.max(0, ...data.plans.flatMap((p) => (p.assignments ?? []).map((a) => a.id)));
  let setIds = 0;
  let uuids = 0;
  // The server's ids of exercises, workouts and entries are UUIDs, and the requests check that
  const uuid = () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`;

  /** Every call goes through here, so that each can be lost or refused. */
  async function call<T>(name: keyof SyncServer, work: () => T): Promise<T> {
    requests.push(name);
    const status = failing.get(name);
    if (failing.delete(name)) refuse(status!);
    // A copy, so that nobody changes the server through an answer
    const answer = structuredClone(work());
    if (lost.delete(name)) throw new NoAnswerError("No answer");
    return answer;
  }

  const exerciseOf = (id: string | null | undefined) => data.exercises.find((x) => x.id === id);
  const hasPreset = (id: string | number) => data.presets.some((p) => p.id === Number(id));
  /** The time of a new workout, which orders the history of one day. */
  let made = 0;
  const createdAt = () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++made)).toISOString();

  const toEntry = (e: SentExercise): PresetSessionResponse["exercises"][number] => {
    const known = exerciseOf(e.exercise_id);
    check(known !== undefined, 404, '{"error":"Exercise not found."}');
    return {
      id: e.id ?? uuid(),
      exercise_id: e.exercise_id,
      duration_minutes: e.duration_minutes ?? 0,
      ...(e.entry_time == null ? {} : { entry_time: e.entry_time }),
      superset_group: e.superset_group ?? null,
      // SparkyFitness has these two in its answers as well.
      ...(e.notes === undefined ? {} : { notes: e.notes }),
      ...(e.calories_burned === undefined ? {} : { calories_burned: e.calories_burned }),
      sets: (e.sets ?? []).map((s) => ({
        ...s,
        id: ++setIds,
        set_type: s.set_type ?? null,
        reps: s.reps ?? null,
        weight: s.weight ?? null,
        duration: s.duration ?? null,
        rest_time: s.rest_time ?? null,
        rpe: s.rpe ?? null,
        completed_at: s.completed_at ?? null,
      })),
      exercise_snapshot: known ? { ...known } : null,
    };
  };

  const minutes = (entries: PresetSessionResponse["exercises"]) =>
    entries.reduce((sum, e) => sum + e.duration_minutes, 0);

  const workoutAt = (id: string): [number, PresetSessionResponse] => {
    const index = indexOf(data.workouts, id);
    const workout = data.workouts[index]!;
    return workout.type === "preset" ? [index, workout] : refuse(404);
  };

  const server: SyncServer = {
    exercises: () => call("exercises", () => data.exercises),
    weight: () => call("weight", () => data.weight ?? null),
    createExercise: (p) =>
      call("createExercise", () => {
        if (data.exercises.some((e) => e.source_id === p.source_id)) refuse(409);
        const made = toServerExercise({ ...p, id: uuid(), source: "sparkylifting" });
        data.exercises.push(made);
        return made;
      }),
    presets: () => call("presets", () => data.presets.filter((p) => p.user_id === USER)),
    savePreset: (serverId, body) =>
      call("savePreset", () => {
        const index = serverId === null ? data.presets.length : indexOf(data.presets, serverId);
        const before = data.presets[index];
        check(
          (body.exercises ?? []).every((e) => exerciseOf(e.exercise_id)),
          500,
        );
        const preset: WorkoutPreset = {
          ...body,
          id: before?.id ?? ++presetIds,
          user_id: USER,
          description: body.description ?? null,
          is_public: body.is_public ?? false,
          workout_format: body.workout_format ?? "standard",
          exercises: (body.exercises ?? []).map((e) => ({
            ...e,
            superset_group: e.superset_group ?? null,
            sets: (e.sets ?? []).map((s) => ({ ...s, id: ++setIds })),
          })),
        };
        data.presets[index] = preset;
        return preset;
      }),
    removePreset: (serverId) =>
      call("removePreset", () => {
        const [gone] = data.presets.splice(indexOf(data.presets, serverId), 1);
        // As the database does: the days of a plan go with it, and a workout forgets it
        for (const plan of data.plans) {
          plan.assignments = plan.assignments?.filter((a) => a.workout_preset_id !== gone!.id);
        }
        for (const w of data.workouts) {
          if (w.type === "preset" && w.workout_preset_id === gone!.id) w.workout_preset_id = null;
        }
      }),
    plans: () => call("plans", () => data.plans),
    activePlans: (today) =>
      call("activePlans", () =>
        data.plans.filter(
          (p) => p.is_active && p.start_date <= today && (!p.end_date || p.end_date >= today),
        ),
      ),
    savePlan: (serverId, body) =>
      call("savePlan", () => {
        const index = serverId === null ? data.plans.length : indexOf(data.plans, serverId);
        for (const a of body.assignments) {
          const id = a.workout_preset_id;
          check(id == null ? a.exercise_id != null : hasPreset(id), 500);
        }
        // A new plan gets new ids, and an update of a day that isn't there changes nothing
        const days = new Set(data.plans[index]?.assignments?.map((a) => a.id));
        const kept =
          serverId === null
            ? body.assignments.map((a) => ({ ...a, id: undefined }))
            : body.assignments.filter((a) => a.id === undefined || days.has(Number(a.id)));
        const plan: WorkoutPlanTemplate = {
          ...body,
          id: data.plans[index]?.id ?? ++planIds,
          user_id: USER,
          assignments: kept.map((a) => ({
            ...a,
            id: Number(a.id ?? ++dayIds),
            workout_preset_id: a.workout_preset_id == null ? null : Number(a.workout_preset_id),
          })),
        };
        data.plans[index] = plan;
        return plan;
      }),
    removePlan: (serverId) =>
      call("removePlan", () => {
        data.plans.splice(indexOf(data.plans, serverId), 1);
      }),
    createWorkout: (body) =>
      call("createWorkout", () => {
        const stored = data.workouts.find((w) => w.id === body.id);
        if (stored?.type === "preset") return stored;
        const presetId = body.workout_preset_id ?? null;
        if (presetId !== null) indexOf(data.presets, String(presetId));
        const exercises = (body.exercises ?? []).map(toEntry);
        const entries = data.workouts.flatMap((w) => (w.type === "preset" ? w.exercises : [w]));
        check(!exercises.some((e) => entries.some((other) => other.id === e.id)), 409);
        const workout: PresetSessionResponse = {
          type: "preset",
          id: body.id ?? uuid(),
          entry_date: body.entry_date,
          workout_preset_id: presetId,
          name: body.name ?? "",
          description: body.description ?? null,
          notes: body.notes ?? null,
          source: body.source ?? "manual",
          status: body.finished_at ? "completed" : "in_progress",
          finished_at: body.finished_at ?? null,
          revision: 1,
          ...(body.activity_details ? { activity_details: body.activity_details } : {}),
          created_at: createdAt(),
          total_duration_minutes: minutes(exercises),
          exercises,
        };
        data.workouts.push(workout);
        return workout;
      }),
    getWorkout: (id) => call("getWorkout", () => workoutAt(id)[1]),
    updateWorkout: (id, body) =>
      call("updateWorkout", () => {
        const [index, before] = workoutAt(id);
        const { revision, exercises: sent, ...fields } = body;
        if (revision !== undefined && revision !== before.revision) refuse(409);
        // As on the server, the sets of an import such as Hevy's stay as they are
        if (sent && !canEditGroupedWorkout(before.source)) refuse(409);
        const exercises = sent ? sent.map(toEntry) : before.exercises;
        const workout: PresetSessionResponse = {
          ...before,
          ...fields,
          status: (fields.finished_at ?? before.finished_at) ? "completed" : before.status,
          revision: (before.revision ?? 0) + 1,
          total_duration_minutes: minutes(exercises),
          exercises,
        };
        data.workouts[index] = workout;
        return workout;
      }),
    deleteWorkout: (id) =>
      call("deleteWorkout", () => {
        data.workouts.splice(workoutAt(id)[0], 1);
        delete data.feedback[id];
      }),
    deleteEntry: (id) =>
      call("deleteEntry", () => {
        const single = data.workouts.findIndex((w) => w.type === "individual" && w.id === id);
        if (single >= 0) {
          data.workouts.splice(single, 1);
          return;
        }
        for (const workout of data.workouts) {
          if (workout.type !== "preset") continue;
          const index = workout.exercises.findIndex((e) => e.id === id);
          if (index >= 0) {
            workout.exercises.splice(index, 1);
            return;
          }
        }
        refuse(404);
      }),
    readFeedback: (id) =>
      call("readFeedback", () => {
        workoutAt(id);
        const { session, exercises = [] } = data.feedback[id] ?? { session: null };
        return { exercise_preset_entry_id: id, session, exercises };
      }),
    feedback: (id, body) =>
      call("feedback", () => {
        workoutAt(id);
        data.feedback[id] = structuredClone(body);
      }),
    history: (page) =>
      call("history", () => {
        const when = (w: ExerciseSessionResponse) => `${w.entry_date} ${w.created_at ?? ""}`;
        const newest = [...data.workouts].sort((a, b) => when(b).localeCompare(when(a)));
        return {
          sessions: newest.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
          pagination: {
            page,
            pageSize: PAGE_SIZE,
            totalCount: newest.length,
            hasMore: page * PAGE_SIZE < newest.length,
          },
        };
      }),
  };

  return {
    ...server,
    data,
    requests,
    /** Does the work and then throws like a broken connection. */
    loseNext: (method: keyof SyncServer) => void lost.add(method),
    /** Does nothing and throws an `ApiError`. */
    failNext: (method: keyof SyncServer, status: number) => void failing.set(method, status),
  };
}
