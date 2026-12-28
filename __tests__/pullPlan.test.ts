import { byId } from "../src/catalog/types";
import { nextRoutine, type Plan } from "../src/core/week";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { pushPlan } from "../src/sync/plan";
import { pullPlan } from "../src/sync/pullPlan";
import { pushRoutines } from "../src/sync/routines";
import { toServerExercise } from "../src/sync/serverTypes";
import type { WorkoutPlanTemplate, WorkoutPreset } from "../src/sync/serverTypes";
import { fakeServer } from "./helpers/fakeServer";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const ACCOUNT = "ann";
const TODAY = "2026-12-28";
const BENCH = "barbell-bench-press";
const SQUAT = "barbell-back-squat";

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

type Lift = Extract<Routine, { sport: "lift" }>;
type PresetExercise = WorkoutPreset["exercises"][number];

const exercises = [
  toServerExercise({ id: "s-bench", name: "Bench", source: "sparkylifting", source_id: BENCH }),
  toServerExercise({ id: "s-squat", name: "Squat", source: "sparkylifting", source_id: SQUAT }),
];

const sets = (count: number, notes?: string): PresetExercise["sets"] =>
  Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    set_number: i + 1,
    set_type: "normal",
    reps: 8,
    weight: null,
    rest_time: 120,
    ...(i === 0 && notes !== undefined && { notes }),
  }));

const entry = (
  exerciseId: string,
  more: Partial<PresetExercise> = {},
  count = 3,
): PresetExercise => ({
  exercise_id: exerciseId,
  superset_group: null,
  progression_mode: "fixed",
  rep_goal: 8,
  sets: sets(count),
  ...more,
});

const preset = (
  id: number,
  name: string,
  description: string | null = null,
  ...list: PresetExercise[]
): WorkoutPreset => ({
  id,
  user_id: "user",
  name,
  description,
  is_public: false,
  workout_format: "standard",
  exercises: list.length ? list : [entry("s-bench")],
});

function template(
  name: string,
  presetIds: number[],
  more: Partial<WorkoutPlanTemplate> = {},
): WorkoutPlanTemplate {
  return {
    id: 7,
    user_id: "user",
    plan_name: name,
    description: null,
    start_date: "2026-12-01",
    end_date: null,
    is_active: true,
    schedule_type: "sequential",
    assignments: presetIds.map((presetId, i) => ({
      id: i + 1,
      day_of_week: null,
      session_index: i + 1,
      sort_order: i,
      workout_preset_id: presetId,
      sets: [],
    })),
    ...more,
  };
}

const ppl = () =>
  fakeServer({
    exercises,
    presets: [preset(1, "Push"), preset(2, "Pull"), preset(3, "Legs", null, entry("s-squat"))],
    plans: [template("Push Pull Legs", [1, 2, 3])],
  });

const pull = (server: ReturnType<typeof fakeServer>) => pullPlan(store, server, ACCOUNT, TODAY);
const plan = () => store.get<Plan>("plan", "current");
const routines = () => store.list<Lift>("routine");
const inOrder = async () => {
  const all = await routines();
  return (await plan())!.order.map((id) => all.find((r) => r.id === id)!);
};
const byName = async (name: string) => (await routines()).find((r) => r.name === name)!;
const save = (routine: Routine) =>
  store.write([{ kind: "routine", id: routine.id, value: routine }]);
const remove = (id: string) => store.write([{ kind: "routine", id, value: null }]);
const setCount = async (name: string) => (await byName(name)).exercises[0]!.sets;

/** The person adds a set on the web. */
const addSet = (server: ReturnType<typeof fakeServer>, at = 0) => {
  const list = server.data.presets[at]!.exercises[0]!.sets;
  list.push({ ...list.at(-1)!, id: 90, set_number: list.length + 1 });
};

