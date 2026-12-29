/** A new exercise starts with a guess from another one. Nobody lifted it until a set is ticked. */
import { byId } from "../src/catalog/types";
import { firstWeight } from "../src/core/firstWeight";
import { guessedIds } from "../src/core/guess";
import { lighterKg } from "../src/core/loads";
import { NO_BODY } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import { changeSet, removeSet, tick } from "../src/core/running";
import type { DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { guessFor, withFirstWeights } from "../src/services/firstWeights";
import { lighterDay } from "../src/services/lighterStart";
import { liveBody, markChanges } from "../src/services/liveBody";
import { liveSettings } from "../src/services/liveSettings";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { WorkoutServices } from "../src/services/workoutTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const NEXT = "2026-12-31";
const NOW = "2026-12-27T10:05:00.000Z";
const SOURCE = "barbell-bench-press";
const NEW = "dumbbell-bench-press";
const OTHER = "cable-curl";

const lift = (id: string, more: Partial<RoutineExercise> = {}): RoutineExercise => ({
  ...routineExercise(byId(id)!),
  ...{ sets: 3, repsMin: 8, repsMax: 12 },
  ...more,
});
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});

const set = (kg: number, reps = 8): DoneSet => ({
  ...{ kg, reps, seconds: null, warmup: false, setType: null, meters: null, restSeconds: null },
  ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
});
/** A workout a week ago. */
const past: WorkoutRecord = {
  ...{ id: "w0", date: "2026-12-20", name: "Push", sport: "lift", routineId: "r0" },
  ...{ startedAt: "2026-12-20T10:00:00.000Z", finishedAt: "2026-12-20T11:00:00.000Z" },
  ...{ feel: "ok", pain: false },
  exercises: [
    {
      ...{ entryId: "e0", key: SOURCE, name: SOURCE, supersetGroup: null, pain: null },
      ...{ state: null, program: false, planned: 3, asked: null, full: null },
      sets: [set(60), set(60), set(60)],
    },
  ],
};
const GUESS = firstWeight({ key: NEW, repsMin: 8, stepKg: lift(NEW).stepKg }, [past], TODAY)!;
const NAME = byId(SOURCE)!.name;
const LINE = `First time. A light guess from your ${NAME}.`;

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;
const alarm = { set: jest.fn(), exact: jest.fn(), openExactSettings: jest.fn() };
const bodyOf = () => liveBody(store, mockExercises());
const service = () => liveWorkout(store, bodyOf(), alarm);

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
  await store.write([{ kind: "workout", id: past.id, value: past }]);
  jest.useFakeTimers({ now: new Date(NOW), doNotFake: ["nextTick", "setImmediate"] });
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});

async function started(...exercises: RoutineExercise[]): Promise<WorkoutServices> {
  const lifting = service();
  expect(await lifting.start(routineOf(...exercises), TODAY, [])).toEqual({ state: "started" });
  return lifting;
}
const find = (lifting: WorkoutServices, key = NEW) =>
  lifting.running()!.session.exercises.find((e) => e.key === key)!;
const kgs = (lifting: WorkoutServices, key = NEW) => find(lifting, key).sets.map(({ kg }) => kg);
const target = (lifting: WorkoutServices, key = NEW) => lifting.running()!.day.targets[key]!;
const tickSet = (lifting: WorkoutServices, at: number, key = NEW) =>
  lifting.change((r) => ({ ...r, session: tick(r.session, find(lifting, key).sets[at]!.id, NOW) }));
/** As the number pad does: the weight goes to the open sets after it too. */
const type = (lifting: WorkoutServices, kg: number) =>
  lifting.change((r) => ({
    ...r,
    session: find(lifting).sets.reduce(
      (s, one, i) => changeSet(s, one.id, { kg, kgTyped: i === 0, typed: true }),
      r.session,
    ),
  }));
async function finish(lifting: WorkoutServices): Promise<WorkoutRecord> {
  const { sessionId } = await lifting.finish({ feel: "ok", hurt: null, repeat: [] }, TODAY);
  return (await store.get<WorkoutRecord>("workout", sessionId))!;
}
const nextKgs = async (lifting: WorkoutServices) =>
  (await lifting.prepare(routineOf(lift(NEW)), NEXT, [])).targets[NEW]!.sets.map(({ kg }) => kg);
const three = (kg: number) => [kg, kg, kg];

