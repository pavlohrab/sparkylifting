import { dayBefore } from "../src/core/body";
import { singleOf } from "../src/core/firstWeight";
import { muscleRows } from "../src/core/muscleStrength";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";

const TODAY = "2026-12-29";
const BENCH = "barbell-bench-press";
const DB = "dumbbell-bench-press";
const HELPED = "assisted-pull-up";
const PULL_UP = "pull-up";

const set = (kg: number, reps: number | null = 10, more: Partial<DoneSet> = {}): DoneSet => ({
  ...{ kg, reps, seconds: null, warmup: false, meters: null, setType: "normal" },
  ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: null },
  ...more,
});
const done = (key: string, sets: DoneSet[], name = key): DoneExercise => ({
  ...{ entryId: key, key, name, supersetGroup: null, pain: null, state: null, program: false },
  ...{ planned: sets.length, asked: null, full: null, sets },
});
let ids = 0;
/** `ago` days before today. */
const at = (ago: number, ...exercises: DoneExercise[]): WorkoutRecord => {
  const date = dayBefore(TODAY, ago);
  return {
    ...{ id: `w${++ids}`, date, name: "w", sport: "lift", routineId: null, feel: null },
    ...{ pain: false, startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    exercises,
  };
};

/** A workout each week for 30 weeks. `kg` gets how many days ago it was, and `null` skips. */
const weekly = (key: string, kg: (ago: number) => number | null, reps = 10) =>
  Array.from({ length: 30 }, (_, i) => 7 * i).flatMap((ago) => {
    const weight = kg(ago);
    return weight === null ? [] : [at(ago, done(key, [set(weight, reps)]))];
  });

const rowOf = (all: WorkoutRecord[], muscle = "Chest") =>
  muscleRows(all, TODAY).rows.find((row) => row.muscle === muscle);
const percentOf = (all: WorkoutRecord[], muscle = "Chest") => rowOf(all, muscle)?.percent;

/** 50 kg in the two older blocks, `now` in the two newer ones. */
const step = (now: number) => (ago: number) => (ago < 56 ? now : 50);

test("a single lift follows Epley, with reps counted up to 12", () => {
  expect(singleOf(60, 10)).toBeCloseTo(80);
  expect(singleOf(60, 20)).toBeCloseTo(singleOf(60, 12));
  expect(singleOf(60, 0)).toBe(60);
});

describe("the percent", () => {
  it("is the change of an exercise against itself", () => {
    expect(percentOf(weekly(BENCH, step(55)))).toBe(10);
    expect(percentOf(weekly(BENCH, step(45)))).toBe(-10);
    expect(percentOf(weekly(BENCH, () => 50))).toBe(0);
  });

  it("multiplies the months", () => {
    const kg = (ago: number) => (ago < 28 ? 66.55 : ago < 56 ? 60.5 : ago < 84 ? 55 : 50);
    expect(percentOf(weekly(BENCH, kg))).toBeCloseTo(33.1);
  });

  it("is the mean of the exercises of the muscle", () => {
    const all = [...weekly(BENCH, step(55)), ...weekly(DB, () => 20)];
    expect(percentOf(all)).toBe(5);
  });

  it("counts more reps at the same weight", () => {
    const all = [...weekly(BENCH, (ago) => (ago < 56 ? null : 50), 8)];
    all.push(...weekly(BENCH, (ago) => (ago < 56 ? 50 : null), 11));
    expect(percentOf(all)).toBeCloseTo(7.89, 1);
  });

  it("doesn't move when an exercise is swapped", () => {
    const before = weekly("cable-standing-chest-fly", (ago) => (ago >= 42 ? 30 : null));
    const after = weekly(DB, (ago) => (ago < 42 ? 8 : null));
    expect(percentOf([...weekly(BENCH, () => 50), ...before, ...after])).toBe(0);
    expect(percentOf([...before, ...after])).toBe(0);
  });

  it("counts a new exercise only after its first 6 workouts", () => {
    const kg = (ago: number) => (ago < 28 ? 20 : 10);
    const ten = [0, 7, 14, 21, 28, 35, 42, 49, 56, 63];
    const of = (days: number[]) => days.map((ago) => at(ago, done(DB, [set(kg(ago))])));
    const steady = weekly(BENCH, () => 50);
    // The first six are those of 63 to 28 days ago, so it has no month before this one
    expect(percentOf([...steady, ...of(ten)])).toBe(0);
    const older = [70, 77, 84, 91, 98, 105];
    expect(percentOf([...steady, ...of([...ten, ...older])])).toBe(50);
  });

  it("takes less help as more weight, down to none", () => {
    const all = weekly(HELPED, (ago) => (ago < 56 ? 0 : 10));
    expect(percentOf(all, "Back")).toBeCloseTo(11.11, 1);
    expect(rowOf(all, "Back")!.main).toMatchObject({ help: true, now: { kg: 0 } });
    expect(rowOf(all, "Back")!.main.now.missing).toBeUndefined();
  });

  it("takes a help that nobody filled in for a set without a weight", () => {
    const never = weekly(HELPED, () => 0);
    expect(percentOf(never, "Back")).toBeNull();
    expect(rowOf(never, "Back")!.main.now).toMatchObject({ reps: 10, missing: true });
    // After a big help, an empty one is forgotten and not none
    const once = weekly(HELPED, (ago) => (ago === 0 ? 0 : 30));
    expect(percentOf(once, "Back")).toBe(0);
    expect(rowOf(once, "Back")!.main.now).toEqual({ kg: 30, reps: 10, seconds: null });
    const later = weekly(HELPED, (ago) => (ago < 56 ? 30 : 0));
    expect(percentOf(later, "Back")).toBe(0);
  });

  it("has no help and no percent for a band", () => {
    const row = rowOf(
      weekly("band-assisted-pull-up", () => 0, 8),
      "Back",
    );
    expect(row).toMatchObject({ percent: null, main: { help: false } });
  });

  it("adds what hangs on the body to the body", () => {
    const all = weekly("weighted-pull-up", (ago) => (ago < 56 ? 10 : 5));
    expect(percentOf(all, "Back")).toBeCloseTo(4.76, 1);
    // Without the belt is a weight too
    expect(
      percentOf(
        weekly("weighted-pull-up", (ago) => (ago < 56 ? 5 : 0)),
        "Back",
      ),
    ).toBe(5);
  });

  it("isn't rounded, so that under 5 stays under 5", () => {
    expect(percentOf(weekly(BENCH, step(52.3)))).toBeCloseTo(4.6);
  });

  it.each([
    ["a pain at the exercise", { pain: { after: 1, bar: [] } }, {}],
    ["a pain that names no exercise", {}, { pain: true }],
    ["a day of the way back", { state: "back" as const }, {}],
  ])("never shows a fall for %s", (_, ofExercise, ofWorkout) => {
    const all = weekly(BENCH, (ago) => (ago < 28 ? 40 : 60)).map((w) =>
      w.date === dayBefore(TODAY, 7)
        ? { ...w, ...ofWorkout, exercises: [{ ...w.exercises[0]!, ...ofExercise }] }
        : w,
    );
    expect(percentOf(all)).toBe(0);
  });

  it("knows a pain before the first set", () => {
    const hurt = { ...done(BENCH, []), pain: { after: 0, bar: [] } };
    const all = [...weekly(BENCH, (ago) => (ago < 28 ? 40 : 60)), at(3, hurt)];
    expect(percentOf(all)).toBe(0);
  });

  it("counts two records of one day once", () => {
    const monthly = weekly(BENCH, (ago) => (ago % 28 === 0 ? (ago === 0 ? 60 : 50) : null));
    const twice = monthly.flatMap((w) => [w, { ...w, id: `${w.id}-again` }]);
    expect(percentOf(twice)).toBeNull();
    const day = [at(0, done(BENCH, [set(50)])), at(0, done(BENCH, [set(60)]))];
    expect(rowOf(day)!.main).toMatchObject({ first: null, now: { kg: 60 } });
  });

  it("is there with one month to compare, after about two months", () => {
    expect(percentOf(weekly(BENCH, (ago) => (ago <= 91 ? 50 : null)))).toBe(0);
  });

  it("needs two workouts in both months", () => {
    expect(percentOf([at(40, done(BENCH, [set(50)])), at(0, done(BENCH, [set(60)]))])).toBeNull();
    // After the first six, only this month is left
    expect(percentOf(weekly(BENCH, (ago) => (ago <= 63 ? 50 : null)))).toBeNull();
    const once = weekly(BENCH, (ago) => (ago % 28 === 0 ? 50 : null));
    expect(percentOf(once)).toBeNull();
  });

  it("is not there without a weight", () => {
    const row = rowOf(
      weekly(PULL_UP, () => 0),
      "Back",
    );
    expect(row).toMatchObject({ percent: null, main: { now: { kg: 0, reps: 10 } } });
  });
});

describe("the rows", () => {
  const namesOf = (all: WorkoutRecord[]) => muscleRows(all, TODAY).rows.map((row) => row.muscle);

  it("has each exercise once, in the order of the muscles, a deadlift with the hamstrings", () => {
    const keys = [
      "plank",
      "barbell-deadlift",
      "barbell-back-squat",
      "barbell-overhead-press",
      BENCH,
    ];
    const all = keys.map((key) => at(0, done(key, [set(50)])));
    expect(namesOf(all)).toEqual([
      ...["Chest", "Shoulders", "Quads", "Hamstrings and glutes", "Core"],
    ]);
    expect(muscleRows(all, TODAY).rows.flatMap((row) => row.exercises)).toHaveLength(keys.length);
  });

  it("keeps own exercises of an import and odd sets", () => {
    const sets = [set(0, 0), set(20, 0), set(0, 20), set(10, 20), set(90, 5, { warmup: true })];
    const all = [at(1, done("own-1", sets, "Sled thing"), done("own-2", [set(0, 0)]))];
    const { rows, others } = muscleRows(all, TODAY);
    expect(rows).toEqual([]);
    expect(others.map(({ name, now }) => [name, now.kg, now.reps])).toEqual([
      ["Sled thing", 10, 20],
    ]);
    const own = muscleRows(all, TODAY, { "own-1": ["chest"] });
    expect(own.rows.map((row) => row.muscle)).toEqual(["Chest"]);
  });

  it("takes the best set, by reps and then seconds when there is no weight", () => {
    const sets = [set(0, 8), set(0, 12), set(0, null, { seconds: 90 })];
    expect(rowOf([at(0, done(PULL_UP, sets))], "Back")!.main.now).toEqual({
      ...{ kg: 0, reps: 12, seconds: null },
    });
  });

  it("has the first and the newest set of 3 months, and one when there is one day", () => {
    const all = [at(100, done(BENCH, [set(30)])), at(60, done(BENCH, [set(50)]))];
    expect(rowOf(all)!.main).toMatchObject({ first: null, now: { kg: 50 } });
    // A light day after a heavy one doesn't take its place
    all.push(at(7, done(BENCH, [set(60)])), at(0, done(BENCH, [set(40)])));
    const { first, now, date } = rowOf(all)!.main;
    expect([first?.kg, now.kg, date]).toEqual([50, 60, TODAY]);
  });

  it("has as main exercise the one with the most workouts, then the latest", () => {
    const all = [at(20, done(DB, [set(20)])), at(10, done(DB, [set(20)]))];
    all.push(at(0, done(BENCH, [set(60)])));
    expect(rowOf(all)!.main.key).toBe(DB);
    all.push(at(3, done(BENCH, [set(60)])));
    expect(rowOf(all)!.main.key).toBe(BENCH);
  });

  it("has nothing after months without a workout, and nothing from after today", () => {
    const all = [at(84, done(BENCH, [set(60)])), at(-1, done(DB, [set(20)]))];
    expect(muscleRows(all, TODAY)).toEqual({ rows: [], others: [] });
  });

  it("reads 1,000 workouts fast (about 25 ms alone, more on a busy computer)", () => {
    const keys = [BENCH, DB, PULL_UP, HELPED, "barbell-back-squat", "plank"];
    const all = Array.from({ length: 1000 }, (_, i) =>
      at(i, ...keys.map((key) => done(key, [set(50), set(52), set(54)]))),
    );
    muscleRows(all, TODAY);
    const started = performance.now();
    muscleRows(all, TODAY);
    expect(performance.now() - started).toBeLessThan(250);
  });
});