test("an empty phone gets the active plan with its routines in its order", async () => {
  const server = ppl();
  await pull(server);

  const got = await inOrder();
  expect(got.map((r) => r.name)).toEqual(["Push", "Pull", "Legs"]);
  expect(got.map((r) => r.folder)).toEqual(Array(3).fill("Push Pull Legs"));
  expect(got[0]!.exercises[0]).toMatchObject({ catalogId: BENCH, sets: 3, repsMax: 8 });
  expect(got[2]!.exercises[0]).toMatchObject({ catalogId: SQUAT });
  expect(await plan()).toEqual({
    start: "2026-12-01",
    order: got.map((r) => r.id),
    daysPerWeek: 3,
    mode: "in-order",
    weekday: {},
  });
  expect(nextRoutine((await plan())!, [], TODAY, null, got)?.routineId).toBe(got[0]!.id);
  expect(await store.link(ACCOUNT, "routine", got[0]!.id)).toEqual({
    serverId: "1",
    state: "linked",
    sentChange: 1,
    revision: null,
    original: server.data.presets[0],
  });
  expect(await store.link(ACCOUNT, "plan", "current")).toEqual({
    serverId: "7",
    state: "linked",
    sentChange: 1,
    revision: null,
    original: server.data.plans[0],
  });
  for (const kind of ["routine", "plan"] as const) {
    expect(await store.waiting(ACCOUNT, kind)).toEqual([]);
  }
});

test("a second run adds nothing", async () => {
  const server = ppl();
  await pull(server);
  const before = await store.rows();
  await pull(server);
  expect(await store.rows()).toEqual(before);
});

test("a preset that this app made before comes in with its old routine id", async () => {
  const server = fakeServer({
    exercises,
    presets: [preset(4, "Push", "mine\nSparkyLifting old-push")],
    plans: [template("SparkyLifting", [4], { description: "SparkyLifting, 4 days a week" })],
  });
  await pull(server);
  expect(await routines()).toMatchObject([{ id: "old-push", folder: null }]);
  expect(await plan()).toMatchObject({ order: ["old-push"], daysPerWeek: 4 });
});

test("a copy of our preset, made on the web, is a routine of its own", async () => {
  const server = fakeServer({
    exercises,
    presets: [
      preset(9, "Push copy", "SparkyLifting old-push"),
      preset(4, "Push", "SparkyLifting old-push"),
    ],
    plans: [template("Plan", [4, 9])],
  });
  await pull(server);
  const got = await inOrder();
  expect(got.map((r) => r.name)).toEqual(["Push", "Push copy"]);
  expect(got[0]!.id).toBe("old-push");
  expect(got[1]!.id).not.toBe("old-push");
});

const day = (id: number, day_of_week: number, presetId: number) => ({
  id,
  day_of_week,
  session_index: null,
  sort_order: id,
  workout_preset_id: presetId,
  sets: [],
});

const week = (...assignments: ReturnType<typeof day>[]) => {
  const server = ppl();
  server.data.plans = [
    template("Week", [], {
      schedule_type: "weekly",
      description: "SparkyLifting, 2 days a week",
      assignments,
    }),
  ];
  return server;
};

test("a weekly plan is fixed on its days", async () => {
  await pull(week(day(0, 4, 1), day(1, 1, 2)));
  const [push, pulls] = await Promise.all([byName("Push"), byName("Pull")]);
  expect(await plan()).toMatchObject({
    mode: "fixed",
    order: [pulls.id, push.id],
    weekday: { [push.id]: 4, [pulls.id]: 1 },
    daysPerWeek: 2,
  });
});

test.each([
  ["two days", 4],
  ["one day", 1],
])("a weekly plan with a routine twice, on %s, keeps every place", async (_, second) => {
  const server = week(day(0, second, 1), day(1, 3, 2), day(2, 1, 1), day(3, 0, 3));
  await pull(server);
  const [push, pulls, legs] = await Promise.all(["Push", "Pull", "Legs"].map(byName));
  const places = second === 4 ? [push, pulls, push, legs] : [push, push, pulls, legs];
  expect(await plan()).toEqual({
    start: "2026-12-01",
    order: places.map((r) => r!.id),
    daysPerWeek: 4,
    mode: "in-order",
    weekday: {},
  });

  // After an edit every place is sent
  await store.write([{ kind: "plan", id: "current", value: { ...(await plan())!, start: TODAY } }]);
  await pushPlan(store, server, ACCOUNT, TODAY);
  expect(server.data.plans[0]!.assignments!.map((a) => a.workout_preset_id)).toEqual(
    second === 4 ? [1, 2, 1, 3] : [1, 1, 2, 3],
  );
});

