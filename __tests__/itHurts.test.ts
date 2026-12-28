import { byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { type Body, type Mark, musclesOf } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import { addSet, changeSet, removeExercise, removeSet, tick, untick } from "../src/core/running";
import type { LiveExercise } from "../src/core/running";
import type { TargetSet } from "../src/core/targetTypes";
import type { DoneSet, FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import { finishWorkout } from "../src/services/finishRecord";
import { liveBody, markChanges } from "../src/services/liveBody";
import { liveWorkout, runningDay } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Running, WorkoutServices } from "../src/services/workoutTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const TOMORROW = "2026-12-28";
const NOW = "2026-12-27T10:05:00.000Z";
const BENCH = "barbell-bench-press";
const DUMBBELL = "dumbbell-bench-press";
const HELPED = "assisted-pull-up";
const PLANK = "plank";
const SHOULDER: Muscle[] = ["front-delts", "side-delts", "rear-delts", "rotator-cuff"];
const LIGHTER = "Lighter now, because it hurts.";

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});
const setsOf = (kg: number, reps: number, count = 3): TargetSet[] =>
  Array.from({ length: count }, () => ({ kg, reps, seconds: null }));

/** A workout a week ago. */
function before(key: string, asked: TargetSet[]): WorkoutRecord {
  const sets = asked.map((set): DoneSet => ({
    ...{ ...set, warmup: false, setType: null, meters: null, restSeconds: null },
    ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
  }));
  return {
    ...{ id: `before-${key}`, date: "2026-12-20", name: "Upper", sport: "lift", routineId: "r1" },
    ...{ startedAt: "2026-12-20T10:00:00.000Z", finishedAt: "2026-12-20T11:00:00.000Z" },
    ...{ feel: "ok", pain: false },
    exercises: [
      {
        ...{ entryId: "e1", key, name: key, supersetGroup: null, pain: null, state: null },
        ...{ program: false, planned: 3, asked, full: asked, sets },
      },
    ],
  };
}

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
const alarm = { set: jest.fn(), exact: jest.fn(), openExactSettings: jest.fn() };
const bodyOf = () => liveBody(store, mockExercises());
const service = () => liveWorkout(store, bodyOf(), alarm);

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
  // The person did these a week ago and wants the same sets again
  await repeat(BENCH, setsOf(62.5, 6));
  await repeat(HELPED, setsOf(30, 8));
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  db.close();
});

async function repeat(key: string, sets: TargetSet[]): Promise<void> {
  const workout = before(key, sets);
  await store.write([
    { kind: "workout", id: workout.id, value: workout },
    { kind: "hold", id: key, value: { sets, reason: "repeat" } },
  ]);
}
async function started(...exercises: RoutineExercise[]): Promise<WorkoutServices> {
  const lifting = service();
  jest.useFakeTimers({ now: new Date(NOW), doNotFake: ["nextTick", "setImmediate"] });
  expect(await lifting.start(routineOf(...exercises), TODAY, [])).toEqual({ state: "started" });
  return lifting;
}
function runningOf(lifting: WorkoutServices): Running {
  const running = lifting.running();
  if (!running) throw new Error("Nothing is running");
  return running;
}
function find(lifting: WorkoutServices, key: string): LiveExercise {
  const found = runningOf(lifting).session.exercises.find((e) => e.key === key);
  if (!found) throw new Error(`No ${key}`);
  return found;
}
const openIds = (lifting: WorkoutServices, key: string) =>
  find(lifting, key)
    .sets.filter(({ completedAt }) => completedAt === null)
    .map(({ id }) => id);
const tickNext = (lifting: WorkoutServices, key: string, at = NOW) => {
  const id = openIds(lifting, key)[0] ?? "";
  return lifting.change((r) => ({ ...r, session: tick(r.session, id, at) }));
};
const type = (lifting: WorkoutServices, key: string, kg: number) =>
  lifting.change((r) => ({
    ...r,
    session: openIds(lifting, key).reduce((s, id) => changeSet(s, id, { kg }), r.session),
  }));
