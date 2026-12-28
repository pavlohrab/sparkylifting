/** The real server, with `request` mocked. Every answer here is made up. */
import { createExercise } from "../src/sync/createExercise";
import { ApiError, NoAnswerError } from "../src/sync/http";
import { realServer } from "../src/sync/server";
import { secrets } from "./helpers/secureStore";

jest.mock("expo-secure-store", () => require("./helpers/secureStore").secureStore);
jest.mock("../src/sync/http", () => ({
  ...jest.requireActual("../src/sync/http"),
  // The server of a request is kept apart, so the calls show only what was asked
  request: (path: string, { server, ...options }: { server?: unknown } = {}) => {
    mockServers.push(server);
    return Object.keys(options).length ? mockSend(path, options) : mockSend(path);
  },
}));
jest.mock("../src/sync/createExercise", () => ({ createExercise: jest.fn() }));

const mockSend = jest.fn<Promise<unknown>, [string, unknown?]>();
const mockServers: unknown[] = [];
const send = mockSend;
const answer = (...bodies: unknown[]) => bodies.forEach((body) => send.mockResolvedValueOnce(body));
const fail = (error: Error) => send.mockRejectedValueOnce(error);
const paths = () => send.mock.calls.map(([path]) => path);
const HOME = { address: "https://fitness.example", key: "made-up-key" };
const save = (saved: object) => secrets.set("sparkylifting.server", JSON.stringify(saved));
save(HOME);
const server = realServer("me");

beforeEach(() => {
  send.mockReset();
  mockServers.length = 0;
  save(HOME);
});

const exercise = (n: number) => ({
  id: `exercise-${n}`,
  name: `Lift ${n}`,
  source: "sparkylifting",
  source_id: `lift-${n}`,
  equipment: '["barbell"]',
});
const exercisePage = (from: number, to: number, hasMore: boolean) => ({
  exercises: Array.from({ length: to - from }, (_, i) => exercise(from + i)),
  pagination: { page: 1, pageSize: 100, totalCount: 250, hasMore },
});

const preset = (id: number, user = "me") => ({
  id,
  user_id: user,
  name: `Day ${id}`,
  description: null,
  is_public: false,
  workout_format: "standard",
  exercises: [],
});
const presetPage = (presets: unknown[], total: number, page = 1) => ({
  presets,
  total,
  page,
  limit: 100,
});

const plan = {
  id: 4,
  user_id: "me",
  plan_name: "Three days",
  description: null,
  start_date: "2026-01-05",
  end_date: null,
  is_active: true,
  schedule_type: "weekly",
  assignments: [],
};
const planBody = {
  plan_name: "Three days",
  description: "",
  start_date: "2026-01-05",
  end_date: null,
  is_active: true,
  schedule_type: "weekly" as const,
  entry_mode: "prompt" as const,
  assignments: [],
};

const workout = {
  type: "preset",
  id: "w1",
  entry_date: "2026-01-05",
  workout_preset_id: null,
  name: "Day 1",
  description: null,
  notes: null,
  source: "sparky",
  status: "completed",
  total_duration_minutes: 30,
  exercises: [],
};
const feedback = { exercise_preset_entry_id: "w1", session: null, exercises: [] };

test("250 exercises on three pages come back with their `source_id`", async () => {
  answer(exercisePage(0, 100, true), exercisePage(100, 200, true), exercisePage(200, 250, false));
  const all = await server.exercises();

  expect(all).toHaveLength(250);
  expect(all[249]).toMatchObject({
    id: "exercise-249",
    source_id: "lift-249",
    equipment: ["barbell"],
  });
  expect(paths()).toEqual([
    "/api/v2/exercises/search?page=1&pageSize=100",
    "/api/v2/exercises/search?page=2&pageSize=100",
    "/api/v2/exercises/search?page=3&pageSize=100",
  ]);
});

test("a failure on page 2 fails all of the exercises", async () => {
  answer(exercisePage(0, 100, true));
  fail(new Error("No answer to GET"));
  await expect(server.exercises()).rejects.toThrow("No answer");
});

test.each([
  ["without pagination", { exercises: [] }],
  ["with a row without an id", { ...exercisePage(0, 0, false), exercises: [{ name: "Lift" }] }],
])("a page of exercises %s is refused", async (_, body) => {
  answer(body);
  await expect(server.exercises()).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});

test.each([
  ["one was removed in between", exercisePage(101, 200, false), 199],
  ["one was added in between", exercisePage(99, 200, false), 201],
  ["a row comes twice", exercisePage(99, 199, false), 200],
])("the exercises fail when %s", async (_, second, totalCount) => {
  answer(
    { ...exercisePage(0, 100, true), pagination: { totalCount: 200, hasMore: true } },
    { ...second, pagination: { totalCount, hasMore: false } },
  );
  await expect(server.exercises()).rejects.toThrow("changed");
});