test("days that were changed come back for a week with a routine twice", async () => {
  const server = week(day(0, 4, 1), day(1, 3, 2), day(2, 1, 1));
  await pull(server);
  const got = (await plan())!;
  await store.write([{ kind: "plan", id: "current", value: { ...got, daysPerWeek: 5 } }]);
  await pushPlan(store, server, ACCOUNT, TODAY);
  expect(server.data.plans[0]!.schedule_type).toBe("weekly");

  db.close();
  db = createRawTestDb();
  store = await openStore(db);
  await pull(server);
  expect(await plan()).toMatchObject({ mode: "in-order", daysPerWeek: 5 });
});

test("a plan without a preset of ours is passed over for the next one", async () => {
  const server = ppl();
  server.data.plans = [template("Empty", [], { id: 6 }), ...server.data.plans];
  await pull(server);
  expect((await plan())?.order).toHaveLength(3);
});

test.each(["live", "deleted"])("a phone with a %s plan takes no other one", async (state) => {
  const own: Plan = { start: TODAY, order: [], daysPerWeek: 2, mode: "in-order", weekday: {} };
  await store.write([{ kind: "plan", id: "current", value: own }]);
  if (state === "deleted") await store.write([{ kind: "plan", id: "current", value: null }]);
  const server = ppl();
  await pull(server);
  expect(await plan()).toEqual(state === "live" ? own : null);
  expect(await routines()).toEqual([]);
});

test("a plan made while the request runs stays, and nothing comes in", async () => {
  const own: Plan = { start: TODAY, order: [], daysPerWeek: 2, mode: "in-order", weekday: {} };
  const server = ppl();
  await pullPlan(
    store,
    {
      ...server,
      presets: async () => {
        await store.write([{ kind: "plan", id: "current", value: own }]);
        return server.presets();
      },
    },
    ACCOUNT,
    TODAY,
  );
  expect(await plan()).toEqual(own);
  expect(await routines()).toEqual([]);
});

test("a deleted routine doesn't come back", async () => {
  await save({ id: "old-push", name: "Push", folder: null, sport: "lift", exercises: [] });
  await remove("old-push");
  const server = fakeServer({
    exercises,
    presets: [preset(4, "Push", "SparkyLifting old-push"), preset(5, "Pull")],
    plans: [template("Plan", [4, 5])],
  });
  await pull(server);
  expect((await routines()).map((r) => r.name)).toEqual(["Pull"]);
  expect((await plan())?.order).toEqual([(await byName("Pull")).id]);
  expect((await plan())?.daysPerWeek).toBe(1);
});

test("a linked preset changed on the web from 3 to 4 sets shows 4 here", async () => {
  const server = ppl();
  await pull(server);
  expect(await setCount("Push")).toBe(3);
  addSet(server);
  server.data.presets[0]!.name = "Push day";
  await pull(server);
  expect(await setCount("Push day")).toBe(4);
  expect((await byName("Push day")).folder).toBe("Push Pull Legs");
  const { id } = await byName("Push day");
  expect(await store.link(ACCOUNT, "routine", id)).toMatchObject({
    sentChange: 2,
    original: server.data.presets[0],
  });
  expect(await store.waiting(ACCOUNT, "routine")).toEqual([]);
});