const kgs = (lifting: WorkoutServices, key: string) => find(lifting, key).sets.map(({ kg }) => kg);
const openMarks = async (): Promise<Mark[]> => (await bodyOf().read(TODAY)).marks;
const hurtMuscles = async () => (await openMarks()).map(({ muscle }) => muscle).sort();
const savedRow = () => store.get<Running>("running", "current");
const nextOf = async (lifting: WorkoutServices, e: RoutineExercise, day = TOMORROW) =>
  (await lifting.prepare(routineOf(e), day, [])).targets[e.catalogId ?? ""]?.sets.map(
    ({ kg }) => kg,
  );

const OK: FinishAnswers = { feel: "ok", hurt: "no", repeat: [] };
/** As Finish will do it. */
async function finish(lifting: WorkoutServices): Promise<WorkoutRecord> {
  const now = { day: TODAY, at: "2026-12-27T11:00:00.000Z" };
  const body: Body = await bodyOf().read(TODAY);
  const { record, holds, marks } = finishWorkout(runningOf(lifting), OK, body, now);
  await store.write([
    { kind: "workout", id: record.id, value: record },
    ...Object.entries(holds).map(([id, value]) => ({ kind: "hold" as const, id, value })),
    ...markChanges(marks),
    { kind: "running", id: "current", value: null },
  ]);
  return record;
}
/** Without the marks, so that only the pain in the log makes the next weight lighter. */
async function healAll() {
  await bodyOf().unmark(SHOULDER, { day: TODAY, at: "2026-12-27T12:00:00.000Z" });
}

