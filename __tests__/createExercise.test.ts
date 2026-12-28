import { File } from "expo-file-system";
import { copyAsync } from "expo-file-system/legacy";

import { addLog } from "../src/log";
import { createExercise } from "../src/sync/createExercise";
import { saveServer } from "../src/sync/http";
import type { LiftingExercisePayload } from "../src/sync/serverTypes";
import { secrets } from "./helpers/secureStore";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-secure-store", () => require("./helpers/secureStore").secureStore);
jest.mock("expo-file-system", () => ({
  File: jest.fn((uri: string) => new Blob([uri], { type: "image/webp" })),
}));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  copyAsync: jest.fn(async () => {}),
}));

const payload: LiftingExercisePayload = {
  source_id: "barbell-bench-press",
  name: "Barbell Bench Press",
  category: "strength",
  modality: "weight_reps",
  description: null,
};
const row = { id: "e1", ...payload, source: "sparkylifting", equipment: '["barbell"]' };

const send = jest.fn<Promise<Response>, [string, RequestInit]>();
const answer = (status: number, body: unknown = "") =>
  send.mockResolvedValueOnce(
    new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
  );
const form = () => send.mock.calls[0]![1].body as FormData;

const realFetch = global.fetch;
beforeEach(async () => {
  global.fetch = send as unknown as typeof fetch;
  send.mockReset();
  secrets.clear();
  jest.clearAllMocks();
  await saveServer({ address: "https://fitness.example", key: "made-up-key" });
});
afterEach(() => {
  global.fetch = realFetch;
  jest.useRealTimers();
});

test("the exercise and its animation go in one form, the text first", async () => {
  answer(201, row);
  const made = await createExercise({ ...payload, shared_with_public: true }, "file:///bench.webp");

  expect(made).toMatchObject({ id: "e1", source_id: payload.source_id, equipment: ["barbell"] });
  const [url, options] = send.mock.calls[0]!;
  expect(url).toBe("https://fitness.example/api/exercises/");
  expect(options.method).toBe("POST");
  // The server reads only the text that comes before the file.
  expect([...form().keys()]).toEqual(["exerciseData", "images"]);
  expect(JSON.parse(String(form().get("exerciseData")))).toEqual({
    ...payload,
    source: "sparkylifting",
    is_custom: true,
    shared_with_public: false,
  });
  expect(File).toHaveBeenCalledWith("file:///bench.webp");
  expect(copyAsync).not.toHaveBeenCalled();
});

test("without an animation there is no `images`", async () => {
  answer(201, row);
  await createExercise(payload, null);
  expect([...form().keys()]).toEqual(["exerciseData"]);
});

test("an animation without a file address is copied, and the copy is sent", async () => {
  answer(201, row);
  await createExercise(payload, "barbell_bench_press");
  const copy = "file:///cache/upload-barbell-bench-press.webp";
  expect(copyAsync).toHaveBeenCalledWith({ from: "barbell_bench_press", to: copy });
  expect(File).toHaveBeenCalledTimes(1);
  expect(File).toHaveBeenCalledWith(copy);
});

test.each([400, 401, 409, 413, 429])("a %i goes up with its status", async (status) => {
  answer(status, '{"error":"made up"}');
  await expect(createExercise(payload, null)).rejects.toMatchObject({
    name: "ApiError",
    statusCode: status,
  });
  expect(send).toHaveBeenCalledTimes(1);
});

test.each(["", "{}", "null"])("the answer %j has no id, so it is no answer", async (body) => {
  answer(200, body);
  const error: unknown = await createExercise(payload, null).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toHaveProperty("statusCode");
});

test("the server has 60 seconds", async () => {
  jest.useFakeTimers({ doNotFake: ["setImmediate"] });
  send.mockImplementationOnce(
    (_, { signal }) =>
      new Promise((_resolve, reject) =>
        signal!.addEventListener("abort", () => reject(new Error("Aborted"))),
      ),
  );
  let failed = false;
  const work = createExercise(payload, null).catch(() => {
    failed = true;
  });
  while (!send.mock.calls.length) await new Promise((resolve) => setImmediate(resolve));
  await jest.advanceTimersByTimeAsync(59_000);
  expect(failed).toBe(false);
  await jest.advanceTimersByTimeAsync(1_000);
  await work;
  expect(failed).toBe(true);
});

test("no key, address or body is in the log", async () => {
  answer(400, '{"error":"made up"}');
  await createExercise(payload, null).catch(() => {});
  const text = jest
    .mocked(addLog)
    .mock.calls.map(([line]) => line)
    .join("\n");
  expect(text).toContain("400");
  expect(text).not.toMatch(/made-up-key|fitness\.example|made up|Bench/);
});

test("a given server is used, not the saved one", async () => {
  answer(201, row);
  await createExercise(payload, null, { address: "https://other.example", key: "other-key" });
  expect(send.mock.calls[0]![0]).toBe("https://other.example/api/exercises/");
});