test("what the web can't say stays as the routine has it, such as its step", async () => {
  const server = ppl();
  await pull(server);
  const push = await byName("Push");
  await save({ ...push, exercises: [{ ...push.exercises[0]!, stepKg: 1.25 }] });
  await store.write(
    [],
    [
      {
        account: ACCOUNT,
        kind: "routine",
        id: push.id,
        link: { ...(await store.link(ACCOUNT, "routine", push.id))!, sentChange: 2 },
      },
    ],
  );
  server.data.presets[0]!.exercises[0]!.increment_type = "reps";
  server.data.presets[0]!.exercises[0]!.increment_value = 1;
  addSet(server);
  await pull(server);
  expect((await byName("Push")).exercises[0]).toMatchObject({ sets: 4, stepKg: 1.25 });
});

test("a change on the phone that wasn't sent stays", async () => {
  const server = ppl();
  await pull(server);
  const mine = { ...(await byName("Push")), name: "My push" };
  await save(mine);
  addSet(server);
  await pull(server);
  expect(await byName("My push")).toEqual(mine);
  expect((await store.waiting(ACCOUNT, "routine")).map((w) => w.id)).toEqual([mine.id]);
});

test.each(["changed", "deleted"])(
  "a routine that is %s while the request runs stays so",
  async (what) => {
    const server = ppl();
    await pull(server);
    const push = await byName("Push");
    addSet(server);
    addSet(server, 1);
    await pullPlan(
      store,
      {
        ...server,
        presets: async () => {
          if (what === "changed") await save({ ...push, name: "My push" });
          else await remove(push.id);
          return server.presets();
        },
      },
      ACCOUNT,
      TODAY,
    );
    expect(await store.get("routine", push.id)).toEqual(
      what === "changed" ? { ...push, name: "My push" } : null,
    );
    expect(await store.link(ACCOUNT, "routine", push.id)).toMatchObject({ sentChange: 1 });
    expect(await setCount("Pull")).toBe(4);
  },
);

test("a linked preset that is gone becomes `kept`, and its routine stays", async () => {
  const server = ppl();
  await pull(server);
  const push = await byName("Push");
  server.data.presets.splice(0, 1);
  await pull(server);
  expect(await byName("Push")).toEqual(push);
  expect(await store.link(ACCOUNT, "routine", push.id)).toMatchObject({
    serverId: "1",
    state: "kept",
    sentChange: 1,
  });
});

const GZCLP = "GZCLP heavy lift, starts at 85 kg since 2026-12-01T10:00:00.000Z";
const gzclp = () =>
  fakeServer({
    exercises,
    presets: [
      preset(
        4,
        "Heavy",
        "SparkyLifting old-heavy",
        entry("s-squat", { progression_mode: "manual", sets: sets(3, GZCLP) }),
      ),
    ],
    plans: [template("SparkyLifting", [4])],
  });

test("a GZCLP routine comes back with its start of 85 kg", async () => {
  await pull(gzclp());
  expect((await byName("Heavy")).exercises[0]!.program).toEqual({ kind: "t1" });
  expect(await store.get("program", `old-heavy:${SQUAT}`)).toMatchObject({
    start: { kg: 85 },
    from: "2026-12-01T10:00:00.000Z",
  });
});

test("a start that the phone has stays", async () => {
  const mine = { start: { kg: 90 }, from: "2026-11-01T10:00:00.000Z" };
  await store.write([{ kind: "program", id: `old-heavy:${SQUAT}`, value: mine }]);
  await pull(gzclp());
  expect(await store.get("program", `old-heavy:${SQUAT}`)).toEqual(mine);
  expect(await routines()).toHaveLength(1);
});

test("a routine that the phone has without a link stays, and gets one", async () => {
  const mine: Routine = {
    id: "old-push",
    name: "My push",
    folder: null,
    sport: "lift",
    exercises: [routineExercise(byId(BENCH)!)],
  };
  await save(mine);
  const server = fakeServer({
    exercises,
    presets: [preset(4, "Push", "SparkyLifting old-push")],
    plans: [template("Plan", [4])],
  });
  await pull(server);
  expect(await routines()).toEqual([mine]);
  expect((await plan())?.order).toEqual(["old-push"]);
  expect(await store.link(ACCOUNT, "routine", "old-push")).toMatchObject({
    serverId: "4",
    sentChange: 0,
  });
});

