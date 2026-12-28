/**
 * The `SyncServer` of the person's SparkyFitness. Every answer is read through its schema, and a
 * list is all of its pages or an error, so a row is never taken as gone because it was not read.
 */
import { z } from "zod";

import type { ServerExercise } from "../core/match";
import { createExercise } from "./createExercise";
import { ApiError, NoAnswerError, request, savedServer, type Server } from "./http";
import {
  exerciseHistoryResponseSchema,
  presetSessionResponseSchema,
  toServerExercise,
  workoutPlanTemplateSchema,
  workoutPresetSchema,
  workoutSessionFeedbackResponseSchema,
  type WorkoutPlanTemplate,
  type WorkoutPreset,
} from "./serverTypes";
import type { SyncServer } from "./syncTypes";

/** `request`, always to the one server of a `SyncServer`. */
type Ask = <T>(path: string, options?: Parameters<typeof request>[1]) => Promise<T>;

const PAGE_SIZE = 100;
const PRESETS = "/api/workout-presets";
const PLANS = "/api/workout-plan-templates";
const WORKOUTS = "/api/exercise-preset-entries";

const exercisePageSchema = z.looseObject({
  exercises: z.array(z.looseObject({ id: z.string(), name: z.string() })),
  pagination: z.looseObject({ hasMore: z.boolean(), totalCount: z.number() }),
});

/** Only the owner is read of every row. The rows of other people don't have to fit. */
const presetPageSchema = z.looseObject({
  presets: z.array(z.looseObject({ id: z.number(), user_id: z.string() })),
  total: z.number(),
});

const checkInSchema = z.looseObject({ weight: z.coerce.number().nullish() }).nullable();

/** The server answers 403, and not 404, for a preset that isn't there. */
const NOT_YOUR_PRESET = /permission to (update|delete) this workout preset/;

async function onPreset<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    if (e instanceof ApiError && e.statusCode === 403 && NOT_YOUR_PRESET.test(e.body)) {
      throw new ApiError(404, e.body);
    }
    throw e;
  }
}

/**
 * The server cuts a list into pages anew for every request. When a row was added or removed in
 * between, or two rows of one name changed places, a row can be on no page. The next run reads again.
 */
function pagesOfOneList() {
  const ids = new Set<string | number>();
  let total: number | undefined;
  return (rows: { id: string | number }[], count: number): number => {
    total ??= count;
    for (const { id } of rows) {
      if (ids.has(id)) throw new Error("The list changed while it was read");
      ids.add(id);
    }
    if (count !== total) throw new Error("The list changed while it was read");
    return ids.size;
  };
}

async function exercises(ask: Ask): Promise<ServerExercise[]> {
  const all: ServerExercise[] = [];
  const addPage = pagesOfOneList();
  for (let page = 1; ; page += 1) {
    const { exercises: rows, pagination } = exercisePageSchema.parse(
      await ask(`/api/v2/exercises/search?page=${page}&pageSize=${PAGE_SIZE}`),
    );
    addPage(rows, pagination.totalCount);
    all.push(...rows.map(toServerExercise));
    if (!pagination.hasMore) return all;
    if (rows.length === 0) throw new Error("A page of the exercises is missing");
  }
}

/** `total` counts every preset that the account can see, also those of other people. */
async function presets(ask: Ask, account: string): Promise<WorkoutPreset[]> {
  const own: WorkoutPreset[] = [];
  const addPage = pagesOfOneList();
  for (let page = 1; ; page += 1) {
    const answer = presetPageSchema.parse(await ask(`${PRESETS}?page=${page}&limit=${PAGE_SIZE}`));
    const seen = addPage(answer.presets, answer.total);
    const mine = answer.presets.filter((p) => p.user_id === account);
    own.push(...mine.map((p) => workoutPresetSchema.parse(p)));
    if (seen >= answer.total) return own;
    if (answer.presets.length === 0) throw new Error("A page of the presets is missing");
  }
}

const planList = (answer: unknown): WorkoutPlanTemplate[] =>
  z.array(workoutPlanTemplateSchema).parse(answer);

const workoutOf = (answer: unknown) => presetSessionResponseSchema.parse(answer);

const feedbackPath = (id: string) => `/api/v2/workout-coaching/sessions/${id}/feedback`;

/** As no answer, so a run that gets it ends and tries nothing more. */
export const connectionChanged = () => new NoAnswerError("The connection changed");

/**
 * Of the server that is saved when this is made, for as long as it lives. Once another one or none
 * is saved, every request fails, so a list of several pages never comes from two servers.
 */
export function realServer(account: string): SyncServer {
  const first = savedServer();
  async function own(): Promise<Server> {
    const [mine, now] = await Promise.all([first, savedServer()]);
    if (!mine || now?.address !== mine.address || now.key !== mine.key) {
      throw connectionChanged();
    }
    return mine;
  }
  const ask: Ask = async (path, options) => request(path, { ...options, server: await own() });
  return {
    exercises: () => exercises(ask),
    createExercise: async (payload, animationUri) =>
      createExercise(payload, animationUri, await own()),
    presets: () => presets(ask, account),
    savePreset: async (serverId, body) =>
      workoutPresetSchema.parse(
        await onPreset(
          serverId === null
            ? ask(PRESETS, { method: "POST", body })
            : ask(`${PRESETS}/${serverId}`, { method: "PUT", body }),
        ),
      ),
    removePreset: async (serverId) => {
      await onPreset(ask(`${PRESETS}/${serverId}`, { method: "DELETE" }));
    },
    plans: async () => planList(await ask(PLANS)),
    activePlans: async (today) => {
      const answer = await ask<unknown>(`${PLANS}/active/${today}`);
      if (answer === null) return [];
      return planList(Array.isArray(answer) ? answer : [answer]);
    },
    savePlan: async (serverId, body, today) => {
      const sent = { ...body, currentClientDate: today };
      return workoutPlanTemplateSchema.parse(
        serverId === null
          ? await ask(PLANS, { method: "POST", body: sent })
          : await ask(`${PLANS}/${serverId}`, { method: "PUT", body: sent }),
      );
    },
    removePlan: async (serverId) => {
      await ask(`${PLANS}/${serverId}`, { method: "DELETE" });
    },
    weight: async (day) => {
      const answer = await ask(`/api/measurements/check-in/latest-on-or-before-date?date=${day}`);
      return checkInSchema.parse(answer)?.weight || null;
    },
    createWorkout: async (body) => workoutOf(await ask(`${WORKOUTS}/`, { method: "POST", body })),
    getWorkout: async (id) => workoutOf(await ask(`${WORKOUTS}/${id}`)),
    updateWorkout: async (id, body) =>
      workoutOf(await ask(`${WORKOUTS}/${id}`, { method: "PUT", body })),
    deleteWorkout: async (id) => {
      await ask(`${WORKOUTS}/${id}`, { method: "DELETE" });
    },
    deleteEntry: async (id) => {
      await ask(`/api/exercise-entries/${id}`, { method: "DELETE" });
    },
    readFeedback: async (id) =>
      workoutSessionFeedbackResponseSchema.parse(await ask(feedbackPath(id))),
    feedback: async (id, body) => {
      await ask(feedbackPath(id), { method: "PUT", body });
    },
    history: async (page) =>
      exerciseHistoryResponseSchema.parse(
        await ask(`/api/v2/exercise-entries/history?page=${page}&pageSize=${PAGE_SIZE}`),
      ),
  };
}
