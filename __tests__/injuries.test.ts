import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NO_BODY } from "../src/core/body";
import type { Body, Injury, Moment } from "../src/core/body";
import { stateOf } from "../src/core/bodyState";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { addLog } from "../src/log";
import { liveBody } from "../src/services/liveBody";
import { liveExercises } from "../src/services/liveExercises";
import { mockBody } from "../src/services/mockBody";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { Kind, LocalStore } from "../src/services/store/storeTypes";
import { buildKiller } from "./helpers/buildKiller";
import type { Killer } from "./helpers/buildKiller";
import { createFileTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const on = (day: number, hour = 10): Moment => {
  const date = `2026-12-${String(day).padStart(2, "0")}`;
  return { day: date, at: `${date}T${String(hour).padStart(2, "0")}:00:00.000Z` };
};
const now = on(27);
const today = now.day;

const BENCH = "barbell-bench-press";
const DUMBBELL_BENCH = "dumbbell-bench-press";
const PRESS = "barbell-overhead-press";

const set = (parts: Partial<DoneSet> = {}): DoneSet => ({
  kg: 40,
  reps: 8,
  seconds: null,
  warmup: false,
  meters: null,
  setType: null,
  restSeconds: null,
  rir: null,
  rpe: null,
  startedAt: null,
  completedAt: null,
  ...parts,
});
const done = (key: string, parts: Partial<DoneExercise> = {}): DoneExercise => ({
  entryId: `entry-${key}`,
  key,
  name: key,
  supersetGroup: null,
  pain: null,
  state: null,
  program: false,
  planned: 3,
  asked: null,
  full: null,
  sets: [set(), set(), set()],
  ...parts,
});
/** From `start` until an hour later. */
const workout = (
  start: Moment,
  exercises: DoneExercise[],
  parts: Partial<WorkoutRecord> = {},
): WorkoutRecord => ({
  id: `workout-${start.at}`,
  date: start.day,
  startedAt: start.at,
  finishedAt: new Date(Date.parse(start.at) + 3_600_000).toISOString(),
  name: "Push",
  sport: "lift",
  routineId: null,
  feel: "ok",
  pain: false,
  exercises,
  ...parts,
});

const left = { area: "shoulder", side: "left", cleared: null, from: on(20) } as const;
const right = { ...left, side: "right" } as const;

let folder: string;
let db: Awaited<ReturnType<typeof createFileTestDb>>;
let store: LocalStore;

beforeEach(async () => {
  jest.mocked(addLog).mockClear();
  folder = mkdtempSync(join(tmpdir(), "injuries-"));
  db = await createFileTestDb(join(folder, "store.db"));
  store = await openStore(db);
});
afterEach(() => {
  jest.restoreAllMocks();
  db.close();
  rmSync(folder, { recursive: true });
});

const live = (of = store) => liveBody(of, liveExercises(of));
const dump = () => db.all<{ id: string }>("SELECT * FROM store_rows ORDER BY kind, id");
const save = (...workouts: WorkoutRecord[]) =>
  store.write(workouts.map((value) => ({ kind: "workout", id: value.id, value })));

/** Such as "shoulder left 20", and with its end "shoulder left 20-27". */
const short = ({ area, side, from, to }: Injury) =>
  `${area} ${side} ${from.day.slice(8)}${to ? `-${to.day.slice(8)}` : ""}`;
const shorts = ({ injuries, over }: Body) => ({
  injuries: injuries.map(short).sort(),
  over: (over as Injury[]).map(short).sort(),
});

describe.each([
  ["live", async (...workouts: WorkoutRecord[]) => (await save(...workouts), live())],
  ["mock", async (...workouts: WorkoutRecord[]) => mockBody({}, { workouts })],
])("the %s injuries", (_name, make) => {
  it("come back with area, side and start", async () => {
    const body = await make();
    await body.addInjury({ ...left, cleared: "slowly" });
    expect(await body.read(today)).toEqual({
      ...NO_BODY,
      injuries: [{ ...left, cleared: "slowly", id: expect.any(String), to: null }],
    });
  });

  it("are two for the left and the right", async () => {
    const body = await make();
    await body.addInjury(left);
    await body.addInjury(right);
    const { injuries } = await body.read(today);
    expect(injuries.map(({ side }) => side).sort()).toEqual(["left", "right"]);
    expect(injuries[0]!.id).not.toBe(injuries[1]!.id);
  });

  it("stay one when the same side is added again, also at the same time", async () => {
    const body = await make();
    await body.addInjury(left);
    const before = await body.read(today);
    const again = await Promise.all([1, 2].map(() => body.addInjury({ ...left, from: now })));
    expect(await body.read(today)).toEqual(before);
    for (const { undo } of again) await undo();
    expect(await body.read(today)).toEqual(before);
  });

  it("go with the undo of addInjury", async () => {
    const body = await make();
    await body.addInjury(right);
    const { undo } = await body.addInjury(left);
    await undo();
    await undo();
    expect(shorts(await body.read(today))).toEqual({ injuries: ["shoulder right 20"], over: [] });
  });

  it("stay with the undo of addInjury when they were corrected or healed since", async () => {
    const body = await make();
    const added = [await body.addInjury(left), await body.addInjury(right)];
    const { injuries } = await body.read(today);
    await body.updateInjury(injuries.find(({ side }) => side === "left")!.id, {
      cleared: "slowly",
    });
    await body.healed("shoulder", "right", now);
    const before = await body.read(today);
    for (const { undo } of added) await undo();
    expect(await body.read(today)).toEqual(before);
  });

  it("stay with the undo of addInjury when corrected there and back, and a new one goes", async () => {
    const body = await make();
    const { undo } = await body.addInjury(right);
    await body.addInjury(left);
    const { id } = (await body.read(today)).injuries.find(({ side }) => side === "right")!;
    await body.updateInjury(id, { side: "left" });
    await body.updateInjury(id, { side: "right" });
    await undo();
    expect(shorts(await body.read(today)).injuries).toEqual(["shoulder right 20"]);
    await (await body.addInjury(left)).undo();
    expect(shorts(await body.read(today)).injuries).toEqual(["shoulder right 20"]);
  });

  it("change only what updateInjury gives", async () => {
    const body = await make();
    await body.addInjury({ ...left, side: null });
    const [injury] = (await body.read(today)).injuries;
    await body.updateInjury(injury!.id, { cleared: "yes" });
    expect((await body.read(today)).injuries).toEqual([{ ...injury, cleared: "yes" }]);
    await body.updateInjury(injury!.id, { side: "left", cleared: undefined } as object);
    expect((await body.read(today)).injuries).toEqual([
      { ...injury, side: "left", cleared: "yes" },
    ]);
  });

  it("throw when one that isn't there is corrected", async () => {
    const body = await make();
    await body.addInjury(left);
    const before = await body.read(today);
    await expect(body.updateInjury("nobody", { cleared: "yes" })).rejects.toThrow("not there");
    expect(await body.read(today)).toEqual(before);
  });

  it.each([
    [{ side: "left" }, "slowly"],
    [{ side: "left", cleared: "yes" }, "yes"],
  ] as const)("become one when %j gives a side that is injured already", async (to, cleared) => {
    const body = await make();
    await body.addInjury({ ...left, cleared: "slowly", from: on(18) });
    await body.addInjury({ ...left, side: null, cleared: "yes" });
    await body.addInjury(right);
    const { injuries } = await body.read(today);
    const { id } = injuries.find(({ side }) => side === null)!;
    await body.updateInjury(id, to);
    const read = await body.read(today);
    expect(read.over).toEqual([]);
    expect(read.injuries).toEqual([
      { ...left, id, cleared, from: on(18), to: null },
      injuries.find(({ side }) => side === "right"),
    ]);
  });

  it("have their first time back when the clock went back before they healed", async () => {
    for (const healedAt of [on(12), on(20, 8)]) {
      const body = await make(workout(on(19), [done(PRESS)]));
      await body.addInjury(left);
      await body.healed("shoulder", "left", healedAt);
      expect(stateOf("front-delts", await body.read(today), today)).toBe("back");
    }
  });

  it("heal one side at a time", async () => {
    const body = await make();
    await body.addInjury(left);
    await body.addInjury(right);
    await body.healed("shoulder", "left", now);
    const one = await body.read(today);
    expect(shorts(one)).toEqual({ injuries: ["shoulder right 20"], over: ["shoulder left 20-27"] });
    expect(stateOf("front-delts", one, today)).toBe("injury");
    await body.healed("shoulder", "right", now);
    const both = await body.read(today);
    expect(both.injuries).toEqual([]);
    expect(stateOf("front-delts", both, today)).toBe("back");
  });

  it("change nothing when a side that isn't injured heals", async () => {
    const body = await make();
    await body.addInjury(left);
    const before = await body.read(today);
    await (await body.healed("shoulder", "right", now)).undo();
    await (await body.healed("shoulder", null, now)).undo();
    await (await body.healed("knee", "left", now)).undo();
    expect(await body.read(today)).toEqual(before);
  });

  it("come back with the undo of healed", async () => {
    const body = await make();
    await body.addInjury(left);
    const before = await body.read(today);
    const { undo } = await body.healed("shoulder", "left", now);
    await undo();
    expect(await body.read(today)).toEqual(before);
    await undo();
    expect(await body.read(today)).toEqual(before);
  });

  it("come back with the undo of healed and keep a later correction", async () => {
    const body = await make();
    await body.addInjury(left);
    const [injury] = (await body.read(today)).injuries;
    const { undo } = await body.healed("shoulder", "left", now);
    await body.updateInjury(injury!.id, { cleared: "slowly" });
    await undo();
    expect((await body.read(today)).injuries).toEqual([{ ...injury, cleared: "slowly" }]);
  });

  it("make a second one when it comes again, and undo of healed doesn't make two open", async () => {
    const body = await make();
    await body.addInjury({ ...left, from: on(1) });
    const { undo } = await body.healed("shoulder", "left", on(2));
    await body.addInjury({ ...left, from: now });
    await undo();
    expect(shorts(await body.read(today))).toEqual({
      injuries: ["shoulder left 27"],
      over: ["shoulder left 01-02"],
    });
  });

  it("are as they were at the call, and a returned one can change", async () => {
    const body = await make();
    const injury = { ...left, from: on(20) };
    const added = body.addInjury(injury);
    injury.from.day = "2026-01-01";
    await added;
    const got = await body.read(today);
    got.injuries[0]!.from.day = "2026-01-01";
    expect(shorts(await body.read(today)).injuries).toEqual(["shoulder left 20"]);
  });

  it("have their first time back until something was trained", async () => {
    const before = await make(workout(on(26), [done(PRESS)]));
    await before.addInjury(left);
    await before.healed("shoulder", "left", now);
    expect(stateOf("front-delts", await before.read(today), today)).toBe("back");

    const after = await make(workout(on(27, 12), [done(PRESS)]));
    await after.addInjury(left);
    await after.healed("shoulder", "left", now);
    const body = await after.read("2026-12-31");
    expect(stateOf("front-delts", body, "2026-12-31")).toBeNull();
    expect(body.trained).toEqual({ [PRESS]: on(27, 12).at });
    expect(body.trainedMuscles).toEqual({
      "front-delts": on(27, 12).at,
      "side-delts": on(27, 12).at,
    });
  });

  it("have their first time back after a workout in which they healed", async () => {
    const body = await make(workout(on(27, 12), [done(PRESS)]));
    await body.addInjury(left);
    await body.healed("shoulder", "left", { day: today, at: `${today}T12:30:00.000Z` });
    expect(stateOf("front-delts", await body.read(today), today)).toBe("back");
  });

  it("have their first time back after only a warm-up or a pain", async () => {
    const body = await make(
      workout(on(27, 12), [
        done(PRESS, { sets: [], pain: { after: 0, bar: [] } }),
        done(BENCH, { sets: [set({ warmup: true })] }),
      ]),
    );
    await body.addInjury(left);
    await body.healed("shoulder", "left", now);
    const read = await body.read(today);
    expect(read.trained).toEqual({});
    expect(stateOf("front-delts", read, today)).toBe("back");
  });

  it("look at every workout since the oldest one that is over", async () => {
    const body = await make(
      workout(on(1), [done(BENCH)]),
      workout(on(12), [done(PRESS)]),
      workout(on(14), [done(BENCH)]),
      workout(on(16), [done(BENCH)]),
    );
    expect((await body.read(today)).trained).toEqual({});
    await body.addInjury({ ...left, from: on(8) });
    await body.healed("shoulder", "left", on(10));
    const read = await body.read(today);
    expect(read.trained).toEqual({ [PRESS]: on(12).at, [BENCH]: on(16).at });
    expect(read.workouts.map(({ day }) => day)).toEqual([on(12).day, on(14).day, on(16).day]);
    expect(stateOf("front-delts", read, today)).toBeNull();
  });

  it("count a workout that began the day before, or in another time zone", async () => {
    const late = { day: "2026-12-09", at: "2026-12-10T12:00:00.000Z" };
    const body = await make(workout(late, [done(PRESS)]));
    await body.addInjury({ ...left, from: on(1) });
    await body.healed("shoulder", "left", on(10));
    expect(stateOf("front-delts", await body.read(today), today)).toBeNull();
  });

  it("aren't a mistake when a workout was finished in between", async () => {
    const body = await make(workout(on(10, 11), [done(BENCH)]));
    await body.addInjury({ ...left, from: on(10, 9) });
    await body.healed("shoulder", "left", on(10, 14));
    expect(stateOf("front-delts", await body.read(today), today)).toBe("back");
  });
});

describe.each([
  ["live", async (...workouts: WorkoutRecord[]) => (await save(...workouts), live())],
  ["mock", async (...workouts: WorkoutRecord[]) => mockBody({}, { workouts })],
])("the %s training days", (_name, make) => {
  it("have the sets of each muscle, without warm-ups", async () => {
    const sets = [set({ warmup: true }), set(), set(), set()];
    const body = await make(workout(now, [done(BENCH, { sets })]));
    expect(await body.trainingDays(today, 4)).toEqual([
      {
        date: today,
        name: "Push",
        sets: { chest: 3, "front-delts": 1.5, triceps: 1.5 },
        poolMinutes: {},
        hard: false,
      },
    ]);
    const { tired } = await body.read(today);
    expect(tired.chest).toEqual({ daysLeft: 2, from: "Push" });
    expect((await body.read("2026-12-28")).tired.chest?.daysLeft).toBe(1);
    expect((await body.read("2026-12-29")).tired).toEqual({});
  });

  it("tire a muscle for three days after a lot of sets", async () => {
    const sets = Array.from({ length: 10 }, () => set());
    const body = await make(workout(on(25), [done(BENCH, { sets })]));
    expect((await body.read(today)).tired.chest).toEqual({ daysLeft: 1, from: "Push" });
    expect((await body.read("2026-12-28")).tired).toEqual({});
  });

  const six = { sets: Array.from({ length: 6 }, () => set()) };

  it("add up over the exercises of a workout", async () => {
    const body = await make(workout(now, [done(BENCH, six), done(DUMBBELL_BENCH, six)]));
    expect((await body.read(today)).tired.chest).toEqual({ daysLeft: 3, from: "Push" });
  });

  it("add up over the workouts of a day", async () => {
    const body = await make(
      workout(on(27, 8), [done(BENCH, six)], { name: "Early" }),
      workout(on(27, 18), [done(BENCH, six)], { name: "Late" }),
    );
    expect(await body.trainingDays(today, 1)).toHaveLength(2);
    expect((await body.read(today)).tired.chest).toEqual({ daysLeft: 3, from: "Late" });
  });

  it("don't add up over two days", async () => {
    const body = await make(...[26, 27].map((day) => workout(on(day), [done(BENCH, six)])));
    expect((await body.read(today)).tired.chest).toEqual({ daysLeft: 2, from: "Push" });
  });

  it("are the last days with today, the newest first", async () => {
    const body = await make(
      ...[23, 24, 26, 27].map((day) => workout(on(day), [], { name: `Day ${day}` })),
      workout(on(27, 15), [], { name: "Late" }),
      workout(on(28), [], { name: "Tomorrow" }),
    );
    const names = async (days: number) =>
      (await body.trainingDays(today, days)).map(({ name }) => name);
    expect(await names(4)).toEqual(["Tomorrow", "Late", "Day 27", "Day 26", "Day 24"]);
    expect(await names(1)).toEqual(["Tomorrow", "Late", "Day 27"]);
  });

  it("are hard only after the answer hard", async () => {
    const body = await make(
      workout(on(26), [], { feel: "hard" }),
      workout(on(25), [], { feel: null }),
      workout(on(24), [], { feel: "easy" }),
    );
    expect((await body.trainingDays(today, 4)).map(({ hard }) => hard)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("cross the start of a year", async () => {
    const body = await make(workout(on(31), [done(BENCH)]));
    expect(await body.trainingDays("2027-01-02", 3)).toHaveLength(1);
    expect(await body.trainingDays("2027-01-02", 2)).toHaveLength(0);
  });

  it("give what a good workout is", async () => {
    const parts: [Partial<WorkoutRecord>, Partial<DoneExercise>][] = [
      [{}, {}],
      [{ feel: null }, {}],
      [{ feel: "hard" }, {}],
      [{ pain: true }, {}],
      [{}, { pain: { after: 3, bar: [] } }],
      [{}, { planned: 4 }],
      [{}, { planned: 4, sets: [set({ warmup: true }), set(), set(), set()] }],
    ];
    const body = await make(
      ...parts.map(([whole, one], i) =>
        workout(on(27, 10 + i), [done(BENCH), done(PRESS, one)], whole),
      ),
    );
    const { workouts } = await body.read(today);
    expect(workouts.map(({ good }) => good)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(workouts[0]).toEqual({
      startedAt: now.at,
      finishedAt: on(27, 11).at,
      day: today,
      sport: "lift",
      good: true,
      throws: null,
    });
  });
});

describe("an own exercise", () => {
  const muscles = { main: ["quads"], helping: ["glutes"] } as const;
  const own = { id: "own-1", name: "Hill", equipment: [], metric: "reps" } as const;

  it.each(["live", "mock"])("counts with its muscles, in the %s one", async (which) => {
    const value = {
      ...own,
      equipment: [],
      muscles: { main: [...muscles.main], helping: [...muscles.helping] },
    };
    const training = workout(now, [done("own-1"), done("gone")]);
    await store.write([{ kind: "own-exercise", id: "own-1", value }]);
    await save(training);
    const body =
      which === "live"
        ? live()
        : mockBody(
            {},
            { workouts: [training], exercises: mockExercises({ own: [value as never] }) },
          );
    expect((await body.trainingDays(today, 1))[0]!.sets).toEqual({ quads: 3, glutes: 1.5 });
    const { trained, trainedMuscles } = await body.read(today);
    expect(trained).toEqual({ "own-1": now.at, gone: now.at });
    expect(trainedMuscles).toEqual({ quads: now.at });
  });

  it("with broken muscles counts none, and hides nothing", async () => {
    await store.write([
      { kind: "own-exercise", id: "own-1", value: { ...own, muscles: { main: "quads" } } },
    ]);
    await save(workout(now, [done("own-1"), done(BENCH)]));
    expect((await live().trainingDays(today, 1))[0]!.sets.chest).toBe(3);
    expect((await live().read(today)).trainedMuscles).toEqual({ chest: now.at });
  });
});

describe("in the file", () => {
  it("an injury is a row of its own, also after opening the store again", async () => {
    await live().addInjury(left);
    const [row, ...others] = await store.rows();
    expect(others).toEqual([]);
    expect(row).toMatchObject({ kind: "injury", change: 1 });
    expect(row!.value).toEqual({ ...left, id: row!.id, to: null });
    const again = await live(await openStore(db)).read(today);
    expect(again.injuries).toEqual([row!.value]);
  });

  it("updateInjury, healed and its undo write the same row, and nothing else changes", async () => {
    const body = live();
    await body.addInjury(left);
    const first = (await store.rows())[0]!;
    const value = first.value as Injury;
    await body.updateInjury(first.id, { cleared: "yes" });
    expect(await store.rows()).toEqual([
      { ...first, change: 2, value: { ...value, cleared: "yes" } },
    ]);
    const { undo } = await body.healed("shoulder", "left", now);
    expect(await store.rows()).toEqual([
      { ...first, change: 3, value: { ...value, cleared: "yes", to: now } },
    ]);
    await undo();
    expect(await store.rows()).toEqual([
      { ...first, change: 4, value: { ...value, cleared: "yes" } },
    ]);
  });

  it("an injury that comes again after a month is a second row", async () => {
    const body = live();
    await body.addInjury({ ...left, from: { day: "2026-11-10", at: "2026-11-10T10:00:00.000Z" } });
    await body.healed("shoulder", "left", {
      day: "2026-11-20",
      at: "2026-11-20T10:00:00.000Z",
    });
    const [old] = await dump();
    await body.addInjury(left);
    const rows = await dump();
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual(old);
  });

  it("a deleted workout gives the first time back again", async () => {
    const body = live();
    await body.addInjury(left);
    await body.healed("shoulder", "left", now);
    const press = workout(on(27, 12), [done(PRESS)]);
    await save(press);
    expect(stateOf("front-delts", await body.read("2026-12-31"), "2026-12-31")).toBeNull();
    await store.write([{ kind: "workout", id: press.id, value: null }]);
    expect(stateOf("front-delts", await body.read("2026-12-31"), "2026-12-31")).toBe("back");
  });

  it("two services on one store take turns", async () => {
    await Promise.all([1, 2].map(() => live().addInjury(left)));
    expect(await dump()).toHaveLength(1);
  });

  it("an injury that changed since we read it is read again", async () => {
    await live().addInjury(left);
    const { id, value } = (await store.rows())[0]!;
    const { write } = store;
    jest.spyOn(store, "write").mockImplementationOnce(async (changes) => {
      await write([{ kind: "injury", id, value: { ...(value as Injury), cleared: "slowly" } }]);
      return write(changes);
    });
    await live().healed("shoulder", "left", now);
    expect((await live().read(today)).over).toEqual([
      { ...(value as Injury), cleared: "slowly", to: now },
    ]);
  });

  it("reads old workouts once, until one is written or deleted by any store", async () => {
    await live().addInjury({ ...left, from: on(1) });
    await live().healed("shoulder", "left", on(2));
    const since = jest.spyOn(store, "workoutsSince");
    const state = async () => stateOf("front-delts", await live().read(today), today);
    expect([await state(), await state()]).toEqual(["back", "back"]);
    await live().mark(["chest"], "sore", now);
    await state();
    expect(since).toHaveBeenCalledTimes(1);
    const press = workout(on(10), [done(PRESS)]);
    const other = await openStore(db);
    await other.write([{ kind: "workout", id: press.id, value: press }]);
    expect(await state()).toBeNull();
    await store.write([{ kind: "workout", id: press.id, value: null }]);
    expect(await state()).toBe("back");
    expect(since).toHaveBeenCalledTimes(3);
  });

  it("sees a workout whose write threw after it was saved", async () => {
    const press = workout(now, [done(PRESS)]);
    expect((await live().read(today)).trained).toEqual({});
    const { transaction } = db;
    jest.spyOn(db, "transaction").mockImplementationOnce(async (task) => {
      await transaction(task);
      throw new Error("disk error");
    });
    await expect(save(press)).rejects.toThrow("disk error");
    expect((await live().read(today)).trained).toEqual({ [PRESS]: now.at });
  });

  it("reads only the workouts that count", async () => {
    await save(...[1, 5, 12, 26].map((day) => workout(on(day), [done(BENCH)])));
    const list = jest.spyOn(store, "list");
    const since = jest.spyOn(store, "workoutsSince");
    await live().read(today);
    expect(list).not.toHaveBeenCalledWith("workout");
    expect(await since.mock.results[0]!.value).toHaveLength(1);
  });
});

describe("a write that throws", () => {
  const steps = {
    addInjury: () => live().addInjury(right),
    healed: () => live().healed("shoulder", "left", now),
    updateInjury: async () => {
      const { injuries } = await live().read(today);
      await live().updateInjury(injuries[0]!.id, { cleared: "yes" });
    },
    "undo addInjury": async () => (await live().addInjury(right)).undo,
    "undo healed": async () => (await live().healed("shoulder", "left", now)).undo,
  };

  it.each(
    Object.entries(steps).flatMap(([step, act]) =>
      [true, false].map((after) => [step, after, act] as const),
    ),
  )("in %s, saved: %s", async (step, after, act) => {
    await live().addInjury(left);
    const last = step.startsWith("undo") ? ((await act()) as () => Promise<void>) : act;
    const before = await dump();
    const { transaction } = db;
    jest.spyOn(db, "transaction").mockImplementationOnce(async (task) => {
      if (after) await transaction(task);
      throw new Error("disk error");
    });
    if (!after) {
      await expect(last()).rejects.toThrow("disk error");
      expect(await dump()).toEqual(before);
    }
    await last();
    expect(await dump()).not.toEqual(before);
  });
});

describe("rows that can't be read", () => {
  const injury: Injury = { ...left, id: "a", to: null };
  const mark = { id: "a", muscle: "chest", kind: "hurt", from: on(20), to: null };
  const damage = (kind: Kind, value: string) =>
    db.run("UPDATE store_rows SET value = ? WHERE kind = ? AND id = 'a'", [value, kind]);

  it.each([
    ["null", "null"],
    ["no JSON", "{damaged"],
    ["no id", JSON.stringify({ ...injury, id: undefined })],
    ["an unknown area", JSON.stringify({ ...injury, area: "toString" })],
    ["an unknown side", JSON.stringify({ ...injury, side: "both" })],
    ["no side", JSON.stringify({ ...injury, side: undefined })],
    ["an unknown answer", JSON.stringify({ ...injury, cleared: "no" })],
    ["no start", JSON.stringify({ ...injury, from: null })],
    ["no end", JSON.stringify({ ...injury, to: undefined })],
  ])("an injury with %s is counted, stays and hides nothing", async (_what, value) => {
    const body = live();
    await store.write([{ kind: "injury", id: "a", value: injury }]);
    expect(await body.unreadable()).toBe(0);
    await damage("injury", value);
    const [broken] = await dump();
    await body.addInjury(right);
    await body.addInjury(left);
    expect(await body.unreadable()).toBe(1);
    expect(shorts(await body.read(today)).injuries).toEqual([
      "shoulder left 20",
      "shoulder right 20",
    ]);
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("Could not read"), "ERROR");
    await body.healed("shoulder", "left", now);
    expect((await dump()).find(({ id }) => id === "a")).toEqual(broken);
  });

  it("one that was seen isn't counted again and stays, and a new broken one is", async () => {
    const body = live();
    await store.write([
      { kind: "injury", id: "a", value: injury },
      { kind: "mark", id: "b", value: { ...mark, muscle: "tail" } },
    ]);
    await damage("injury", "{damaged");
    expect(await body.unreadable()).toBe(2);
    const before = await dump();
    await body.seenUnreadable();
    expect(await body.unreadable()).toBe(0);
    expect(await live(await openStore(db)).unreadable()).toBe(0);
    expect((await dump()).filter(({ id }) => id === "a" || id === "b")).toEqual(before);
    await store.write([{ kind: "mark", id: "c", value: { ...mark, id: "c", kind: "odd" } }]);
    expect(await body.unreadable()).toBe(1);
  });

  it("marks are counted too, and other kinds, links and deleted rows aren't", async () => {
    await store.write(
      [
        { kind: "mark", id: "a", value: mark },
        { kind: "mark", id: "b", value: { ...mark, muscle: "tail" } },
        { kind: "injury", id: "a", value: injury },
        { kind: "injury", id: "gone", value: injury },
        { kind: "workout", id: "a", value: 1 },
      ],
      [
        {
          account: "one",
          kind: "injury",
          id: "a",
          link: { serverId: null, state: "linked", sentChange: 1, revision: null, original: 1 },
        },
      ],
    );
    await store.write([{ kind: "injury", id: "gone", value: null }]);
    await damage("mark", "{damaged");
    await damage("workout", "{damaged");
    await db.run("UPDATE store_links SET original = '{damaged'");
    expect(await live().unreadable()).toBe(2);
  });

  it.each([
    ["no JSON", "{damaged"],
    ["null", "null"],
    ["a text", '"Push"'],
    ["no date", JSON.stringify({ ...workout(now, []), date: undefined })],
    ["a number as date", JSON.stringify({ ...workout(now, []), date: 5 })],
    ["no start", JSON.stringify({ ...workout(now, []), startedAt: "soon" })],
    ["no exercises", JSON.stringify({ ...workout(now, []), exercises: null })],
    ["a broken exercise", JSON.stringify(workout(now, [{ ...done(BENCH), sets: null as never }]))],
    ["an unknown answer", JSON.stringify({ ...workout(now, []), feel: "odd" })],
  ])("a workout with %s is left out and logged", async (_what, value) => {
    await save(workout(on(26), [done(BENCH)]), workout(now, [done(PRESS)], { id: "a" }));
    await damage("workout", value);
    const body = await live().read(today);
    expect(body.trained).toEqual({ [BENCH]: on(26).at });
    expect(body.workouts).toHaveLength(1);
    expect(addLog).toHaveBeenCalledTimes(1);
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("Could not read"), "ERROR");
  });
});

test("the mock starts with injuries that can heal", async () => {
  const body = mockBody({ injuries: [{ ...left, id: "injury-1", to: null }] });
  await body.addInjury(right);
  expect((await body.read(today)).injuries.map(({ id }) => id)).toEqual(["injury-1", "injury-2"]);
  await body.healed("shoulder", "left", now);
  expect(shorts(await body.read(today))).toEqual({
    injuries: ["shoulder right 20"],
    over: ["shoulder left 20-27"],
  });
  expect(await body.unreadable()).toBe(0);
});

describe("a phone that stops", () => {
  let killer: Killer;
  beforeAll(() => {
    killer = buildKiller();
  });
  afterAll(() => killer.remove());

  const start = { injuries: ["shoulder left 20"], over: [] };
  const added = { injuries: ["shoulder left 20", "shoulder right 27"], over: [] };
  const healed = { injuries: [], over: ["shoulder left 20-27"] };

  it.each([
    ["addInjury", start, added],
    ["healed", start, healed],
    ["undo addInjury", added, start],
    ["undo healed", healed, start],
  ])(
    "at any step of %s has the old injuries or the new ones",
    async (action, before, after) => {
      const seen: string[] = [];
      for (let at = 1; ; at++) {
        const path = join(folder, `${at}.db`);
        const own = await createFileTestDb(path);
        await live(await openStore(own)).addInjury(left);
        const { signal, status, stderr } = killer.run(path, action, at);
        const found = shorts(await live(await openStore(own)).read(today));
        own.close();
        if (signal === null) {
          expect([status, stderr]).toEqual([0, ""]);
          expect(found).toEqual(after);
          break;
        }
        expect(signal).toBe("SIGKILL");
        expect([before, after]).toContainEqual(found);
        seen.push(JSON.stringify(found) === JSON.stringify(before) ? "old" : "new");
      }
      // Killed on both sides of the COMMIT, and never back to the old ones after the new ones.
      expect(seen.join(" ")).toMatch(/^(old ){4,}new( new)*$/);
    },
    60_000,
  );
});