describe("It hurts", () => {
  it("makes the open sets lighter, marks the muscles and is in the row", async () => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    await tickNext(lifting, BENCH);
    expect(kgs(lifting, BENCH)).toEqual([62.5, 62.5, 62.5]);
    const target = runningOf(lifting).day.targets[BENCH];
    const { rest } = runningOf(lifting).session;
    const plank = find(lifting, PLANK);

    await lifting.hurts(BENCH, "shoulder", TODAY);
    expect(find(lifting, BENCH).sets).toMatchObject([
      { kg: 62.5, reps: 6, completedAt: NOW },
      { kg: 55, reps: 6, completedAt: null },
      { kg: 55, reps: 6, completedAt: null },
    ]);
    expect(await hurtMuscles()).toEqual([...SHOULDER].sort());
    expect((await openMarks()).every(({ kind }) => kind === "hurt")).toBe(true);
    expect(runningOf(lifting).day.targets[BENCH]).toEqual({
      ...{ ...target, why: LIGHTER, from: "pain", pains: 1 },
    });
    expect(runningOf(lifting).session.rest).toEqual(rest);
    expect(find(lifting, PLANK)).toEqual(plank);

    const again = service();
    expect(await again.resume()).toBe("resumed");
    expect(again.running()).toEqual(lifting.running());
    expect(again.running()?.hurt).toMatchObject([
      { key: BENCH, name: lift(BENCH).name, area: "shoulder", pain: { after: 1 } },
    ]);
    expect(again.running()?.hurt[0]?.pain.bar).toEqual(setsOf(62.5, 6, 1));
  });

  it("is one write with the marks", async () => {
    const lifting = await started(lift(BENCH));
    const write = jest.spyOn(store, "write");
    await lifting.hurts(BENCH, "shoulder", TODAY);
    expect(write.mock.calls.map(([changes]) => changes.map(({ kind }) => kind))).toEqual([
      ["running", "mark", "mark", "mark", "mark"],
    ]);
  });

  it("goes by the open sets as they were typed when none is done", async () => {
    const lifting = await started(lift(BENCH));
    await type(lifting, BENCH, 40);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    expect(kgs(lifting, BENCH)).toEqual([35, 35, 35]);
    expect(runningOf(lifting).hurt[0]?.pain).toEqual({ after: 0, bar: setsOf(40, 6) });
    await healAll();
    expect(await nextOf(lifting, lift(BENCH))).toEqual([35, 35, 35]);
  });

  it("gives more help on an assisted machine", async () => {
    const lifting = await started(lift(HELPED));
    expect(kgs(lifting, HELPED)).toEqual([30, 30, 30]);
    await lifting.hurts(HELPED, "arm", TODAY);
    expect(kgs(lifting, HELPED)).toEqual([35, 35, 35]);
    const why = "More help now, because it hurts.";
    expect(runningOf(lifting).day.targets[HELPED]?.why).toBe(why);
  });

  it("gives fewer reps or seconds without a weight", async () => {
    await repeat("push-up", setsOf(0, 12));
    const plank = [1, 2, 3].map(() => ({ kg: 0, reps: null, seconds: 40 }));
    await repeat(PLANK, plank);
    const lifting = await started(lift("push-up"), lift(PLANK));
    await tickNext(lifting, "push-up");
    await lifting.hurts("push-up", "arm", TODAY);
    await lifting.hurts(PLANK, "back", TODAY);
    expect(find(lifting, "push-up").sets.map(({ reps }) => reps)).toEqual([12, 9, 9]);
    expect(find(lifting, PLANK).sets.map(({ seconds }) => seconds)).toEqual([30, 30, 30]);
    const { targets } = runningOf(lifting).day;
    expect(targets["push-up"]?.why).toBe("Fewer reps today, because it hurts.");
    expect(targets[PLANK]?.why).toBe("Shorter today, because it hurts.");
  });

  it("goes down once more at the second pain, which counts all sets until then", async () => {
    const lifting = await started(lift(BENCH, { sets: 4 }));
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    expect(kgs(lifting, BENCH)).toEqual([62.5, 55, 55, 55]);
    await tickNext(lifting, BENCH);
    const second = await lifting.hurts(BENCH, "shoulder", TODAY);
    // 10% under 55 kg is 49.5 kg, and the step is 2.5 kg
    expect(kgs(lifting, BENCH)).toEqual([62.5, 55, 47.5, 47.5]);
    expect(runningOf(lifting).hurt).toMatchObject([{ key: BENCH, pain: { after: 2 } }]);

    await second.undo();
    expect(kgs(lifting, BENCH)).toEqual([62.5, 55, 55, 55]);
    expect(runningOf(lifting).hurt).toMatchObject([{ key: BENCH, pain: { after: 1 } }]);
    expect(await hurtMuscles()).toEqual([...SHOULDER].sort());
  });

  it("goes down once more when it hurts again before the next set is done", async () => {
    const lifting = await started(lift(BENCH));
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    expect(kgs(lifting, BENCH)).toEqual([62.5, 47.5, 47.5]);
    expect(runningOf(lifting).hurt).toHaveLength(1);
    await finish(lifting);
    await healAll();
    expect(await nextOf(service(), lift(BENCH))).toEqual([47.5, 47.5, 47.5]);
  });

  it("doesn't forget the first pain when the second is at a heavier weight", async () => {
    const lifting = await started(lift(BENCH));
    await type(lifting, BENCH, 40);
    await lifting.hurts(BENCH, "knee", TODAY);
    expect(kgs(lifting, BENCH)).toEqual([35, 35, 35]);
    await type(lifting, BENCH, 60);
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "knee", TODAY);
    expect(kgs(lifting, BENCH)).toEqual([60, 35, 35]);
    // At 35 kg it hurts too. 10% less is 31.5 kg, and the step is 2.5 kg
    await lifting.hurts(BENCH, "knee", TODAY);
    expect(kgs(lifting, BENCH)).toEqual([60, 30, 30]);
    await finish(lifting);
    expect(await nextOf(service(), lift(BENCH))).toEqual([30, 30, 30]);
  });

  it("goes by the pain with fewer reps when both are at the smallest weight", async () => {
    await repeat(BENCH, setsOf(20, 8));
    const lifting = await started(lift(BENCH));
    await lifting.hurts(BENCH, "knee", TODAY);
    const more = openIds(lifting, BENCH);
    await lifting.change((r) => ({
      ...{ ...r, session: more.reduce((s, id) => changeSet(s, id, { reps: 14 }), r.session) },
    }));
    await lifting.hurts(BENCH, "knee", TODAY);
    expect(find(lifting, BENCH).sets.map(({ reps }) => reps)).toEqual([6, 6, 6]);
  });

  it("goes down again in 5/3/1 when a set that was lighter already hurts too", async () => {
    await repeat(
      BENCH,
      [52.5, 60, 67.5].flatMap((kg) => setsOf(kg, 5, 1)),
    );
    const w531 = lift(BENCH, { program: { kind: "w531" } });
    const lifting = await started(w531);
    await tickNext(lifting, BENCH);
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "knee", TODAY);
    expect(kgs(lifting, BENCH)).toEqual([52.5, 60, 52.5]);
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "knee", TODAY);
    // 10% under 52.5 kg is 47.25 kg, and the step is 2.5 kg
    expect(Math.max(...((await nextOf(lifting, w531)) ?? []))).toBe(45);
    await finish(lifting);
    expect(Math.max(...((await nextOf(service(), w531)) ?? []))).toBe(45);
  });

  it("counts a correction of the set that hurt the second time in 5/3/1", async () => {
    await repeat(
      BENCH,
      [52.5, 60, 67.5].flatMap((kg) => setsOf(kg, 5, 1)),
    );
    const w531 = lift(BENCH, { program: { kind: "w531" } });
    const lifting = await started(w531);
    await tickNext(lifting, BENCH);
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "knee", TODAY);
    const third = openIds(lifting, BENCH)[0] ?? "";
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "knee", TODAY);
    // It was 40 kg that was lifted, and 10% under it is 36 kg
    await lifting.change((r) => ({ ...r, session: changeSet(r.session, third, { kg: 40 }) }));
    expect(Math.max(...((await nextOf(lifting, w531)) ?? []))).toBe(35);
    await finish(lifting);
    expect(Math.max(...((await nextOf(service(), w531)) ?? []))).toBe(35);
  });

  it("makes a set that comes in later as light, but lets a person type more", async () => {
    const lifting = await started(lift(BENCH, { sets: 1 }));
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    await lifting.change((r) => ({ ...r, session: addSet(r.session, BENCH, "new") }));
    expect(kgs(lifting, BENCH)).toEqual([62.5, 55]);
    await type(lifting, BENCH, 57.5);
    expect(kgs(lifting, BENCH)).toEqual([62.5, 57.5]);
  });

  it("throws for an exercise that isn't there, and changes nothing", async () => {
    const lifting = await started(lift(BENCH));
    const was = lifting.running();
    await expect(lifting.hurts("squat", "knee", TODAY)).rejects.toThrow("squat");
    expect(lifting.running()).toBe(was);
    await expect(service().hurts(BENCH, "shoulder", TODAY)).rejects.toThrow();
  });

  it("keeps the pain and the marks when the write fails, and tries once more", async () => {
    const lifting = await started(lift(BENCH));
    const write = jest.spyOn(store, "write").mockRejectedValue(new Error("disk full"));
    await lifting.hurts(BENCH, "shoulder", TODAY);
    expect(kgs(lifting, BENCH)).toEqual([55, 55, 55]);
    write.mockRestore();
    expect(await openMarks()).toEqual([]);
    expect((await savedRow())?.hurt).toEqual([]);
    await jest.advanceTimersByTimeAsync(5000);
    expect(await savedRow()).toEqual(lifting.running());
    expect(await hurtMuscles()).toEqual([...SHOULDER].sort());
  });

  it("keeps a tick that comes at the same moment", async () => {
    const lifting = await started(lift(BENCH));
    await Promise.all([lifting.hurts(BENCH, "shoulder", TODAY), tickNext(lifting, BENCH)]);
    expect(find(lifting, BENCH).sets[0]?.completedAt).toBe(NOW);
    expect(kgs(lifting, BENCH).slice(1)).toEqual([55, 55]);
    expect(await savedRow()).toEqual(lifting.running());
  });

  it("marks a muscle that is unmarked on the body at the same moment", async () => {
    const lifting = await started(lift(BENCH));
    const body = bodyOf();
    await body.mark(SHOULDER, "hurt", { day: TODAY, at: "2026-12-27T08:00:00.000Z" });
    const unmarked = body.unmark(SHOULDER, { day: TODAY, at: NOW });
    await Promise.all([unmarked, lifting.hurts(BENCH, "shoulder", TODAY)]);
    expect(await hurtMuscles()).toEqual([...SHOULDER].sort());
  });

  it("gives the running workout as a day", async () => {
    const lifting = await started(lift(BENCH));
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    expect(runningDay(runningOf(lifting), BENCH)).toMatchObject({
      ...{ key: BENCH, date: TODAY, at: runningOf(lifting).session.startedAt, good: false },
      ...{ pain: { after: 1 }, planned: 3, asked: setsOf(62.5, 6), full: setsOf(62.5, 6) },
      sets: [{ kg: 62.5, reps: 6 }],
    });
  });
});

