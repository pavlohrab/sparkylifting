import { ApiError } from "../src/sync/http";
import type { CreatePresetSessionRequest, SaveWorkoutPlanPayload } from "../src/sync/serverTypes";
import { fakeServer } from "./helpers/fakeServer";

const workout: CreatePresetSessionRequest = {
  id: "00000000-0000-4000-8000-00000000000a",
  entry_date: "2026-01-05",
  name: "Push",
  source: "manual",
  exercises: [],
};

test("a lost answer leaves the workout on the server", async () => {
  const server = fakeServer();
  server.loseNext("createWorkout");
  const error = await server.createWorkout(workout).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(ApiError);
  expect(server.data.workouts).toHaveLength(1);
});

test("a refusal leaves nothing", async () => {
  const server = fakeServer();
  server.failNext("createWorkout", 429);
  await expect(server.createWorkout(workout)).rejects.toMatchObject({ statusCode: 429 });
  expect(server.data.workouts).toHaveLength(0);
});

test("the same id twice gives one workout", async () => {
  const server = fakeServer();
  const first = await server.createWorkout(workout);
  expect(await server.createWorkout({ ...workout, name: "Pull" })).toEqual(first);
  expect(server.data.workouts).toHaveLength(1);
  expect(server.requests).toEqual(["createWorkout", "createWorkout"]);
});

test("a plan and its days get numbers as ids", async () => {
  const server = fakeServer();
  const day = { day_of_week: null, session_name: "Push", workout_preset_id: "3", sets: [] };
  const body: SaveWorkoutPlanPayload = {
    plan_name: "SparkyLifting",
    description: "",
    start_date: "2026-01-05",
    end_date: null,
    is_active: true,
    schedule_type: "sequential",
    entry_mode: "prompt",
    assignments: [{ ...day, session_index: 1, sort_order: 0 }],
  };
  const made = await server.savePlan(null, body, "2026-01-05");
  expect(made).toMatchObject({ id: 1, assignments: [{ id: 1, workout_preset_id: 3 }] });
  await server.savePlan("1", { ...body, is_active: false }, "2026-01-05");
  expect(await server.plans()).toMatchObject([{ id: 1, is_active: false }]);
});