describe("in a workout", () => {
  it("starts with the guess, its name and its line, and Train stays as it is", async () => {
    const lifting = await started(lift(NEW));
    expect(GUESS.kg).toBeGreaterThan(0);
    expect(kgs(lifting)).toEqual(three(GUESS.kg));
    expect(target(lifting)).toMatchObject({ first: NAME, why: LINE });
    const day = await lifting.prepare(routineOf(lift(NEW)), TODAY, []);
    expect(day.targets[NEW]!.sets.map(({ kg }) => kg)).toEqual(three(0));
  });

  it("saves what is shown with a tick, and kg 0 as what was asked", async () => {
    const lifting = await started(lift(NEW));
    await tickSet(lifting, 0);
    const [done] = (await finish(lifting)).exercises;
    expect(done!.sets.map(({ kg }) => kg)).toEqual([GUESS.kg]);
    expect(done!.asked!.map(({ kg }) => kg)).toEqual(three(0));
    expect(done!.full!.map(({ kg }) => kg)).toEqual(three(0));
  });

  it("saves a typed weight and not the guess", async () => {
    const lifting = await started(lift(NEW));
    await type(lifting, 30);
    await tickSet(lifting, 0);
    expect((await finish(lifting)).exercises[0]!.sets[0]!.kg).toBe(30);
    expect(await nextKgs(service())).toEqual(three(30));
  });

  it.each([
    ["3 of 3 sets", 3, GUESS.kg],
    ["2 of 3 sets", 2, GUESS.kg],
    ["a lighter weight", 3, GUESS.kg - 4],
    ["a heavier weight", 3, GUESS.kg + 4],
  ])("asks next time for what was lifted after %s", async (_, count, kg) => {
    const lifting = await started(lift(NEW));
    if (kg !== GUESS.kg) await type(lifting, kg);
    for (let at = 0; at < count; at++) await tickSet(lifting, at);
    await finish(lifting);
    expect(await nextKgs(service())).toEqual(three(kg));
  });

  it("is back after the app is stopped", async () => {
    await started(lift(NEW));
    const again = service();
    await again.resume();
    expect(kgs(again)).toEqual(three(GUESS.kg));
    expect(target(again).first).toBe(NAME);
  });

  it("is empty with the suggestions off, and comes back with them on", async () => {
    const lifting = await started(lift(NEW));
    const settings = liveSettings(store);
    const training = await settings.training();
    await settings.setTraining({ ...training, suggest: false });
    await lifting.suggestChanged(TODAY);
    expect(kgs(lifting)).toEqual(three(0));
    expect(target(lifting).first).toBeUndefined();
    await settings.setTraining({ ...training, suggest: true });
    await lifting.suggestChanged(TODAY);
    expect(kgs(lifting)).toEqual(three(GUESS.kg));
    expect(target(lifting).first).toBe(NAME);
  });

  it("keeps a typed weight when a setting changes", async () => {
    const lifting = await started(lift(NEW));
    await type(lifting, 30);
    await liveSettings(store).setTraining({
      ...(await liveSettings(store).training()),
      suggest: false,
    });
    await lifting.suggestChanged(TODAY);
    expect(kgs(lifting)).toEqual(three(30));
  });
});

describe("a pain before the first tick", () => {
  it("empties the guess, which never reaches the pain", async () => {
    const lifting = await started(lift(NEW));
    await lifting.hurts(NEW, "shoulder", TODAY);
    expect(kgs(lifting)).toEqual(three(0));
    expect(lifting.running()!.hurt[0]!.pain.bar.map(({ kg }) => kg)).toEqual(three(0));
    const [done] = (await finish(lifting)).exercises;
    expect(done!.pain!.bar.map(({ kg }) => kg)).toEqual(three(0));
  });

  it("brings the guess back with Undo", async () => {
    const lifting = await started(lift(NEW));
    const { undo } = await lifting.hurts(NEW, "shoulder", TODAY);
    await undo();
    expect(kgs(lifting)).toEqual(three(GUESS.kg));
  });

  it("keeps a typed weight in the pain", async () => {
    const lifting = await started(lift(NEW));
    await type(lifting, 30);
    await lifting.hurts(NEW, "shoulder", TODAY);
    expect(lifting.running()!.hurt[0]!.pain.bar.map(({ kg }) => kg)).toEqual(three(30));
  });

  it.each(["finish", "discard"] as const)("is emptied for a pain said at %s", async (how) => {
    const lifting = await started(lift(NEW), lift(OTHER));
    await tickSet(lifting, 0, OTHER);
    const hurt = [{ key: NEW, area: "shoulder" as const }];
    if (how === "finish") {
      const { sessionId } = await lifting.finish({ feel: "ok", hurt, repeat: [] }, TODAY);
      const record = (await store.get<WorkoutRecord>("workout", sessionId))!;
      expect(record.exercises[0]!.pain!.bar.map(({ kg }) => kg)).toEqual(three(0));
    } else {
      await lifting.change((r) => ({
        ...r,
        atFinish: { feel: null, answer: { chosen: { [NEW]: "shoulder" } }, repeat: [] },
      }));
      await lifting.discard();
      const [lost] = await store.list<WorkoutRecord>("lost-pain");
      expect(lost!.exercises[0]!.pain!.bar.map(({ kg }) => kg)).toEqual(three(0));
    }
  });
});