test("an empty page that promises more ends the exercises with an error", async () => {
  answer(exercisePage(0, 100, true), exercisePage(100, 100, true));
  // Without the rule, a third page is read.
  fail(new Error("read too far"));
  await expect(server.exercises()).rejects.toThrow("missing");
  expect(send).toHaveBeenCalledTimes(2);
});

test.each([
  ["one was removed in between", [preset(3)], 2],
  ["one was added in between", [preset(2), preset(3)], 4],
  ["a row comes twice", [preset(2)], 3],
])("the presets fail when %s, or one would look removed", async (_, second, total) => {
  answer(presetPage([preset(1), preset(2)], 3), presetPage(second, total, 2));
  await expect(server.presets()).rejects.toThrow("changed");
});

test("presets are read until `total`, and those of another user are left out", async () => {
  answer(presetPage([preset(1), preset(2, "friend")], 3), presetPage([preset(3)], 3, 2));
  expect((await server.presets()).map((p) => p.id)).toEqual([1, 3]);
  expect(paths()).toEqual([
    "/api/workout-presets?page=1&limit=100",
    "/api/workout-presets?page=2&limit=100",
  ]);
});

test("no presets are one request", async () => {
  answer(presetPage([], 0));
  expect(await server.presets()).toEqual([]);
  expect(send).toHaveBeenCalledTimes(1);
});

test("a page that is empty before `total` fails, or routines would look removed", async () => {
  answer(presetPage([preset(1)], 2), presetPage([], 2, 2));
  await expect(server.presets()).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(2);
});

test("a preset of ours that doesn't fit fails, one of another user doesn't", async () => {
  answer(presetPage([preset(1), { id: 2, user_id: "friend" }], 2));
  expect(await server.presets()).toHaveLength(1);
  answer(presetPage([{ id: 2, user_id: "me" }], 1));
  await expect(server.presets()).rejects.toThrow();
});

test("`savePreset` updates with an id and creates without one", async () => {
  const body = { name: "Day 17" };
  answer(preset(17), preset(18));
  expect((await server.savePreset("17", body)).id).toBe(17);
  expect((await server.savePreset(null, body)).id).toBe(18);
  expect(send.mock.calls).toEqual([
    ["/api/workout-presets/17", { method: "PUT", body }],
    ["/api/workout-presets", { method: "POST", body }],
  ]);
});

test("`removePreset` deletes", async () => {
  answer({ message: "Workout preset deleted successfully." });
  await server.removePreset("17");
  expect(send.mock.calls).toEqual([["/api/workout-presets/17", { method: "DELETE" }]]);
});

const refusal = (status: number, error: string) => new ApiError(status, JSON.stringify({ error }));
const notYours = (verb: string) =>
  refusal(403, `Forbidden: You do not have permission to ${verb} this workout preset.`);

test("the 403 for a preset that is gone becomes a 404", async () => {
  fail(notYours("update"));
  await expect(server.savePreset("17", { name: "Day" })).rejects.toMatchObject({
    statusCode: 404,
  });
  fail(notYours("delete"));
  await expect(server.removePreset("17")).rejects.toMatchObject({ statusCode: 404 });
});

test("any other 403 stays one, or a read-only key would look like a removed preset", async () => {
  fail(refusal(403, "This API key is read-only."));
  await expect(server.savePreset("17", { name: "Day" })).rejects.toMatchObject({
    statusCode: 403,
  });
  fail(refusal(403, "This API key is read-only."));
  await expect(server.removePreset("17")).rejects.toMatchObject({ statusCode: 403 });
});

test("a refusal is an `ApiError` with its status, and a timeout isn't", async () => {
  fail(new ApiError(409, "{}"));
  const refused = await server.updateWorkout("w1", {}).catch((e: unknown) => e);
  expect(refused).toBeInstanceOf(ApiError);
  expect(refused).toMatchObject({ statusCode: 409 });

  fail(new Error("No answer to DELETE"));
  const lost = await server.removePreset("17").catch((e: unknown) => e);
  expect(lost).toBeInstanceOf(Error);
  expect(lost).not.toBeInstanceOf(ApiError);
});

test("plans are a list", async () => {
  answer([plan]);
  expect(await server.plans()).toEqual([plan]);
  expect(paths()).toEqual(["/api/workout-plan-templates"]);
});

test.each([
  ["a list", [plan], [plan]],
  ["one plan", plan, [plan]],
  ["null", null, []],
])("the active plans can be %s", async (_, body, expected) => {
  answer(body);
  expect(await server.activePlans("2026-01-07")).toEqual(expected);
  expect(paths()).toEqual(["/api/workout-plan-templates/active/2026-01-07"]);
});