describe("Undo", () => {
  it("takes the weight, the marks and the pain back", async () => {
    const lifting = await started(lift(BENCH));
    await tickNext(lifting, BENCH);
    const was = lifting.running();
    const { undo } = await lifting.hurts(BENCH, "shoulder", TODAY);
    await undo();
    expect(lifting.running()).toEqual(was);
    expect(await savedRow()).toEqual(was);
    expect(await openMarks()).toEqual([]);
    expect(await nextOf(lifting, lift(BENCH))).toEqual([62.5, 62.5, 62.5]);
  });

  it("keeps what was done or typed since then", async () => {
    const lifting = await started(lift(BENCH));
    const { undo } = await lifting.hurts(BENCH, "shoulder", TODAY);
    await tickNext(lifting, BENCH);
    const id = openIds(lifting, BENCH)[0] ?? "";
    await lifting.change((r) => ({ ...r, session: changeSet(r.session, id, { kg: 50 }) }));
    await undo();
    expect(kgs(lifting, BENCH)).toEqual([55, 50, 62.5]);
  });

  it("brings back a soreness, and keeps a mark that was there or was changed", async () => {
    const from = { day: TODAY, at: "2026-12-27T08:00:00.000Z" };
    const body = bodyOf();
    await body.mark(["front-delts"], "sore", from);
    await body.mark(["side-delts"], "hurt", from);
    const lifting = await started(lift(BENCH));
    const { undo } = await lifting.hurts(BENCH, "shoulder", TODAY);
    expect((await openMarks()).every(({ kind }) => kind === "hurt")).toBe(true);
    await body.mark(["rear-delts"], "sore", { day: TODAY, at: "2026-12-27T10:30:00.000Z" });
    await undo();
    const kinds = Object.fromEntries((await openMarks()).map((mark) => [mark.muscle, mark.kind]));
    expect(kinds).toEqual({ "front-delts": "sore", "side-delts": "hurt", "rear-delts": "sore" });
  });

  it("keeps the marks that another pain needs", async () => {
    const lifting = await started(lift(BENCH), lift(DUMBBELL));
    const { undo } = await lifting.hurts(BENCH, "shoulder", TODAY);
    await lifting.hurts(DUMBBELL, "shoulder", TODAY);
    await undo();
    expect(runningOf(lifting).hurt.map(({ key }) => key)).toEqual([DUMBBELL]);
    expect(await hurtMuscles()).toEqual([...SHOULDER].sort());
  });

  it("keeps the marks of a first pain when the second is in another area", async () => {
    const lifting = await started(lift(BENCH), lift(DUMBBELL));
    const { undo } = await lifting.hurts(DUMBBELL, "shoulder", TODAY);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    await lifting.hurts(BENCH, "knee", TODAY);
    await undo();
    expect(await hurtMuscles()).toEqual(expect.arrayContaining(SHOULDER));
  });

  it("keeps a correction that was made before the Undo of a later pain", async () => {
    await repeat(
      BENCH,
      [52.5, 60, 67.5].flatMap((kg) => setsOf(kg, 5, 1)),
    );
    const w531 = lift(BENCH, { program: { kind: "w531" } });
    const lifting = await started(w531);
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "knee", TODAY);
    const second = openIds(lifting, BENCH)[0] ?? "";
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "knee", TODAY);
    const { undo } = await lifting.hurts(BENCH, "knee", TODAY);
    await lifting.change((r) => ({ ...r, session: changeSet(r.session, second, { kg: 30 }) }));
    await undo();
    // 10% under 30 kg is 27 kg
    expect(Math.max(...((await nextOf(lifting, w531)) ?? []))).toBe(25);
  });

  it("takes back a pain that couldn't be saved yet", async () => {
    const lifting = await started(lift(BENCH));
    const was = lifting.running();
    const write = jest.spyOn(store, "write").mockRejectedValue(new Error("disk full"));
    const { undo } = await lifting.hurts(BENCH, "shoulder", TODAY);
    write.mockRestore();
    await undo();
    await jest.advanceTimersByTimeAsync(5000);
    expect(await savedRow()).toEqual(was);
    expect(await openMarks()).toEqual([]);
  });
});