describe("what is judged as a guess", () => {
  const bars = (record: WorkoutRecord) =>
    record.exercises.map(({ pain }) => pain?.bar.map(({ kg }) => kg));

  it("judges each card by itself when the exercise is there twice", async () => {
    const lifting = await started(lift(NEW), lift(NEW));
    await type(lifting, 30);
    await tickSet(lifting, 0);
    const hurt = [{ key: NEW, area: "shoulder" as const }];
    const { sessionId } = await lifting.finish({ feel: "ok", hurt, repeat: [] }, TODAY);
    const record = (await store.get<WorkoutRecord>("workout", sessionId))!;
    expect(bars(record)[1]).toEqual(three(0));
  });

  it("does not take a ticked warm-up for a tick", async () => {
    const lifting = await started(lift(NEW));
    await lifting.change((r) => ({
      ...r,
      session: changeSet(r.session, find(lifting).sets[0]!.id, { kg: 5 }),
    }));
    await lifting.change((r) => ({
      ...r,
      session: {
        ...r.session,
        exercises: r.session.exercises.map((e) => ({
          ...e,
          sets: e.sets.map((one, i) => (i ? one : { ...one, warmup: true, completedAt: NOW })),
        })),
      },
    }));
    await lifting.hurts(NEW, "shoulder", TODAY);
    expect(lifting.running()!.hurt[0]!.pain.bar.map(({ kg }) => kg)).toEqual([0, 0]);
  });

  it("keeps a typed weight that equals the guess after its set is removed", async () => {
    const lifting = await started(lift(NEW));
    await type(lifting, GUESS.kg);
    const [first] = find(lifting).sets;
    await lifting.change((r) => ({ ...r, session: removeSet(r.session, first!.id) }));
    await lifting.hurts(NEW, "shoulder", TODAY);
    // The open sets get lighter from it, as from any weight of one's own
    expect(kgs(lifting)).toEqual(Array(2).fill(lighterKg(lift(NEW), GUESS.kg)));
    expect(lifting.running()!.hurt[0]!.pain.bar.map(({ kg }) => kg)).toEqual([GUESS.kg, GUESS.kg]);
  });
});

describe("a set ticked without a weight", () => {
  it("leaves the guess of the others, which a pain still empties", async () => {
    const lifting = await started(lift(NEW));
    const [first] = find(lifting).sets;
    await lifting.change((r) => ({ ...r, session: changeSet(r.session, first!.id, { kg: 0 }) }));
    await tickSet(lifting, 0);
    const shown = guessedIds(lifting.running()!.session, NEW, target(lifting));
    expect(shown).toEqual(
      find(lifting)
        .sets.slice(1)
        .map(({ id }) => id),
    );
    await lifting.hurts(NEW, "shoulder", TODAY);
    expect(kgs(lifting)).toEqual(three(0));
  });
});

describe("add and swap", () => {
  it("gives the guess to an exercise that is added", async () => {
    const lifting = await started(lift(OTHER));
    await lifting.add(lift(NEW), TODAY, false);
    expect(kgs(lifting)).toEqual(three(GUESS.kg));
    expect(target(lifting).first).toBe(NAME);
  });

  it("gives it again after a swap and back, and Undo brings the old card", async () => {
    const lifting = await started(lift(NEW));
    const away = await lifting.swap(NEW, lift(OTHER), TODAY, false);
    await lifting.swap(OTHER, lift(NEW), TODAY, false);
    expect(kgs(lifting)).toEqual(three(GUESS.kg));
    const before = away.state === "added" ? away.before! : null;
    await lifting.change(() => before!);
    expect(kgs(lifting)).toEqual(three(GUESS.kg));
    expect(target(lifting).first).toBe(NAME);
  });
});

