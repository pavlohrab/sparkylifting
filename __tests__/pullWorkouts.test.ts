import { pastSets } from "../src/core/history";
import type { ServerExercise } from "../src/core/match";
import type { OwnExercise } from "../src/core/routineTypes";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { openStore } from "../src/services/store/openStore";
import type { Link, LocalStore } from "../src/services/store/storeTypes";
import { ApiError, NoAnswerError } from "../src/sync/http";
import { pullWorkouts } from "../src/sync/pullWorkouts";
import { exerciseSessionResponseSchema } from "../src/sync/serverTypes";
import type { ExerciseSessionResponse } from "../src/sync/serverTypes";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/catalog/media", () => ({ animationUri: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
// About the app without cardio
jest.mock("../src/cardio/switch", () => ({ CARDIO: false }));

const ACCOUNT = "ann";
const BENCH = "barbell-bench-press";

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

const exercise = (
  id: string,
  name: string,
  part: Partial<ServerExercise> = {},
): ServerExercise => ({
  id,
  name,
  source: "Hevy",
  source_id: null,
  category: "strength",
  modality: null,
  health_activity_type: null,
  equipment: [],
  primary_muscles: [],
  secondary_muscles: [],
  instructions: [],
  ...part,
});

const bench = exercise("bench", "Bench Press (Barbell)");
const garden = exercise("garden", "Garden Lift", { modality: "reps_only" });
const walkType = exercise("walk", "Walking", { source: "Health Connect", category: "cardio" });