test("a plan that doesn't fit fails the list", async () => {
  answer([plan, { id: 5 }]);
  await expect(server.plans()).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});

test("a saved plan says what day it is, and `null` creates", async () => {
  answer(plan, plan, {});
  await server.savePlan(null, planBody, "2026-01-07");
  expect(await server.savePlan("4", planBody, "2026-01-07")).toEqual(plan);
  await server.removePlan("4");
  const body = { ...planBody, currentClientDate: "2026-01-07" };
  expect(send.mock.calls).toEqual([
    ["/api/workout-plan-templates", { method: "POST", body }],
    ["/api/workout-plan-templates/4", { method: "PUT", body }],
    ["/api/workout-plan-templates/4", { method: "DELETE" }],
  ]);
});

test("a workout is created, read, updated and deleted", async () => {
  const body = { entry_date: "2026-01-05", name: "Day 1", exercises: [] };
  answer(workout, workout, workout, undefined, undefined);
  expect(await server.createWorkout(body)).toEqual(workout);
  expect(await server.getWorkout("w1")).toEqual(workout);
  expect(await server.updateWorkout("w1", { name: "Day 1" })).toEqual(workout);
  await server.deleteWorkout("w1");
  await server.deleteEntry("e1");
  expect(send.mock.calls).toEqual([
    ["/api/exercise-preset-entries/", { method: "POST", body }],
    ["/api/exercise-preset-entries/w1"],
    ["/api/exercise-preset-entries/w1", { method: "PUT", body: { name: "Day 1" } }],
    ["/api/exercise-preset-entries/w1", { method: "DELETE" }],
    ["/api/exercise-entries/e1", { method: "DELETE" }],
  ]);
});

test("a workout that doesn't fit fails", async () => {
  answer({ ...workout, status: "gone" });
  await expect(server.getWorkout("w1")).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});

test("the feedback of a workout is read and written", async () => {
  answer(feedback, feedback);
  expect(await server.readFeedback("w1")).toEqual(feedback);
  await server.feedback("w1", { session: null });
  expect(send.mock.calls).toEqual([
    ["/api/v2/workout-coaching/sessions/w1/feedback"],
    ["/api/v2/workout-coaching/sessions/w1/feedback", { method: "PUT", body: { session: null } }],
  ]);
});

test("a page of the history, and one that doesn't fit", async () => {
  const page = {
    sessions: [workout],
    pagination: { page: 2, pageSize: 100, totalCount: 101, hasMore: false },
  };
  answer(page, { sessions: [] });
  expect(await server.history(2)).toEqual(page);
  await expect(server.history(3)).rejects.toThrow();
  expect(paths()[0]).toBe("/api/v2/exercise-entries/history?page=2&pageSize=100");
});

test("an exercise is created by `createExercise`", async () => {
  const payload = { source_id: "lift-1", name: "Lift 1", category: "strength", description: null };
  await server.createExercise(payload, "file:///lift.webp");
  expect(createExercise).toHaveBeenCalledWith(payload, "file:///lift.webp", HOME);
});

test.each([
  ["another address", () => save({ ...HOME, address: "https://other.example" })],
  ["another key", () => save({ ...HOME, key: "other-key" })],
  ["no server", () => secrets.clear()],
])("with %s saved between two pages, the list fails", async (_, change) => {
  const one = realServer("me");
  send.mockImplementationOnce(async () => {
    change();
    return exercisePage(0, 100, true);
  });
  const error = await one.exercises().catch((e: unknown) => e);
  expect(error).toBeInstanceOf(NoAnswerError);
  expect(String(error)).not.toMatch(/fitness|other|made-up|key/);
  expect(send).toHaveBeenCalledTimes(1);
  expect(mockServers).toEqual([HOME]);
});

test("a server object stays with the server that was saved when it was made", async () => {
  const one = realServer("me");
  await one.removePlan("4");
  save({ ...HOME, address: "https://other.example" });
  await expect(one.removePlan("4")).rejects.toBeInstanceOf(NoAnswerError);
  secrets.clear();
  const none = realServer("me");
  // It has read by then that none is saved
  await new Promise(setImmediate);
  save(HOME);
  await expect(none.removePlan("4")).rejects.toBeInstanceOf(NoAnswerError);
  expect(send).toHaveBeenCalledTimes(1);
});

test("reads the weight of a day, as a number", async () => {
  answer({ id: "c", weight: "82.5" }, { id: "c", weight: null }, null);
  expect(await server.weight("2026-01-05")).toBe(82.5);
  expect(await server.weight("2026-01-05")).toBeNull();
  expect(await server.weight("2026-01-05")).toBeNull();
  expect(paths()[0]).toBe("/api/measurements/check-in/latest-on-or-before-date?date=2026-01-05");
});
