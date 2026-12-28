import { ApiError } from "../src/sync/http";
import type { CreatePresetSessionRequest } from "../src/sync/serverTypes";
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