describe("an exercise that hurt and is no longer there", () => {
  it("stays in the pain after a swap", async () => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    await lifting.hurts(BENCH, "shoulder", TODAY);
    await lifting.swap(BENCH, lift("leg-press"), TODAY, false);
    expect(runningOf(lifting).hurt).toMatchObject([{ key: BENCH, area: "shoulder" }]);
    expect((await savedRow())?.hurt).toHaveLength(1);
  });

  // A knee, because a sore shoulder would leave bench press out
  it.each([false, true])("comes back lighter with add, as planned: %s", async (asPlanned) => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, asPlanned ? "shoulder" : "knee", TODAY);
    await lifting.change((r) => ({ ...r, session: removeExercise(r.session, BENCH) }));
    const added = await lifting.add(lift(BENCH), TODAY, asPlanned);
    expect(added).toMatchObject({ state: "added" });
    expect(kgs(lifting, BENCH)).toEqual([55, 55, 55]);
    expect(runningOf(lifting).day.targets[BENCH]?.why).toBe(LIGHTER);
  });

  it.each([false, true])("comes back lighter with a swap, as planned: %s", async (asPlanned) => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    await lifting.hurts(BENCH, asPlanned ? "shoulder" : "knee", TODAY);
    await lifting.swap(BENCH, lift("leg-press"), TODAY, false);
    const back = await lifting.swap("leg-press", lift(BENCH), TODAY, asPlanned);
    expect(back).toMatchObject({ state: "added" });
    expect(kgs(lifting, BENCH)).toEqual([55, 55, 55]);
  });

  it("goes by the sets that were done when it is removed after ticks", async () => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    await type(lifting, BENCH, 40);
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    await lifting.change((r) => ({ ...r, session: removeExercise(r.session, BENCH) }));
    const record = await finish(lifting);
    expect(record.exercises).toMatchObject([{ key: BENCH, sets: [], pain: { after: 0 } }]);
    await healAll();
    expect(await nextOf(service(), lift(BENCH))).toEqual([35, 35, 35]);
  });

  it("doesn't take the sets after it for those that hurt", async () => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    await type(lifting, BENCH, 40);
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "knee", TODAY);
    await lifting.change((r) => ({ ...r, session: removeExercise(r.session, BENCH) }));
    await lifting.add(lift(BENCH), TODAY, false);
    await type(lifting, BENCH, 50);
    for (let n = 0; n < 3; n++) await tickNext(lifting, BENCH);
    await finish(lifting);
    expect(await nextOf(service(), lift(BENCH))).toEqual([35, 35, 35]);
  });

  it("goes by the corrected weight of a set that is still there", async () => {
    const lifting = await started(lift(BENCH));
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "knee", TODAY);
    const id = find(lifting, BENCH).sets[0]?.id ?? "";
    await lifting.change((r) => ({ ...r, session: changeSet(r.session, id, { kg: 40 }) }));
    const record = await finish(lifting);
    expect(record.exercises[0]?.pain).toEqual({ after: 1, bar: [] });
    expect(await nextOf(service(), lift(BENCH))).toEqual([35, 35, 35]);
  });

  it("keeps a corrected weight when the exercise goes after that, and can still be undone", async () => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    await tickNext(lifting, BENCH);
    const { undo } = await lifting.hurts(BENCH, "knee", TODAY);
    const id = find(lifting, BENCH).sets[0]?.id ?? "";
    await lifting.change((r) => ({ ...r, session: changeSet(r.session, id, { kg: 40 }) }));
    await lifting.change((r) => ({ ...r, session: removeExercise(r.session, BENCH) }));
    expect(await nextOf(lifting, lift(BENCH))).toEqual([35, 35, 35]);
    await undo();
    expect(runningOf(lifting).hurt).toEqual([]);
  });

  it("goes by the set that hurt when its tick or the set is gone", async () => {
    for (const change of [untick, removeSet]) {
      const lifting = await started(lift(BENCH));
      await tickNext(lifting, BENCH);
      await lifting.hurts(BENCH, "knee", TODAY);
      const id = find(lifting, BENCH).sets[0]?.id ?? "";
      await lifting.change((r) => ({ ...r, session: change(r.session, id) }));
      await type(lifting, BENCH, 70);
      await tickNext(lifting, BENCH, "2026-12-27T10:20:00.000Z");
      const { pain } = runningDay(runningOf(lifting), BENCH);
      expect(pain?.after).toBe(0);
      expect(pain?.bar[0]).toEqual(setsOf(62.5, 6, 1)[0]);
      expect(await nextOf(lifting, lift(BENCH))).toEqual([55, 55, 55]);
      await lifting.discard();
      await store.write([
        {
          kind: "lost-pain",
          id: (await store.list<WorkoutRecord>("lost-pain"))[0]!.id,
          value: null,
        },
      ]);
    }
  });
});

