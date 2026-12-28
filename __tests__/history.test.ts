import { isWarmupOrDropSetType, pastSets, signal } from "../src/core/history";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";

const TODAY = "2026-12-27";
const BENCH = "barbell-bench-press";
const SQUAT = "barbell-squat";

const set = (parts: Partial<DoneSet>): DoneSet => ({
  kg: 0,
  reps: null,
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
const sets = (kg: number, ...reps: number[]) => reps.map((count) => set({ kg, reps: count }));

const exercise = (parts: Partial<DoneExercise> = {}): DoneExercise => ({
  entryId: "entry",
  key: BENCH,
  name: "Bench press",
  supersetGroup: null,
  pain: null,
  state: null,
  program: false,
  planned: 3,
  asked: null,
  full: null,
  sets: sets(40, 10, 9, 9),
  ...parts,
});

/** A workout on `date` with one bench press, which `bench` changes. */
const workout = (
  date: string,
  parts: Partial<WorkoutRecord> = {},
  bench: Partial<DoneExercise> = {},
): WorkoutRecord => ({
  id: `${date}-${parts.finishedAt ?? ""}`,
  date,
  startedAt: `${date}T17:00:00.000Z`,
  finishedAt: `${date}T18:00:00.000Z`,
  name: "Push",
  sport: "lift",
  routineId: null,
  feel: null,
  pain: false,
  exercises: [exercise(bench)],
  ...parts,
});

const PAIN = { after: 1, bar: [] };

const push = (parts: Partial<WorkoutRecord> = {}, bench: Partial<DoneExercise> = {}) =>
  workout("2026-12-20", { routineId: "push", ...parts }, bench);
const upper = (parts: Partial<WorkoutRecord> = {}, bench: Partial<DoneExercise> = {}) =>
  workout("2026-12-23", { routineId: "upper", ...parts }, { sets: sets(42.5, 8, 8, 8), ...bench });

/** The sets of the last time, for a bench press with only these sets. */
const lastSets = (...done: DoneSet[]) => pastSets([push({}, { sets: done })], BENCH, null)[0];
/** The weight of the first set of each session. */
const weights = (all: WorkoutRecord[], routineId: string | null = null) =>
  pastSets(all, BENCH, routineId).map((session) => session[0]?.weight);

describe("pastSets", () => {
  it("gives only the workouts of the routine", () => {
    const session = [10, 9, 9].map((reps, index) => ({
      setNumber: index + 1,
      setType: null,
      weight: 40,
      reps,
      duration: null,
      distance: null,
    }));
    expect(pastSets([push(), upper()], BENCH, "push")).toEqual([session]);
  });

  it.each(["legs", null])("gives all workouts for the routine %s, the newest first", (routine) => {
    expect(weights([push(), upper()], routine)).toEqual([42.5, 40]);
  });

  it("gives all workouts when the routine has the exercise only without a set", () => {
    const hurt = workout("2026-12-26", { routineId: "legs" }, { sets: [], pain: PAIN });
    expect(weights([push(), upper(), hurt], "legs")).toEqual([42.5, 40]);
  });

  it("gives at most 7", () => {
    const eight = [1, 2, 3, 4, 5, 6, 7, 8].map((day) =>
      workout(`2026-12-0${day}`, {}, { sets: sets(day, 10) }),
    );
    expect(weights(eight)).toEqual([8, 7, 6, 5, 4, 3, 2]);
  });

  it("gives the later one of a day first, also when the times are written differently", () => {
    const early = push({ finishedAt: "2026-12-20T11:30:00.000+02:00" });
    const late = push({ finishedAt: "2026-12-20T10:00:00Z" }, { sets: sets(45, 5) });
    expect(weights([early, late])).toEqual([45, 40]);
    expect(weights([late, early])).toEqual([45, 40]);
  });

  it("gives an exercise that was done twice in a workout as two, the later one first", () => {
    const twice = push({ exercises: [exercise(), exercise({ sets: sets(30, 12) })] });
    expect(weights([twice])).toEqual([30, 40]);
  });

  it("leaves out the other exercises", () => {
    const both = push({ exercises: [exercise({ key: SQUAT, sets: sets(80, 5) }), exercise()] });
    expect(weights([both])).toEqual([40]);
    expect(pastSets([both], "plank", null)).toEqual([]);
  });

  it("keeps the type of a set, and names a warm-up that has none", () => {
    const types = lastSets(
      set({ kg: 20, reps: 10, warmup: true }),
      set({ kg: 30, reps: 5, warmup: true, setType: "Warm-up" }),
      set({ kg: 40, reps: 8 }),
      set({ kg: 32, reps: 8, setType: "Drop Set" }),
    )?.map(({ setType }) => setType);
    expect(types).toEqual(["warmup", "Warm-up", null, "Drop Set"]);
  });

  it("gives a plank its seconds and no weight", () => {
    expect(lastSets(set({ seconds: 30 }))).toEqual([
      { setNumber: 1, setType: null, weight: null, reps: null, duration: 30, distance: null },
    ]);
  });

  it("gives a distance in km", () => {
    expect(lastSets(set({ meters: 200 }))).toEqual([
      { setNumber: 1, setType: null, weight: null, reps: null, duration: null, distance: 0.2 },
    ]);
  });

  it("leaves out a set without values, and keeps one with 0 reps", () => {
    const left = lastSets(set({}), set({ reps: 0 }), set({ rpe: 8 }), set({ kg: 40 }));
    expect(left?.map(({ setNumber, weight, reps }) => [setNumber, weight, reps])).toEqual([
      [1, null, 0],
      [2, 40, null],
    ]);
  });

  it("leaves out a workout without a set that has values", () => {
    expect(weights([push(), upper({}, { sets: [set({})] })])).toEqual([40]);
  });
});

describe("signal", () => {
  const hard = { feel: "hard" } as const;

  it("counts two hard days", () => {
    expect(signal([push(hard), upper(hard)], BENCH, TODAY)).toEqual({
      exercise_id: BENCH,
      last_performed_date: "2026-12-23",
      days_since_last_performed: 4,
      last_difficulty: "too_hard",
      last_pain: null,
      too_easy_streak: 0,
      too_hard_streak: 2,
      pain_streak: 0,
      avg_rpe: null,
      avg_rir: null,
      sessions_in_variation_window: 2,
    });
  });

  it.each([
    ["easy", "too_easy", 2, 0],
    ["ok", "just_right", 0, 0],
    ["hard", "too_hard", 0, 2],
    [null, null, 0, 0],
  ] as const)("reads the answer %s as %s", (feel, difficulty, easy, tooHard) => {
    expect(signal([push({ feel }), upper({ feel })], BENCH, TODAY)).toMatchObject({
      last_difficulty: difficulty,
      too_easy_streak: easy,
      too_hard_streak: tooHard,
    });
  });

  it.each(["sore", "back", "hurt", "injury"] as const)(
    "takes no answer from a day with the state %s",
    (state) => {
      expect(signal([push(hard), upper(hard, { state })], BENCH, TODAY)).toMatchObject({
        last_difficulty: null,
        too_hard_streak: 0,
        sessions_in_variation_window: 2,
      });
    },
  );

  it("takes the answer of a tired day", () => {
    const all = [push(hard), upper(hard, { state: "tired" })];
    expect(signal(all, BENCH, TODAY)).toMatchObject({
      last_difficulty: "too_hard",
      too_hard_streak: 2,
    });
  });

  it("counts two workouts on one day as one", () => {
    const late = upper({ ...hard, finishedAt: "2026-12-23T20:00:00.000Z" });
    expect(signal([push(hard), upper(hard), late], BENCH, TODAY)).toMatchObject({
      too_hard_streak: 2,
      sessions_in_variation_window: 2,
    });
  });

  it.each([
    ["the newest answer", { feel: "easy" }, {}, "too_easy"],
    ["the answer before it when the newest has none", { feel: null }, {}, "too_hard"],
    [
      "the answer before it when the newest was sore",
      { feel: "easy" },
      { state: "sore" },
      "too_hard",
    ],
  ] as const)("takes for a day %s", (_, answer, bench, difficulty) => {
    const late = upper({ ...answer, finishedAt: "2026-12-23T20:00:00.000Z" }, bench);
    expect(signal([late, upper(hard)], BENCH, TODAY)?.last_difficulty).toBe(difficulty);
  });

  it("looks at the last three days for a streak", () => {
    const four = ["2026-12-14", "2026-12-17", "2026-12-20", "2026-12-23"].map((date) =>
      workout(date, hard, { pain: PAIN }),
    );
    expect(signal(four, BENCH, TODAY)).toMatchObject({
      too_hard_streak: 3,
      pain_streak: 3,
      sessions_in_variation_window: 4,
    });
  });

  it("ends a streak at another answer", () => {
    const first = workout("2026-12-17", hard);
    const all = [first, push({ feel: "ok" }), upper(hard)];
    expect(signal(all, BENCH, TODAY)?.too_hard_streak).toBe(1);
  });

  it("knows pain in the exercise, also without a finished set", () => {
    const all = [push(), upper({}, { pain: { after: 0, bar: [] }, state: "hurt", sets: [] })];
    expect(signal(all, BENCH, TODAY)).toMatchObject({ last_pain: "exercise", pain_streak: 1 });
  });

  it("knows pain without an exercise, which is no streak", () => {
    expect(signal([push(), upper({ pain: true })], BENCH, TODAY)).toMatchObject({
      last_pain: "session",
      pain_streak: 0,
    });
  });

  it("leaves out pain in another exercise", () => {
    const squats = exercise({ key: SQUAT, pain: PAIN });
    const all = [push(), upper({ exercises: [exercise(), squats] })];
    expect(signal(all, BENCH, TODAY)).toMatchObject({ last_pain: null, pain_streak: 0 });
  });

  it("counts pain in either workout of a day, and the one in the exercise first", () => {
    const early = upper({}, { pain: PAIN });
    const late = upper({ pain: true, finishedAt: "2026-12-23T20:00:00.000Z" });
    expect(signal([early, late], BENCH, TODAY)).toMatchObject({
      last_pain: "exercise",
      pain_streak: 1,
    });
  });

  it("looks back 28 days, with the 28th included", () => {
    expect(signal([workout("2026-11-28")], BENCH, TODAY)).toBeNull();
    expect(signal([workout("2026-11-29")], BENCH, TODAY)).toMatchObject({
      days_since_last_performed: 28,
      sessions_in_variation_window: 0,
    });
    expect(signal([workout("2026-11-30")], BENCH, TODAY)).toMatchObject({
      days_since_last_performed: 27,
      sessions_in_variation_window: 1,
    });
  });

  it("counts a date after today as today, when the phone went back over a time zone", () => {
    const all = [workout("2026-12-28", {}, { pain: PAIN })];
    expect(signal(all, BENCH, TODAY)).toMatchObject({
      days_since_last_performed: 0,
      last_pain: "exercise",
    });
  });

  it("counts a workout dated tomorrow and one of today as one day", () => {
    const all = [workout("2026-12-28"), workout(TODAY)];
    expect(signal(all, BENCH, TODAY)).toMatchObject({
      last_performed_date: TODAY,
      sessions_in_variation_window: 1,
    });
  });

  it("is null without the exercise", () => {
    expect(signal([], BENCH, TODAY)).toBeNull();
    expect(signal([push(), upper()], SQUAT, TODAY)).toBeNull();
  });

  it("averages the sets of the last day, without warm-ups", () => {
    const early = upper(
      {},
      { sets: [set({ reps: 5, rpe: 1, rir: 9, warmup: true }), set({ reps: 5, rpe: 7, rir: 3 })] },
    );
    const late = upper(
      { finishedAt: "2026-12-23T20:00:00.000Z" },
      { sets: [set({ reps: 5, rpe: 8, rir: 0 }), set({ reps: 5, rpe: 9 }), set({ reps: 5 })] },
    );
    const before = push({}, { sets: [set({ reps: 5, rpe: 2, rir: 8 })] });
    expect(signal([before, early, late], BENCH, TODAY)).toMatchObject({ avg_rpe: 8, avg_rir: 1.5 });
  });
});

/** The same numbers from 0 to 1 on every run (mulberry32). */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

it("gives the same in any order of the workouts, and changes nothing in them", () => {
  const random = seeded(20261227);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const shuffled = <T>(list: T[]): T[] =>
    list
      .map((item) => ({ item, place: random() }))
      .sort((a, b) => a.place - b.place)
      .map(({ item }) => item);

  for (let round = 0; round < 500; round++) {
    // Few days and hours, so that workouts often end at the same time
    const all = Array.from({ length: 10 }, (_, index) => {
      const date = pick(["2026-12-20", "2026-12-21", "2026-12-23", "2026-12-26"]);
      return workout(
        date,
        {
          id: `workout-${index}`,
          finishedAt: `${date}T${pick(["10", "18"])}:00:00.000Z`,
          routineId: pick(["push", "upper", null]),
          feel: pick(["easy", "ok", "hard", null]),
          pain: pick([true, false]),
        },
        {
          key: pick([BENCH, BENCH, SQUAT]),
          pain: pick([PAIN, null]),
          state: pick(["sore", null]),
          sets: [set({ kg: 40 + index, reps: 8, rpe: pick([6, 7.3, 8.1, null]) })],
        },
      );
    });
    const before = JSON.stringify(all);
    const other = shuffled(all);
    for (const routineId of ["push", null]) {
      expect(pastSets(other, BENCH, routineId)).toEqual(pastSets(all, BENCH, routineId));
    }
    expect(signal(other, BENCH, TODAY)).toEqual(signal(all, BENCH, TODAY));
    expect(JSON.stringify(all)).toBe(before);
  }
});

it("exports the check for warm-ups and drop sets", () => {
  expect(["warmup", "Drop Set", "normal", null].map(isWarmupOrDropSetType)).toEqual([
    true,
    true,
    false,
    false,
  ]);
});