/** The local day that was `ago` days ago. */
const daysAgo = (ago: number) => {
  const d = new Date();
  d.setDate(d.getDate() - ago);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

const set = (part: object = {}) => ({
  id: 1,
  set_number: 1,
  set_type: "normal",
  reps: 5,
  weight: 60,
  duration: null,
  distance: null,
  rest_time: null,
  rpe: null,
  completed_at: null,
  ...part,
});

const entry = (id: string, of: ServerExercise, sets: object[] = [set()]) => ({
  id,
  exercise_id: of.id,
  duration_minutes: 10,
  superset_group: null,
  sets,
  exercise_snapshot: { name: of.name, category: of.category },
});

function preset(
  id: string,
  ago: number,
  of: ServerExercise = bench,
  part: object = {},
): ExerciseSessionResponse {
  return exerciseSessionResponseSchema.parse({
    type: "preset",
    id,
    entry_date: daysAgo(ago),
    workout_preset_id: null,
    name: "Push",
    description: null,
    notes: null,
    source: "manual",
    status: "completed",
    revision: 3,
    total_duration_minutes: 10,
    exercises: [entry(`${id}-e`, of)],
    ...part,
  });
}

function single(
  id: string,
  ago: number,
  of: ServerExercise = bench,
  sets: object[] = [set()],
  source = "manual",
): ExerciseSessionResponse {
  return exerciseSessionResponseSchema.parse({
    ...entry(id, of, sets),
    type: "individual",
    name: of.name,
    entry_date: daysAgo(ago),
    source,
  });
}

const walk = (id: string, ago: number) =>
  single(id, ago, walkType, [set({ reps: null, weight: null, distance: 3 })], "Health Connect");

/** `count` workouts, the first one the newest, `from` days ago and older. */
const many = (count: number, from = 40, prefix = "w") =>
  Array.from({ length: count }, (_, i) => preset(`${prefix}${i}`, from + i));

const workouts = () => store.list<WorkoutRecord>("workout");
const ids = async () => (await workouts()).map((w) => w.id).sort();
const linkOf = (id: string) => store.link(ACCOUNT, "workout", id);
const state = () => store.get("setting", `pull:${ACCOUNT}`);

type Fake = ReturnType<typeof fakeServer>;
const pull = (server: Fake, today = daysAgo(0)) => pullWorkouts(store, server, ACCOUNT, today);

async function pullAll(server: Fake, today?: string) {
  let added = 0;
  for (let pass = 1; pass <= 10; pass += 1) {
    const result = await pull(server, today);
    added += result.added;
    if (!result.more) return { added, passes: pass };
  }
  throw new Error("The pull never ends");
}

/** Which pages were asked for. `before` runs ahead of each. */
function watched(server: Fake, before: (page: number) => void = () => {}) {
  const pages: number[] = [];
  const history = async (page: number) => {
    pages.push(page);
    before(page);
    return server.history(page);
  };
  return { server: { ...server, history }, pages };
}

const failAt = (bad: number) => (page: number) => {
  if (page === bad) throw new Error("No answer");
};

const count = (server: Fake, name: string) => server.requests.filter((r) => r === name).length;

describe("which workouts come in", () => {
  test("150 workouts and 40 exercises give 150 workouts, and nothing waits", async () => {
    const exercises = Array.from({ length: 40 }, (_, i) => exercise(`x${i}`, `Made up ${i}`));
    const list = Array.from({ length: 150 }, (_, i) => preset(`w${i}`, 40 + i, exercises[i % 40]));
    const server = fakeServer({ exercises, workouts: list });
    expect(await pullAll(server)).toEqual({ added: 150, passes: 2 });
    expect(await workouts()).toHaveLength(150);
    expect(await store.waiting(ACCOUNT, "workout")).toEqual([]);
    expect(await store.list("own-exercise")).toHaveLength(40);
    expect(await state()).toEqual({ complete: true, later: [], day: daysAgo(0) });
    expect(await linkOf("w0")).toEqual({
      serverId: "w0",
      state: "linked",
      sentChange: 1,
      revision: 3,
      original: {
        source: "manual",
        pulled: true,
        base: expect.objectContaining({ date: daysAgo(40) }),
      },
    });
    // Nothing is sent
    const reads = ["history", "exercises", "readFeedback"];
    expect(server.requests.filter((r) => !reads.includes(r))).toEqual([]);
  });

  test("the first pass says that there is more", async () => {
    const server = fakeServer({ exercises: [bench], workouts: many(2) });
    expect(await pull(server)).toEqual({ added: 2, more: true });
    expect(await state()).toEqual({ complete: false, later: [], day: daysAgo(0) });
    expect(await pull(server)).toEqual({ added: 0, more: false });
  });

  test("a workout that we have, under its own id or by a link, isn't added again", async () => {
    const sent: Link = {
      serverId: "theirs",
      state: "linked",
      sentChange: 1,
      revision: 1,
      original: {},
    };
    await store.write(
      [{ kind: "workout", id: "mine", value: { id: "mine", exercises: [] } }],
      [{ account: ACCOUNT, kind: "workout", id: "other", link: sent }],
    );
    const server = fakeServer({
      exercises: [bench],
      workouts: [preset("mine", 3), preset("theirs", 4)],
    });
    expect((await pullAll(server)).added).toBe(0);
    expect(await ids()).toEqual(["mine"]);
    expect(await linkOf("mine")).toBeNull();
    expect(count(server, "exercises")).toBe(0);
  });

  test("a deleted workout doesn't come back", async () => {
    const server = fakeServer({ exercises: [bench], workouts: [preset("w0", 3)] });
    await pullAll(server);
    expect(await ids()).toEqual(["w0"]);
    await store.write([{ kind: "workout", id: "w0", value: null }]);
    expect((await pullAll(server)).added).toBe(0);
    expect(await ids()).toEqual([]);
  });

  test("350 workouts, stopped after page 2 of 4: the next call starts at page 1", async () => {
    const server = fakeServer({ exercises: [bench], workouts: many(350) });
    await expect(pull(watched(server, failAt(3)).server)).rejects.toThrow("No answer");
    expect(await workouts()).toHaveLength(200);
    const next = watched(server);
    expect(await pull(next.server)).toEqual({ added: 150, more: true });
    expect(next.pages).toEqual([1, 2, 3, 4]);
    expect(await workouts()).toHaveLength(350);
    expect(await pull(server)).toEqual({ added: 0, more: false });
  });

  test("a workout added on the server between two pages leaves none out", async () => {
    const server = fakeServer({ exercises: [bench], workouts: many(150) });
    const first = watched(server, (page) => {
      if (page === 2) server.data.workouts.push(preset("new", 1));
    });
    expect(await pull(first.server)).toEqual({ added: 150, more: true });
    expect((await pullAll(server)).added).toBe(1);
    expect(await workouts()).toHaveLength(151);
  });

  test("when complete, one new workout needs two pages and no more", async () => {
    const server = fakeServer({ exercises: [bench], workouts: many(350) });
    await pullAll(server);
    server.data.workouts.push(preset("new", 1));
    const next = watched(server);
    expect(await pull(next.server)).toEqual({ added: 1, more: false });
    expect(next.pages).toEqual([1, 2]);
    // It has no feel and pain yet, so they are asked for again
    const open = [{ id: "new", date: daysAgo(1), since: daysAgo(0) }];
    expect(await state()).toEqual({ complete: true, later: [], day: daysAgo(0), open });
  });

  test("when complete, a pass that stops half way leaves none out", async () => {
    const server = fakeServer({ exercises: [bench], workouts: many(150, 400) });
    await pullAll(server);
    server.data.workouts.push(...many(150, 40, "new"));
    await expect(pull(watched(server, failAt(2)).server)).rejects.toThrow("No answer");
    expect(await workouts()).toHaveLength(250);
    await pullAll(server);
    expect(await workouts()).toHaveLength(300);
  });

  test("a write that the store refuses isn't counted", async () => {
    const server = fakeServer({ exercises: [bench], workouts: [preset("w0", 3)] });
    const write: LocalStore["write"] = async (changes, links) =>
      changes.some((c) => c.kind === "workout") ? false : store.write(changes, links);
    const result = await pullWorkouts({ ...store, write }, server, ACCOUNT, daysAgo(0));
    expect(result.added).toBe(0);
  });

  test("a workout that appears while the pass runs isn't written over", async () => {
    const server = fakeServer({ exercises: [bench], workouts: [preset("w0", 3)] });
    const write: LocalStore["write"] = async (changes, links) => {
      if (changes.some((c) => c.kind === "workout")) {
        await store.write([{ kind: "workout", id: "w0", value: { id: "w0", exercises: [] } }]);
      }
      return store.write(changes, links);
    };
    expect((await pullWorkouts({ ...store, write }, server, ACCOUNT, daysAgo(0))).added).toBe(0);
    expect(await store.get("workout", "w0")).toEqual({ id: "w0", exercises: [] });
  });

  test("the exercises are read once, also when two pages need them", async () => {
    // Not listed, so it is still unknown on the second page
    const server = fakeServer({ workouts: many(150) });
    await pull(server);
    expect(count(server, "exercises")).toBe(1);
  });
});

describe("what comes in", () => {
  test("an exercise outside the catalog becomes an own exercise once", async () => {
    const list = [preset("a", 3, garden), preset("b", 4, garden)];
    const server = fakeServer({ exercises: [garden, bench], workouts: list });
    await pull(server);
    expect(count(server, "exercises")).toBe(1);
    server.data.workouts.push(preset("c", 2, garden));
    await pullAll(server);
    const own = await store.list<OwnExercise>("own-exercise");
    // The bench press of the server isn't in a workout, and makes nothing
    expect(own.map((e) => e.name)).toEqual(["Garden Lift"]);
    expect((await workouts()).map((w) => w.exercises[0]!.key)).toEqual(Array(3).fill(own[0]!.id));
    expect((await store.links()).filter((l) => l.kind === "own-exercise")).toHaveLength(1);
    expect(count(server, "exercises")).toBe(1);
  });

  test("an exercise that the server doesn't list is a deleted one", async () => {
    const server = fakeServer({ workouts: [preset("a", 3, garden)] });
    await pullAll(server);
    expect((await workouts())[0]!.exercises[0]!.key).toBe("gone:garden lift");
  });

  test("the link of an exercise wins over its name", async () => {
    await store.write(
      [{ kind: "own-exercise", id: "mine", value: { id: "mine" } }],
      [
        {
          account: ACCOUNT,
          kind: "own-exercise",
          id: "mine",
          link: {
            serverId: "bench",
            state: "linked",
            sentChange: 0,
            revision: null,
            original: {},
          },
        },
      ],
    );
    const server = fakeServer({ exercises: [bench], workouts: [preset("a", 3)] });
    await pullAll(server);
    expect((await workouts())[0]!.exercises[0]!.key).toBe("mine");
  });

  test("one without a link that can be read gets the key of ours by its name", async () => {
    await store.write(
      [],
      [
        {
          account: ACCOUNT,
          kind: "own-exercise",
          id: BENCH,
          link: {
            serverId: "bench",
            state: "linked",
            sentChange: 0,
            revision: null,
            original: {},
          },
        },
      ],
    );
    await db.run("UPDATE store_links SET original = '{' WHERE id = ?", [BENCH]);
    const server = fakeServer({ exercises: [bench], workouts: [preset("a", 3)] });
    await pullAll(server);
    expect((await workouts())[0]!.exercises[0]!.key).toBe(BENCH);
  });

  test("a running workout comes in after it is finished, a deleted one leaves the list", async () => {
    const running = preset("run", 1, bench, { status: "in_progress" });
    const gone = preset("gone", 2, bench, { status: "planned" });
    const open = preset("open", 3, bench, { status: "planned" });
    const server = fakeServer({ exercises: [bench], workouts: [running, gone, open] });
    await pullAll(server);
    expect(await ids()).toEqual([]);
    expect(await state()).toEqual({
      complete: true,
      later: ["run", "gone", "open"],
      day: daysAgo(0),
    });
    // The newest page has a known workout only, so these two are reached by their ids
    server.data.workouts = [preset("run", 1), open, ...many(100, 0, "n")];
    await pullAll(server);
    expect(await ids()).toContain("run");
    // Those without feel and pain are asked for again
    const asked = expect.any(Array);
    const after = { complete: true, later: ["open"], day: daysAgo(0), open: asked };
    expect(await state()).toEqual(after);
  });

  test("a finished one that no page shows any more is asked for by its id", async () => {
    const running = preset("run", 200, bench, { status: "in_progress" });
    const gone = preset("gone", 201, bench, { status: "planned" });
    const server = fakeServer({ exercises: [bench], workouts: [...many(100), running, gone] });
    await pullAll(server);
    expect(await state()).toEqual({ complete: true, later: ["run", "gone"], day: daysAgo(0) });
    server.data.workouts = [...many(100), preset("run", 200)];
    const next = watched(server);
    expect(await pull(next.server)).toEqual({ added: 1, more: false });
    expect(next.pages).toEqual([1]);
    expect(await ids()).toContain("run");
    expect(await linkOf("run")).toMatchObject({ serverId: "run", state: "linked" });
    expect(await state()).toEqual({ complete: true, later: [], day: daysAgo(0) });
  });

  test("a Hevy workout gets the link kept, and a single entry says that it is one", async () => {
    const server = fakeServer({
      exercises: [bench],
      workouts: [preset("hevy", 3, bench, { source: "Hevy" }), single("one", 4)],
    });
    await pullAll(server);
    expect(await linkOf("hevy")).toMatchObject({
      serverId: "hevy",
      state: "kept",
      original: { source: "Hevy" },
    });
    expect(await linkOf("one")).toEqual({
      serverId: "one",
      state: "linked",
      sentChange: 1,
      revision: null,
      original: { entry: true },
    });
  });

  test("a workout gets the routine that its preset is linked to", async () => {
    await store.write(
      [],
      [
        {
          account: ACCOUNT,
          kind: "routine",
          id: "push",
          link: { serverId: "7", state: "linked", sentChange: 1, revision: null, original: {} },
        },
      ],
    );
    const server = fakeServer({
      exercises: [bench],
      workouts: [preset("a", 3, bench, { workout_preset_id: 7 })],
    });
    await pullAll(server);
    expect((await workouts())[0]!.routineId).toBe("push");
  });

  test("only the grouped workouts of the last 180 days are asked for feedback", async () => {
    const server = fakeServer({
      exercises: [bench],
      workouts: [preset("d180", 180), preset("d181", 181), single("one", 1)],
    });
    server.data.feedback["d180"] = { session: { difficulty: "too_hard", pain: false } };
    server.data.feedback["d181"] = { session: { difficulty: "too_hard", pain: false } };
    const asked: string[] = [];
    const readFeedback = (id: string) => {
      asked.push(id);
      return server.readFeedback(id);
    };
    await pullWorkouts(store, { ...server, readFeedback }, ACCOUNT, daysAgo(0));
    expect(asked).toEqual(["d180"]);
    expect((await store.get<WorkoutRecord>("workout", "d180"))!.feel).toBe("hard");
    expect((await store.get<WorkoutRecord>("workout", "d181"))!.feel).toBeNull();
  });

  test("feedback that is not found is none", async () => {
    const server = fakeServer({ exercises: [bench], workouts: [preset("a", 3)] });
    server.failNext("readFeedback", 404);
    expect((await pull(server)).added).toBe(1);
  });

  test("pastSets for bench press has the sets of a workout from the web", async () => {
    const sets = [set({ weight: 80, reps: 8 }), set({ id: 2, set_number: 2, weight: 80, reps: 7 })];
    const server = fakeServer({
      exercises: [bench],
      workouts: [preset("web", 3, bench, { exercises: [entry("web-e", bench, sets)] })],
    });
    await pullAll(server);
    const past = pastSets(await workouts(), BENCH, null);
    expect(past.map((day) => day.map((s) => [s.weight, s.reps]))).toEqual([
      [
        [80, 8],
        [80, 7],
      ],
    ]);
  });
});

describe("a first pull that is cut off", () => {
  test.each([
    ["too many requests", new ApiError(429, "")],
    ["no answer", new NoAnswerError("Down")],
  ])("goes on after %s and asks for no feedback twice", async (_, error) => {
    const server = fakeServer({ exercises: [bench], workouts: many(100, 1) });
    for (const { id } of server.data.workouts) {
      server.data.feedback[id as string] = {
        session: { difficulty: "just_right", pain: false },
      };
    }
    const answered: string[] = [];
    let calls = 0;
    const readFeedback = async (id: string) => {
      if (++calls === 41) throw error;
      const answer = await server.readFeedback(id);
      answered.push(id);
      return answer;
    };
    const cut = { ...server, readFeedback };
    await expect(pullWorkouts(store, cut, ACCOUNT, daysAgo(0))).rejects.toBe(error);
    expect(await ids()).toHaveLength(40);
    while ((await pullWorkouts(store, cut, ACCOUNT, daysAgo(0))).more);
    expect(await ids()).toHaveLength(100);
    expect(answered).toHaveLength(100);
    expect(new Set(answered).size).toBe(100);
  });
});

describe("a workout without sets", () => {
  const empty = (part: object = {}) =>
    preset("empty", 40, bench, { exercises: [entry("e", bench, [])], ...part });
  let asked = 0;
  const counted = (server: Fake): Fake => ({
    ...server,
    readFeedback: (id) => ((asked += 1), server.readFeedback(id)),
  });
  beforeEach(() => (asked = 0));

  test("is asked for its pain once, and again after a week", async () => {
    const server = counted(fakeServer({ exercises: [bench], workouts: [empty()] }));
    await pullAll(server);
    await pull(server);
    expect(asked).toBe(1);
    await pull(server, daysAgo(-7));
    expect(asked).toBe(2);
  });

  test("is asked again at once when the server shows that it changed", async () => {
    const server = counted(fakeServer({ exercises: [bench], workouts: [empty()] }));
    await pullAll(server);
    server.data.workouts[0] = empty({ revision: 4 });
    server.data.feedback["empty"] = { session: { difficulty: null, pain: true } };
    await pull(server);
    expect(asked).toBe(2);
    expect(await ids()).toEqual(["empty"]);
  });

  test("with a pain comes in", async () => {
    const server = fakeServer({ exercises: [bench], workouts: [empty()] });
    server.data.feedback["empty"] = { session: { difficulty: null, pain: true } };
    await pullAll(server);
    expect(await workouts()).toMatchObject([{ id: "empty", pain: true }]);
  });

  test("whose answers could not be read is not remembered", async () => {
    const server = counted(fakeServer({ exercises: [bench], workouts: [empty()] }));
    server.failNext("readFeedback", 500);
    await pull(server);
    await pull(server);
    expect(asked).toBe(2);
  });

  test("is asked once also when the first pull is cut off after it", async () => {
    const server = fakeServer({ exercises: [bench], workouts: [empty(), ...many(3, 50)] });
    const answered: string[] = [];
    let isCut = true;
    const cut: Fake = {
      ...server,
      readFeedback: async (id) => {
        if (isCut && answered.length === 2) throw new ApiError(429, "");
        answered.push(id);
        return server.readFeedback(id);
      },
    };
    await expect(pull(cut)).rejects.toThrow(ApiError);
    isCut = false;
    await pullAll(cut);
    expect(answered.filter((id) => id === "empty")).toHaveLength(1);
  });
});

describe("cardio stays out", () => {
  test("a walk with a distance stays out, a single bench press comes in", async () => {
    const server = fakeServer({
      exercises: [bench, walkType],
      workouts: [walk("walk1", 2), single("one", 3)],
    });
    expect((await pullAll(server)).added).toBe(1);
    expect(await ids()).toEqual(["one"]);
    expect(await store.row("workout", "walk1")).toBeNull();
    expect(await linkOf("walk1")).toBeNull();
    expect(await store.list("own-exercise")).toEqual([]);
  });

  test("the category of the server's list counts when the entry has none", async () => {
    const bare = { ...walk("walk1", 2), exercise_snapshot: { name: "Walking" } };
    const server = fakeServer({ exercises: [walkType], workouts: [bare] });
    await pullAll(server);
    expect(await ids()).toEqual([]);
  });

  test("the server writes Cardio with a capital for a Health Connect walk", async () => {
    const type = { ...walkType, category: "Cardio" };
    const list = [single("walk1", 2, type, [set({ reps: null, weight: null, duration: 1800 })])];
    const server = fakeServer({ exercises: [type], workouts: list });
    await pullAll(server);
    expect(await ids()).toEqual([]);
  });

  test("cardio with reps, and a grouped workout with cardio, come in", async () => {
    const skips = single("skips", 2, walkType, [set({ reps: 50, weight: null })]);
    const run = preset("group", 3, walkType, {
      exercises: [entry("g-e", walkType, [set({ reps: null, weight: null, distance: 3 })])],
    });
    const server = fakeServer({ exercises: [walkType], workouts: [skips, run] });
    await pullAll(server);
    expect(await ids()).toEqual(["group", "skips"]);
  });

  test("a page full of walks, and complete still becomes true", async () => {
    const walks = Array.from({ length: 100 }, (_, i) => walk(`walk${i}`, 1 + i));
    const server = fakeServer({ exercises: [walkType], workouts: walks });
    expect(await pullAll(server)).toEqual({ added: 0, passes: 1 });
    expect(await state()).toEqual({ complete: true, later: [], day: daysAgo(0) });
  });

  test("a page of walks only doesn't hide the new lift behind it", async () => {
    const server = fakeServer({ exercises: [bench, walkType], workouts: many(3, 400) });
    await pullAll(server);
    const walks = Array.from({ length: 100 }, (_, i) => walk(`walk${i}`, 1));
    server.data.workouts.push(...walks, preset("new", 2));
    expect((await pullAll(server)).added).toBe(1);
    expect(await ids()).toContain("new");
  });
});

describe("the whole pass once a week", () => {
  async function completeSince(ago: number) {
    const server = fakeServer({ exercises: [bench], workouts: many(250) });
    await pullAll(server, daysAgo(ago));
    // As a second import does: older than all that we have
    server.data.workouts.push(preset("old", 900));
    return server;
  }

  test("after six days a pass stops at the first known page", async () => {
    const server = await completeSince(6);
    const next = watched(server);
    expect(await pull(next.server)).toEqual({ added: 0, more: false });
    expect(next.pages).toEqual([1]);
    expect(await state()).toEqual({ complete: true, later: [], day: daysAgo(6) });
  });

  test("after seven days it reads all pages and brings an old one", async () => {
    const server = await completeSince(7);
    const next = watched(server);
    expect(await pull(next.server)).toEqual({ added: 1, more: false });
    expect(next.pages).toEqual([1, 2, 3]);
    expect(await state()).toEqual({ complete: true, later: [], day: daysAgo(0) });
  });

  test("a state without the day is due", async () => {
    const server = await completeSince(1);
    const value = { complete: true, later: [] };
    await store.write([{ kind: "setting", id: `pull:${ACCOUNT}`, value }]);
    expect(await pull(server)).toEqual({ added: 1, more: false });
  });

  test("a whole pass that fails stays due", async () => {
    const server = await completeSince(7);
    await expect(pull(watched(server, failAt(3)).server)).rejects.toThrow("No answer");
    expect(await state()).toEqual({ complete: true, later: [], day: daysAgo(7) });
    expect((await pull(server)).added).toBe(1);
  });
});

describe("one workout that always fails", () => {
  const refuse = (status: number) => async (): Promise<never> => {
    throw new ApiError(status, "");
  };

  test("a later one that the server refuses stays later, and the pass ends", async () => {
    const running = preset("run", 200, bench, { status: "in_progress" });
    const open = preset("open", 201, bench, { status: "planned" });
    const server = fakeServer({ exercises: [bench], workouts: [...many(100), running, open] });
    await pullAll(server);
    server.data.workouts = [...many(100), preset("open", 201)];
    const getWorkout: Fake["getWorkout"] = (id) =>
      id === "run" ? refuse(500)() : server.getWorkout(id);
    const result = await pullAll({ ...server, getWorkout });
    expect(result.added).toBe(1);
    expect(await state()).toEqual({ complete: true, later: ["run"], day: daysAgo(0) });
  });

  test("one whose feedback fails waits, the others come in", async () => {
    const server = fakeServer({ exercises: [bench], workouts: [preset("a", 3), preset("b", 4)] });
    const readFeedback: Fake["readFeedback"] = (id) =>
      id === "a" ? refuse(500)() : server.readFeedback(id);
    expect((await pullAll({ ...server, readFeedback })).added).toBe(1);
    expect(await ids()).toEqual(["b"]);
    const open = [{ id: "b", date: daysAgo(4), since: daysAgo(0) }];
    expect(await state()).toEqual({ complete: true, later: ["a"], day: daysAgo(0), open });
    server.data.feedback["a"] = { session: { difficulty: "too_hard", pain: true } };
    expect((await pull(server)).added).toBe(1);
    expect((await store.get<WorkoutRecord>("workout", "a"))!.pain).toBe(true);
    expect(await state()).toEqual({ complete: true, later: [], day: daysAgo(0), open });
  });

  test("a waiting one that no quick pass reaches is asked for by its id", async () => {
    const newer = Array.from({ length: 100 }, (_, i) => preset(`w${i}`, 1));
    const list = [...newer, preset("a", 27)];
    const server = fakeServer({ exercises: [bench], workouts: list });
    await pullAll({
      ...server,
      readFeedback: async (id) => (id === "a" ? refuse(500)() : server.readFeedback(id)),
    });
    expect(await ids()).not.toContain("a");
    const next = watched(server);
    expect((await pull(next.server)).added).toBe(1);
    expect(next.pages).toEqual([1]);
  });

  test.each([401, 429])("a %i goes up", async (status) => {
    const running = preset("run", 2, bench, { status: "in_progress" });
    const server = fakeServer({ exercises: [bench], workouts: [preset("a", 3), running] });
    server.failNext("readFeedback", status);
    await expect(pull(server)).rejects.toThrow(String(status));
    await pullAll(server);
    server.failNext("getWorkout", status);
    await expect(pull(server)).rejects.toThrow(String(status));
  });

  test("no answer goes up", async () => {
    const server = fakeServer({ exercises: [bench], workouts: [preset("a", 3)] });
    server.loseNext("readFeedback");
    await expect(pull(server)).rejects.toThrow("No answer");
    expect(await ids()).toEqual([]);
  });
});
