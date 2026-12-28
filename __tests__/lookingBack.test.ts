import { newBests, numbersOf } from "../src/core/lookingBack";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";

const BENCH = "barbell-bench-press";
const HELPED = "machine-assisted-pull-up";
/** A Monday. */
const TODAY = "2026-03-16";

const set = (kg: number, reps: number, more: Partial<DoneSet> = {}): DoneSet => ({
  ...{ kg, reps, seconds: null, warmup: false, meters: null, setType: "normal" },
  ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: null },
  ...more,
});
const done = (key: string, sets: DoneSet[], more: Partial<DoneExercise> = {}): DoneExercise => ({
  ...{ entryId: `entry-${key}`, key, name: key, supersetGroup: null, pain: null, state: null },
  ...{ program: false, planned: sets.length, asked: null, full: null, sets },
  ...more,
});
const workout = (
  date: string,
  exercises: DoneExercise[],
  more: Partial<WorkoutRecord> = {},
): WorkoutRecord => ({
  ...{ id: date, date, name: date, sport: "lift", routineId: null, feel: null, pain: false },
  ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T10:45:00.000Z`, exercises },
  ...more,
});
const bench = (date: string, ...sets: DoneSet[]) => workout(date, [done(BENCH, sets)]);
const hurt = (date: string, ...sets: DoneSet[]) =>
  workout(date, [done(BENCH, sets, { pain: { after: 1, bar: [] } })]);
const bests = (...all: WorkoutRecord[]) => newBests(all, TODAY);

describe("new bests this month", () => {
  it("is the heaviest set of this month that beats every earlier workout", () => {
    const all = [
      bench("2026-02-02", set(60, 10)),
      bench("2026-03-02", set(62.5, 5), set(80, 3, { warmup: true })),
      bench("2026-03-09", set(65, 6), set(65, 8), set(90, 0)),
    ];
    expect(bests(...all)).toEqual([
      { key: BENCH, name: BENCH, help: false, kg: 65, reps: 8, seconds: null },
    ]);
  });

  it("is none for a first workout, a tie or a best of an earlier month", () => {
    expect(bests(bench("2026-03-02", set(60, 10), set(70, 5)))).toEqual([]);
    expect(bests(bench("2026-02-02", set(60, 8)), bench("2026-03-02", set(60, 12)))).toEqual([]);
    expect(bests(bench("2026-02-02", set(60, 8)), bench("2026-02-09", set(70, 8)))).toEqual([]);
  });

  it("takes a later day as no earlier workout, whatever the order of the log", () => {
    const later = bench("2026-03-09", set(60, 5));
    const first = bench("2026-03-02", set(70, 5));
    expect(bests(later, first)).toEqual([]);
  });

  it("takes nothing from a set whose weight nobody put in", () => {
    const at = (key: string, date: string, kg: number) => workout(date, [done(key, [set(kg, 8)])]);
    expect(bests(at(BENCH, "2026-03-02", 0), at(BENCH, "2026-03-09", 60))).toEqual([]);
  });

  it("is less help for an assisted machine", () => {
    const helped = (date: string, kg: number) => workout(date, [done(HELPED, [set(kg, 8)])]);
    expect(bests(helped("2026-02-02", 30), helped("2026-03-02", 25))).toMatchObject([
      { key: HELPED, help: true, kg: 25 },
    ]);
    expect(bests(helped("2026-02-02", 25), helped("2026-03-02", 30))).toEqual([]);
    // Once done with no help, some help is no best
    const none = [helped("2026-02-02", 30), helped("2026-02-09", 0), helped("2026-03-02", 20)];
    expect(bests(...none)).toEqual([]);
  });

  it("is never a set done in pain, which still has to be beaten", () => {
    const start = bench("2026-02-02", set(60, 8));
    expect(bests(start, hurt("2026-03-02", set(70, 8)))).toEqual([]);
    expect(bests(start, hurt("2026-03-02", set(70, 8)), bench("2026-03-09", set(65, 8)))).toEqual(
      [],
    );
    // A best that a heavier set in pain went past is not the best any more
    expect(bests(start, bench("2026-03-02", set(65, 8)), hurt("2026-03-09", set(70, 8)))).toEqual(
      [],
    );
  });

  it("is never from a workout where something hurt and no exercise was named", () => {
    const sore = { ...bench("2026-03-02", set(70, 8)), pain: true };
    expect(bests(bench("2026-02-02", set(60, 8)), sore)).toEqual([]);
    expect(bests(bench("2026-02-02", set(60, 8)), sore, bench("2026-03-09", set(65, 8)))).toEqual(
      [],
    );
  });

  it("takes an exercise that comes twice in one workout as one time", () => {
    const twice = (date: string, pain: DoneExercise["pain"]) =>
      workout(date, [
        done(BENCH, [set(60, 8)], { pain }),
        done(BENCH, [set(70, 8)], { entryId: "again" }),
      ]);
    // A first workout
    expect(bests(twice("2026-03-02", null))).toEqual([]);
    // It hurt in one of the two
    expect(
      bests(bench("2026-02-02", set(50, 8)), twice("2026-03-02", { after: 1, bar: [] })),
    ).toEqual([]);
  });

  it("says the longest time of two ties, as it says the most reps", () => {
    const held = (date: string, seconds: number) =>
      workout(date, [done(BENCH, [set(20, 0, { reps: null, seconds })])]);
    const start = held("2026-02-02", 20);
    const heavier = workout("2026-03-02", [done(BENCH, [set(25, 0, { reps: null, seconds: 20 })])]);
    const longer = workout("2026-03-09", [done(BENCH, [set(25, 0, { reps: null, seconds: 45 })])]);
    expect(bests(start, heavier, longer)).toMatchObject([{ kg: 25, seconds: 45 }]);
  });

  it("leaves out swims and workouts after today, newest first", () => {
    const swim = (date: string, kg: number) =>
      workout(date, [done("swim-easy", [set(kg, 1)])], { sport: "swim" });
    const squat = (date: string, kg: number) =>
      workout(date, [done("barbell-back-squat", [set(kg, 5)])]);
    const all = [
      ...[swim("2026-02-02", 1), swim("2026-03-02", 2)],
      ...[bench("2026-02-02", set(60, 8)), bench("2026-03-02", set(65, 8))],
      ...[squat("2026-02-03", 80), squat("2026-03-09", 85), squat("2026-03-20", 100)],
    ];
    expect(bests(...all).map((b) => [b.key, b.kg])).toEqual([
      ["barbell-back-squat", 85],
      [BENCH, 65],
    ]);
  });
});

describe("the numbers", () => {
  const swim = workout("2026-03-16", [done("swim-easy", [set(0, 0, { meters: 800 })])], {
    sport: "swim",
  });

  it("counts workouts of every sport, and sets and kg of lifts", () => {
    const sets = [set(60, 10), set(60, 10), set(20, 10, { warmup: true })];
    const numbers = numbersOf(
      [swim, bench("2026-03-16", ...sets), bench("2026-03-15", set(100, 1))],
      TODAY,
    );
    expect(numbers).toMatchObject({ workouts: 2, sets: 2 });
    expect(numbers.weeks).toHaveLength(8);
    expect(numbers.weeks[0]).toEqual({ monday: "2026-01-26", kg: 0, meters: 0 });
    expect(numbers.weeks[6]).toEqual({ monday: "2026-03-09", kg: 100, meters: 0 });
    expect(numbers.weeks[7]).toEqual({ monday: "2026-03-16", kg: 1200, meters: 800 });
  });

  it("counts the weeks in a row, and waits for the end of this week", () => {
    const row = (...dates: string[]) =>
      numbersOf(
        dates.map((date) => bench(date, set(60, 1))),
        TODAY,
      ).weeksInRow;
    expect(row()).toBe(0);
    expect(row("2026-03-16")).toBe(1);
    // Nothing yet this week
    expect(row("2026-03-15", "2026-03-02")).toBe(2);
    expect(row("2026-03-16", "2026-03-09", "2026-03-02", "2026-02-16")).toBe(3);
    expect(row("2026-03-08")).toBe(0);
  });
});