describe("a workout that is thrown away", () => {
  it("keeps its pain, and the next weight is the one of the open sets", async () => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    const { id, startedAt } = runningOf(lifting).session;
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    expect(kgs(lifting, BENCH)).toEqual([62.5, 55, 55]);
    const workouts = await store.list("workout");
    const write = jest.spyOn(store, "write");
    await lifting.discard();
    expect(write).toHaveBeenCalledTimes(1);

    expect(await store.list("workout")).toEqual(workouts);
    expect(await store.list("lost-pain")).toMatchObject([
      {
        ...{ id, startedAt, date: TODAY, feel: null, routineId: null },
        exercises: [{ key: BENCH, sets: [], pain: { after: 0, bar: setsOf(62.5, 6, 1) } }],
      },
    ]);
    expect(await hurtMuscles()).toEqual([...SHOULDER].sort());
    await healAll();
    expect(await nextOf(service(), lift(BENCH))).toEqual([55, 55, 55]);
    expect((await bodyOf().trainingDays(TOMORROW, 7)).map(({ date }) => date)).not.toContain(TODAY);
  });

  it("keeps the pain of a swapped exercise, also of the first workout ever", async () => {
    const lifting = await started(lift(DUMBBELL), lift(PLANK));
    await type(lifting, DUMBBELL, 20);
    await lifting.hurts(DUMBBELL, "shoulder", TODAY);
    const open = kgs(lifting, DUMBBELL);
    expect(Math.max(...open)).toBeLessThan(20);
    await lifting.swap(DUMBBELL, lift("leg-press"), TODAY, false);
    await lifting.discard();
    expect(await store.list("lost-pain")).toMatchObject([
      {
        exercises: [
          { key: DUMBBELL, pain: { after: 0, bar: [{ kg: 20 }, { kg: 20 }, { kg: 20 }] } },
        ],
      },
    ]);
  });

  it("keeps each pain that was said at Finish, also one without its place", async () => {
    const lifting = await started(lift(BENCH), lift(PLANK));
    await lifting.change((r) => ({
      ...r,
      atFinish: {
        ...{ feel: "hard", repeat: [] },
        answer: { no: false, chosen: { [BENCH]: "shoulder", [PLANK]: null, "": "knee" } },
      },
    }));
    const write = jest.spyOn(store, "write");
    await lifting.discard();
    expect(write).toHaveBeenCalledTimes(1);

    const [lost] = await store.list<WorkoutRecord>("lost-pain");
    expect(lost).toMatchObject({ pain: true, feel: null });
    expect(lost!.exercises.map(({ key }) => key)).toEqual([BENCH, PLANK]);
    expect(lost!.exercises[0]).toMatchObject({ sets: [], pain: { after: 0 } });
    expect(lost!.exercises[0]!.pain!.bar.length).toBeGreaterThan(0);
    expect(await hurtMuscles()).toEqual(
      expect.arrayContaining([...SHOULDER, ...musclesOf("knee")]),
    );
  });

  it("writes a row for a pain at Finish that was no exercise", async () => {
    const lifting = await started(lift(BENCH));
    await lifting.change((r) => ({
      ...r,
      atFinish: { feel: null, repeat: [], answer: { no: false, chosen: { "": "knee" } } },
    }));
    await lifting.discard();
    expect(await store.list("lost-pain")).toMatchObject([{ pain: true, exercises: [] }]);
  });

  it("is thrown away when what was said at Finish can't be read", async () => {
    const lifting = await started(lift(BENCH));
    await lifting.change((r) => ({ ...r, atFinish: { feel: "hard" } as never }));
    await lifting.discard();
    expect(lifting.running()).toBeNull();
  });

  it("writes no such row without a pain, or after Undo", async () => {
    const lifting = await started(lift(BENCH));
    await lifting.discard();
    await lifting.start(routineOf(lift(BENCH)), TODAY, []);
    const { undo } = await lifting.hurts(BENCH, "shoulder", TODAY);
    await undo();
    await lifting.discard();
    expect(await store.list("lost-pain")).toEqual([]);
  });

  it("keeps the pain when the app was stopped before, or the write failed", async () => {
    const lifting = await started(lift(BENCH));
    await lifting.hurts(BENCH, "shoulder", TODAY);
    const again = service();
    await again.resume();
    await again.discard();
    expect(await store.list("lost-pain")).toHaveLength(1);

    const second = service();
    await second.start(routineOf(lift(PLANK)), TODAY, []);
    const write = jest.spyOn(store, "write").mockRejectedValue(new Error("disk full"));
    await second.hurts(PLANK, "arm", TODAY);
    await expect(second.discard()).rejects.toThrow("disk full");
    expect(runningOf(second).hurt).toHaveLength(1);
    write.mockRestore();
    await second.discard();
    expect(await store.list("lost-pain")).toHaveLength(2);
    expect(await hurtMuscles()).toEqual(expect.arrayContaining(["forearms"]));
  });
});

describe("the next workout", () => {
  it("has the weight that the open sets got", async () => {
    const lifting = await started(lift(BENCH));
    await tickNext(lifting, BENCH);
    await lifting.hurts(BENCH, "shoulder", TODAY);
    await tickNext(lifting, BENCH);
    await tickNext(lifting, BENCH);
    const record = await finish(lifting);
    expect(record.exercises[0]?.pain).toEqual({ after: 1, bar: [] });
    await healAll();
    expect(await nextOf(service(), lift(BENCH))).toEqual([55, 55, 55]);
  });
});
