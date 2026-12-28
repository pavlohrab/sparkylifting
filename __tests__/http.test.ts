import { addLog } from "../src/log";
import { ApiError, request, savedServer, saveServer } from "../src/sync/http";
import { secrets, secureStore } from "./helpers/secureStore";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-secure-store", () => require("./helpers/secureStore").secureStore);

const server = { address: "https://fitness.example", key: "made-up-key" };
const PATH = "/api/version/current";

const send = jest.fn<Promise<Response>, [string, RequestInit]>();
const answer = (status: number, body: string | null = null) =>
  send.mockResolvedValueOnce(new Response(body, { status }));
const sent = () => {
  const [url, options] = send.mock.calls[0]!;
  return { url, options, headers: new Headers(options.headers) };
};
const failure = (work: Promise<unknown>) =>
  work.then(
    () => {
      throw new Error("It didn't fail");
    },
    (error: unknown) => error as Error,
  );
const logged = () => jest.mocked(addLog).mock.calls.map(([text]) => text);

const realFetch = global.fetch;
beforeEach(() => {
  global.fetch = send as unknown as typeof fetch;
  send.mockReset();
  secrets.clear();
  jest.clearAllMocks();
});
afterEach(() => {
  global.fetch = realFetch;
  jest.useRealTimers();
});

/** Neither the log nor an error may show them. */
function expectNoSecrets(error?: Error) {
  const seen = [...logged(), error?.message, error?.stack, String(error?.cause)].join("\n");
  expect(seen).not.toContain(server.key);
  expect(seen).not.toContain("fitness.example");
}

test("the key is in the header, and Android answers from no copy", async () => {
  answer(200, '{"version":"1.14.1"}');
  expect(await request(PATH, { server })).toEqual({ version: "1.14.1" });
  const { url, options, headers } = sent();
  expect(url).toBe("https://fitness.example/api/version/current");
  expect(headers.get("Authorization")).toBe("Bearer made-up-key");
  expect(options.method).toBe("GET");
  expect(options.cache).toBe("no-store");
  // The fetch of Expo doesn't read `cache`, and Android does read this.
  expect(headers.get("Cache-Control")).toBe("no-store");
  expect(options.body).toBeUndefined();
});

test("no cookie goes along, because the server could take it for another account", async () => {
  answer(200, "{}");
  await request(PATH, { server });
  expect(sent().options.credentials).toBe("omit");
});

test("another address that the server names is never followed", async () => {
  answer(307);
  const error = await failure(request("/api/workouts", { method: "POST", body: {}, server }));
  expect(error).toMatchObject({ statusCode: 307 });
  expect(sent().options.redirect).toBe("manual");
});

test("without a key there is no header for it", async () => {
  answer(200, "{}");
  await request(PATH, { server: { ...server, key: "" } });
  expect(sent().headers.has("Authorization")).toBe(false);
});

test.each([{}, { name: "Push" }, false])("the body %j goes as JSON", async (body) => {
  answer(201, "{}");
  await request("/api/workout-presets", { method: "POST", body, server });
  const { options, headers } = sent();
  expect(options.method).toBe("POST");
  expect(options.body).toBe(JSON.stringify(body));
  expect(headers.get("Content-Type")).toBe("application/json");
  expect(options.cache).toBeUndefined();
});

test("a form goes as it is, and fetch writes its type with the boundary", async () => {
  answer(200, "{}");
  const body = new FormData();
  await request("/api/exercises", { method: "POST", body, server });
  expect(sent().options.body).toBe(body);
  expect(sent().headers.has("Content-Type")).toBe(false);
});

test("a 403 is an ApiError with its status and body", async () => {
  answer(403, '{"error":"This API key is read-only."}');
  const error = await failure(request("/api/workout-presets", { method: "POST", server }));
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({
    name: "ApiError",
    statusCode: 403,
    body: '{"error":"This API key is read-only."}',
  });
  expect(logged()).toEqual(["[Lifting] POST /api/workout-presets: 403"]);
});

test.each([304, 400, 401, 404, 500])("a %i is an ApiError", async (status) => {
  answer(status);
  const error = await failure(request(PATH, { server }));
  expect(error).toMatchObject({ statusCode: status, body: "" });
  expect(error).toBeInstanceOf(ApiError);
});