describe("guessFor", () => {
  const from = { workouts: [past], body: NO_BODY, today: TODAY, suggest: true };
  const sore = async (kind: "sore" | "hurt") => {
    const at = { day: TODAY, at: NOW };
    const mark = { id: "m1", muscle: "chest" as const, kind, from: at, to: null };
    await store.write(markChanges({ opened: [mark], closed: [] }));
    return bodyOf().read(TODAY);
  };

  it("guesses a new exercise", () => expect(guessFor(lift(NEW), from)).toEqual(GUESS));

  it.each([
    ["with the suggestions off", lift(NEW), { suggest: false }],
    ["for a program", lift(NEW, { program: { kind: "531" } as never }), {}],
    ["for a timed one", lift(NEW, { timed: true }), {}],
    ["for an own exercise", lift(NEW, { catalogId: null, ownId: "own-1" }), {}],
    ["for one that was done", lift(SOURCE), {}],
  ])("gives none %s", (_, e, more) => expect(guessFor(e, { ...from, ...more })).toBeNull());

  it("gives none for one with only a pain", () => {
    const pain = { after: 0, bar: [] };
    const done = { ...past.exercises[0]!, key: NEW, sets: [], pain };
    const workouts = [past, { ...past, id: "w1", exercises: [done] }];
    expect(guessFor(lift(NEW), { ...from, workouts })).toBeNull();
  });

  it.each(["sore", "hurt"] as const)("gives none when a muscle is %s", async (kind) => {
    expect(guessFor(lift(NEW), { ...from, body: await sore(kind) })).toBeNull();
  });

  it("starts one step lower when a muscle is tired, and says nothing of it", async () => {
    const sets = Array.from({ length: 8 }, () => set(0, 12));
    const done = { ...past.exercises[0]!, key: "push-up", sets, planned: 8 };
    const when = { date: "2026-12-26", startedAt: "2026-12-26T18:00:00.000Z" };
    const yesterday = { ...past, id: "w1", ...when, exercises: [done] };
    await store.write([{ kind: "workout", id: "w1", value: yesterday }]);
    const lifting = await started(lift(NEW));
    expect(kgs(lifting)).toEqual(three(lighterKg(lift(NEW), GUESS.kg)));
    expect(target(lifting).why).toBe(LINE);
  });

  it("gives none when the lower step is lighter than the smallest dumbbell", async () => {
    const light = { ...past.exercises[0]!, sets: [set(15)] };
    const sets = Array.from({ length: 8 }, () => set(0, 12));
    const tired = { ...past.exercises[0]!, key: "push-up", sets, planned: 8 };
    const when = { date: "2026-12-26", startedAt: "2026-12-26T18:00:00.000Z" };
    const yesterday = { ...past, id: "w1", ...when, exercises: [tired] };
    await store.write([{ kind: "workout", id: "w1", value: yesterday }]);
    const workouts = [{ ...past, exercises: [light] }, yesterday];
    const body = await bodyOf().read(TODAY);
    expect(guessFor(lift(NEW), { ...from, workouts })?.kg).toBe(4);
    expect(guessFor(lift(NEW), { ...from, workouts, body })).toBeNull();
  });

  it("starts one step lower the first time back, and says only the pain", async () => {
    const at = { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" };
    const to = { day: "2026-12-05", at: "2026-12-05T10:00:00.000Z" };
    const mark = { id: "m1", muscle: "chest" as const, kind: "hurt" as const, from: at, to };
    await store.write(markChanges({ opened: [mark], closed: [] }));
    const lifting = await started(lift(NEW));
    expect(kgs(lifting)).toEqual(three(lighterKg(lift(NEW), GUESS.kg)));
    const { why } = target(lifting);
    const [item] = lifting.running()!.day.items;
    expect(`${item!.why} ${why}`).toContain("stop if it hurts");
    expect(why).not.toContain("First time.");
    expect(why).not.toContain("This is your first time, so");
  });

  it("gives the same with one set less, in either order", async () => {
    const at = { routineId: "r1", at: "2026-12-26T10:00:00.000Z" };
    await store.write([{ kind: "setting", id: "review", value: { lighter: at } }]);
    const day = await service().prepare(routineOf(lift(NEW, { sets: 4 })), TODAY, []);
    const cutFirst = await withFirstWeights(await lighterDay(store, day), from);
    const cutLast = await lighterDay(store, await withFirstWeights(day, from));
    expect(cutFirst).toEqual(cutLast);
    expect(cutFirst.targets[NEW]!.sets.length).toBeLessThan(4);
    expect(cutFirst.targets[NEW]!.sets[0]!.kg).toBe(GUESS.kg);
  });
});

it("starts the workout without a guess when the guess fails", async () => {
  const guess = jest.requireActual("../src/core/firstWeight");
  const spy = jest.spyOn(guess, "firstWeight").mockImplementation(() => {
    throw new Error("broken");
  });
  const lifting = await started(lift(NEW));
  spy.mockRestore();
  expect(kgs(lifting)).toEqual([0, 0, 0]);
});
