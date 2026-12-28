import { ApiError } from "../src/sync/http";
import type { CreatePresetSessionRequest, SaveWorkoutPlanPayload } from "../src/sync/serverTypes";
import { allowMadeUpIds, fakeServer } from "./helpers/fakeServer";

allowMadeUpIds();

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

test("a removed preset takes its plan days along, and a workout forgets it", async () => {
  const server = fakeServer();
  const preset = await server.savePreset(null, { name: "Push", exercises: [] });
  const planDay = { day_of_week: null, session_name: "Push", sort_order: 0, sets: [] };
  const body: SaveWorkoutPlanPayload = {
    ...{ plan_name: "SparkyLifting", description: "", start_date: "2026-01-05" },
    ...{ end_date: null, is_active: true, schedule_type: "sequential", entry_mode: "prompt" },
    assignments: [{ ...planDay, session_index: 1, workout_preset_id: String(preset.id) }],
  };
  const plan = await server.savePlan(null, body, "2026-01-05");
  await server.createWorkout({ ...workout, workout_preset_id: preset.id });

  await server.removePreset(String(preset.id));
  expect(server.data.plans[0]!.assignments).toEqual([]);
  expect(server.data.workouts[0]).toMatchObject({ workout_preset_id: null });

  // A day that the server no longer has is not made again by an update
  const saved = await server.savePreset(null, { name: "Pull", exercises: [] });
  const kept = {
    ...body.assignments[0]!,
    id: String(plan.assignments![0]!.id),
    workout_preset_id: String(saved.id),
  };
  await server.savePlan(String(plan.id), { ...body, assignments: [kept] }, "2026-01-05");
  expect(server.data.plans[0]!.assignments).toEqual([]);
});

test("the history has the newer of two workouts of one day first", async () => {
  const server = fakeServer();
  const later = "00000000-0000-4000-8000-00000000000b";
  await server.createWorkout(workout);
  await server.createWorkout({ ...workout, id: later });
  expect((await server.history(1)).sessions.map((s) => s.id)).toEqual([later, workout.id]);
});
