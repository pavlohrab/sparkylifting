/** Finish of an empty workout says what the routine with the exercise does next, as its card. */
import { byId } from "../src/catalog/types";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine } from "../src/core/routineTypes";
import type { Feel, WorkoutRecord } from "../src/core/workoutTypes";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-29";
const NEXT = "2027-01-01";
const BENCH = "barbell-bench-press";
const bench = { ...routineExercise(byId(BENCH)!), sets: 3, repsMin: 8, repsMax: 12 };
const routineOf = (id: string): Routine => ({
  ...{ id, name: id, folder: null, sport: "lift", exercises: [bench] },
});
const sets = (count: number, kg: number, reps: number) =>
  Array.from({ length: count }, () => ({ kg, reps, seconds: null }));

function past(routineId: string, date: string, kg: number): WorkoutRecord {
  const asked = sets(3, kg, 12);
  const none = { warmup: false, setType: null, meters: null, restSeconds: null };
  const times = { rir: null, rpe: null, startedAt: null, completedAt: null };
  return {
    ...{ id: `${routineId} ${date}`, date, name: "w", sport: "lift", routineId, feel: "ok" },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z`, pain: false },
    exercises: [
      {
        ...{ entryId: date, key: BENCH, name: "Bench press", supersetGroup: null, state: null },
        ...{ program: false, planned: 3, asked, full: asked, pain: null },
        sets: asked.map((set) => ({ ...set, ...none, ...times })),
      },
    ],
  };
}

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
beforeEach(async () => {
  jest.useFakeTimers({
    now: Date.parse(`${TODAY}T10:00:00.000Z`),
    doNotFake: ["nextTick", "setImmediate"],
  });
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => {
  db.close();
  jest.useRealTimers();
});

const add = (kind: "routine" | "workout", values: { id: string }[]) =>
  store.write(values.map((value) => ({ kind, id: value.id, value })));

const service = () => liveWorkout(store, liveBody(store, mockExercises()));

/** Finish of an empty workout with these sets, and the same from the preview. */
async function finishEmpty(done: ReturnType<typeof sets>, feel: Feel = "ok", repeat = false) {
  const workouts = service();
  const empty: Routine = { id: "empty", name: "New", folder: null, sport: "lift", exercises: [] };
  await workouts.start(empty, TODAY, []);
  await workouts.add({ ...bench, sets: done.length }, TODAY, false);
  await workouts.change((r) => ({
    ...r,
    session: {
      ...r.session,
      exercises: r.session.exercises.map((live) => ({
        ...live,
        sets: live.sets.map((set, i) => ({
          ...{ ...set, ...done[i] },
          completedAt: new Date().toISOString(),
        })),
      })),
    },
  }));
  const answers = { feel, hurt: [], repeat: repeat ? [BENCH] : [] };
  const preview = await workouts.preview(answers, TODAY);
  const { targets } = await workouts.finish(answers, TODAY);
  expect(targets).toEqual(preview);
  return targets[BENCH]!;
}
const card = async (id: string) =>
  (await service().prepare(routineOf(id), NEXT, [])).targets[BENCH]!;

describe("Finish of an empty workout with an exercise of a routine", () => {
  beforeEach(async () => {
    await add("routine", [routineOf("A")]);
    await add("workout", [past("A", "2026-12-20", 40)]);
  });

  it.each([
    ["one step up", sets(1, 60, 9), "ok" as const, 42.5],
    ["more, with all sets", sets(3, 60, 9), "ok" as const, 60],
    ["not up when it felt too hard", sets(3, 60, 9), "hard" as const, 40],
    ["down after lighter work", sets(3, 35, 9), "ok" as const, 35],
  ])("says what the card says: %s", async (_name, done, feel, kg) => {
    const said = await finishEmpty(done, feel);
    const { sets: next, why } = await card("A");
    expect(said.sets).toEqual(next);
    expect(said.why).toBe(why);
    expect(said.sets.map((set) => set.kg)).toEqual([kg, kg, kg]);
  });

  it("says the same after sets that were chosen to repeat", async () => {
    const said = await finishEmpty(sets(2, 45, 9), "ok", true);
    expect(said.sets).toEqual((await card("A")).sets);
  });

  it("says the same after the second of two that are alike", async () => {
    await finishEmpty(sets(1, 60, 9));
    jest.setSystemTime(Date.parse(`${TODAY}T15:00:00.000Z`));
    const said = await finishEmpty(sets(1, 60, 9));
    expect(said.sets).toEqual((await card("A")).sets);
    expect(said.sets[0]!.kg).toBe(42.5);
  });

  it("speaks of the empty workout when it changes nothing for the routine", async () => {
    const said = await finishEmpty(sets(2, 20, 20));
    expect(said.sets.map(({ kg }) => kg)).not.toContain(42.5);
    expect(said.sets).toHaveLength(2);
  });
});

describe("two routines with the exercise", () => {
  beforeEach(async () => {
    await add("routine", [routineOf("A"), routineOf("B")]);
    await add("workout", [past("A", "2026-12-20", 40), past("B", "2026-12-22", 50)]);
  });

  it("takes the one done the longest ago without a plan", async () => {
    const said = await finishEmpty(sets(1, 70, 9));
    expect(said.sets).toEqual((await card("A")).sets);
    expect(said.sets[0]!.kg).toBe(42.5);
  });

  it("takes the next one of the plan", async () => {
    const plan = { start: "2026-12-21", order: ["B", "A"], daysPerWeek: 2, mode: "in-order" };
    await store.write([{ kind: "plan", id: "current", value: { ...plan, weekday: {} } }]);
    expect((await finishEmpty(sets(1, 70, 9))).sets[0]!.kg).toBe(42.5);
    await store.write([
      { kind: "plan", id: "current", value: { ...plan, start: "2026-12-23", weekday: {} } },
    ]);
    expect((await finishEmpty(sets(1, 70, 9))).sets).toEqual((await card("B")).sets);
  });
});

it("speaks of the empty workout without a routine", async () => {
  const said = await finishEmpty(sets(1, 60, 9));
  expect(said.sets).toHaveLength(1);
  expect(said.sets[0]!.kg).toBe(60);
});

it("reads the log no more often with six routines than with one", async () => {
  const ids = ["A", "B", "C", "D", "E", "F"];
  await add("routine", ids.map(routineOf));
  await add(
    "workout",
    ids.map((id, i) => past(id, `2026-12-1${i}`, 40)),
  );
  const list = jest.spyOn(store, "list");
  await finishEmpty(sets(2, 20, 20));
  // Finish and its preview, which each read it before and after saving as well
  expect(list.mock.calls.filter(([kind]) => kind === "workout").length).toBeLessThan(20);
});