test("a broken connection isn't an ApiError, and doesn't name the address", async () => {
  send.mockRejectedValueOnce(
    new TypeError('Unable to resolve host "fitness.example" for made-up-key'),
  );
  const error = await failure(request(PATH, { server }));
  expect(error).not.toBeInstanceOf(ApiError);
  expect(logged()).toEqual(["[Lifting] GET /api/version/current: no answer"]);
  expectNoSecrets(error);
});

/** As fetch does: it ends only when it is stopped. */
const silent = (signal?: AbortSignal | null) =>
  new Promise<never>((_, reject) => {
    signal?.addEventListener("abort", () => reject(new Error("aborted")));
  });

test.each([
  [undefined, 30_000],
  [5_000, 5_000],
])("with timeoutMs %s it stops after %i ms", async (timeoutMs, ms) => {
  jest.useFakeTimers();
  send.mockImplementationOnce((_, { signal }) => silent(signal));
  let error: Error | undefined;
  void failure(request(PATH, { server, timeoutMs })).then((one) => (error = one));
  await jest.advanceTimersByTimeAsync(ms - 1);
  expect(error).toBeUndefined();
  await jest.advanceTimersByTimeAsync(1);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(ApiError);
  expectNoSecrets(error);
});

test("an answer that stops halfway ends after the same time", async () => {
  jest.useFakeTimers();
  send.mockImplementationOnce(async (_, { signal }) => {
    const response = new Response("{}");
    response.text = () => silent(signal);
    return response;
  });
  let error: Error | undefined;
  void failure(request(PATH, { server })).then((one) => (error = one));
  await jest.advanceTimersByTimeAsync(30_000);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(ApiError);
});

test("no timer is left after an answer", async () => {
  jest.useFakeTimers();
  answer(200, "{}");
  await request(PATH, { server });
  expect(jest.getTimerCount()).toBe(0);
});

test.each([
  [204, null],
  [200, ""],
])("a %i with the body %j gives undefined", async (status, body) => {
  answer(status, body);
  expect(await request(PATH, { server })).toBeUndefined();
});

test("a page that isn't JSON gives a SyntaxError without the page", async () => {
  answer(200, "<html>made-up-key</html>");
  const error = await failure(request(PATH, { server }));
  expect(error).toBeInstanceOf(SyntaxError);
  expectNoSecrets(error);
});

test("no line of the log has the key, the address or a body", async () => {
  answer(500, "made-up-key at https://fitness.example");
  const error = await failure(request(PATH, { server }));
  expect(logged()).toEqual(["[Lifting] GET /api/version/current: 500"]);
  expectNoSecrets(error);
});

test.each(["http://fitness.example", "fitness.example", ""])(
  "the address %j is refused before anything is sent",
  async (address) => {
    const error = await failure(request(PATH, { server: { ...server, address } }));
    expect(error).not.toBeInstanceOf(ApiError);
    expect(send).not.toHaveBeenCalled();
    expectNoSecrets(error);
  },
);

test("without a server it takes the saved one, and fails when none is saved", async () => {
  expect(await failure(request(PATH))).not.toBeInstanceOf(ApiError);
  expect(send).not.toHaveBeenCalled();

  await saveServer(server);
  answer(200, "{}");
  await request(PATH);
  expect(sent().url).toBe("https://fitness.example/api/version/current");
  expect(sent().headers.get("Authorization")).toBe("Bearer made-up-key");
});

test("the address and the key are one entry, and null forgets it", async () => {
  expect(await savedServer()).toBeNull();
  await saveServer(server);
  expect(await savedServer()).toEqual(server);
  expect(secrets.size).toBe(1);
  await saveServer(null);
  expect(await savedServer()).toBeNull();
  expect(secrets.size).toBe(0);
});

test("a saved server that can't be read counts as none", async () => {
  await saveServer(server);
  secureStore.getItemAsync.mockRejectedValueOnce(new Error("made-up-key"));
  expect(await savedServer()).toBeNull();
  for (const text of ["{", "null", '{"address":"https://fitness.example"}']) {
    for (const name of secrets.keys()) secrets.set(name, text);
    expect(await savedServer()).toBeNull();
  }
  expect(logged()).toHaveLength(4);
  expectNoSecrets();
});