/** Two of the server that are one of ours. Only the first is linked. */
const twins = [
  ...exercises,
  toServerExercise({ id: "s-hevy", name: "Bench Press (Barbell)", source: "Hevy" }),
];

test("the other one of two equal exercises keeps its place in a routine", async () => {
  await store.write(
    [],
    [
      {
        account: ACCOUNT,
        kind: "own-exercise",
        id: BENCH,
        link: {
          serverId: "s-bench",
          state: "linked",
          sentChange: 0,
          revision: null,
          original: null,
        },
      },
    ],
  );
  const server = fakeServer({
    exercises: twins,
    presets: [preset(1, "Push", null, entry("s-hevy"))],
    plans: [template("Plan", [1])],
  });
  await pull(server);
  expect((await byName("Push")).exercises).toMatchObject([{ catalogId: BENCH }]);
  expect(await store.list("own-exercise")).toEqual([]);
});

test("an edit of the other one of two equal exercises keeps what the web has", async () => {
  const link = (serverId: string) => ({
    serverId,
    state: "linked" as const,
    sentChange: 0,
    revision: null,
    original: null,
  });
  await store.write(
    [],
    [{ account: ACCOUNT, kind: "own-exercise", id: BENCH, link: link("s-bench") }],
  );
  const warmUp = { id: 80, set_number: 1, set_type: "warmup", reps: 5, weight: 40, rest_time: 60 };
  const theirs = sets(3).map((s) => ({ ...s, set_number: s.set_number + 1, weight: 80 }));
  const server = fakeServer({
    exercises: twins,
    presets: [preset(1, "Push", null, entry("s-hevy", { sets: [warmUp, ...theirs] }))],
    plans: [template("Plan", [1])],
  });
  await pull(server);
  await save({ ...(await byName("Push")), name: "My push" });
  await pushRoutines(store, server, ACCOUNT);

  const [sent] = server.data.presets[0]!.exercises;
  expect(sent!.exercise_id).toBe("s-hevy");
  expect(sent!.sets.map((s) => [s.set_type, s.weight])).toEqual([
    ["warmup", 40],
    ["normal", 80],
    ["normal", 80],
    ["normal", 80],
  ]);
});

test("an exercise whose link doesn't name our key is found by what it is", async () => {
  await store.write(
    [],
    [
      {
        account: ACCOUNT,
        kind: "own-exercise",
        id: "other",
        link: { serverId: "s-hevy", state: "kept", sentChange: 0, revision: null, original: null },
      },
    ],
  );
  const server = fakeServer({
    exercises: twins,
    presets: [preset(1, "Push", null, entry("s-hevy"))],
    plans: [template("Plan", [1])],
  });
  await pull(server);
  expect((await byName("Push")).exercises).toMatchObject([{ catalogId: BENCH }]);
});

test("a preset with an exercise that the server doesn't list is left out", async () => {
  const server = ppl();
  server.data.presets[1] = preset(2, "Pull", null, entry("s-hidden"));
  await pull(server);
  expect((await inOrder()).map((r) => r.name)).toEqual(["Push", "Legs"]);
});

test("a link that can't be read is not written over", async () => {
  await save({ id: "old-push", name: "Push", folder: null, sport: "lift", exercises: [] });
  await store.write(
    [],
    [
      {
        account: ACCOUNT,
        kind: "routine",
        id: "old-push",
        link: { serverId: "2", state: "linked", sentChange: 1, revision: null, original: {} },
      },
    ],
  );
  await db.run("UPDATE store_links SET original = '{'");
  const server = fakeServer({
    exercises,
    presets: [preset(4, "Push copy", "SparkyLifting old-push")],
    plans: [template("Plan", [4])],
  });
  await pull(server);
  expect((await plan())?.order).not.toContain("old-push");
  expect(await db.all("SELECT server_id FROM store_links WHERE id = 'old-push'")).toEqual([
    { server_id: "2" },
  ]);
});
