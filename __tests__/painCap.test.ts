import { byId } from "../src/catalog/types";
import { easier, heavierKg, lighterKg } from "../src/core/loads";
import { allDone, liftDays, painCap, painsInRow } from "../src/core/painCap";
import type { Cap, LiftDay } from "../src/core/painCap";
import { routineExercise } from "../src/core/routineTypes";
import type { ProgramLift, RoutineExercise } from "../src/core/routineTypes";
import type { LoggedSet, TargetSet } from "../src/core/targetTypes";
import type { DoneExercise, DoneSet, Feel, WorkoutRecord } from "../src/core/workoutTypes";

const TODAY = "2026-12-27";

function exerciseOf(id: string, program: ProgramLift | null = null): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), program };
}

const bench = exerciseOf("barbell-bench-press");
const gzclp = exerciseOf("barbell-bench-press", { kind: "t1" });
const w531 = exerciseOf("barbell-bench-press", { kind: "w531" });
const dumbbells = exerciseOf("dumbbell-bench-press");
const pushUp = exerciseOf("push-up");
const plank = exerciseOf("plank");
const assisted = exerciseOf("assisted-pull-up");
const dip = exerciseOf("weighted-chest-dip");
const weightedPlank = exerciseOf("weighted-plank");

const keyOf = (e: RoutineExercise): string => e.catalogId ?? "";
const reps = (kg: number, count: number): TargetSet => ({ kg, reps: count, seconds: null });
const seconds = (kg: number, count: number): TargetSet => ({ kg, reps: null, seconds: count });
const three = (set: TargetSet): TargetSet[] => [set, set, set];
const amountOf = (set: Pick<LoggedSet, "reps" | "seconds">): number => set.reps ?? set.seconds ?? 0;

function doneSet({ kg, reps, seconds }: TargetSet, warmup = false): DoneSet {
  const outside = { meters: null, setType: null, restSeconds: null, rir: null, rpe: null };
  return { kg, reps, seconds, warmup, ...outside, startedAt: null, completedAt: null };
}

/** The sets under the cap, as simple as it gets. How a program gets lighter is in capped(). */
function under(e: RoutineExercise, full: TargetSet[], cap: Cap | null): TargetSet[] {
  if (!cap) return full;
  const least = (value: number | null, most: number | null) =>
    value === null || most === null ? value : Math.min(value, most);
  return full.map((set) => {
    switch (cap.unit) {
      case "kg": {
        const kg = easier(e, set.kg, cap.most);
        return { kg, reps: least(set.reps, cap.reps), seconds: least(set.seconds, cap.reps) };
      }
      case "reps":
        return { ...set, reps: least(set.reps, cap.most) };
      case "seconds":
        return { ...set, seconds: least(set.seconds, cap.most) };
    }
  });
}

type Day = {
  /** What was done, when it isn't all that was asked for. */
  did?: TargetSet[];
  /** After how many sets it hurt. */
  hurt?: number;
  feel?: Feel;
  /** A workout from outside the app. */
  outside?: true;
  /** Something hurt, but not this exercise. */
  hurtElsewhere?: true;
  /** What was asked for, when it isn't what the cap allows. */
  asked?: TargetSet[];
};

const good: Day = {};
const hurt: Day = { hurt: 1 };

/** One workout with the exercise, on the day with this number. */
function workout(
  e: RoutineExercise,
  number: number,
  full: TargetSet[],
  asked: TargetSet[],
  day: Day = good,
): WorkoutRecord {
  const date = `2026-11-${String(number + 1).padStart(2, "0")}`;
  const sets = day.hurt === 0 ? [] : (day.did ?? asked);
  const bar = day.hurt === 0 ? (day.did ?? asked) : [];
  const exercise: DoneExercise = {
    entryId: `entry-${number}`,
    key: keyOf(e),
    name: e.name,
    supersetGroup: null,
    pain: day.hurt === undefined ? null : { after: day.hurt, bar },
    state: null,
    program: e.program !== null,
    planned: full.length,
    asked: day.outside ? null : asked,
    full: day.outside ? null : full,
    sets: sets.map((set) => doneSet(set)),
  };
  return {
    id: `workout-${number}`,
    date,
    startedAt: `${date}T10:00:00.000Z`,
    finishedAt: `${date}T11:00:00.000Z`,
    name: "Workout",
    sport: "lift",
    routineId: null,
    feel: day.feel ?? "ok",
    pain: day.hurtElsewhere ?? false,
    exercises: [exercise],
  };
}

const capAfter = (all: WorkoutRecord[], e: RoutineExercise): Cap | null =>
  painCap(liftDays(all, keyOf(e)), e, TODAY);

/** Does one workout after the other, each with the sets that the cap allows. */
function chain(e: RoutineExercise, full: TargetSet[], days: Day[]) {
  const all: WorkoutRecord[] = [];
  const caps: (Cap | null)[] = [];
  const targets: TargetSet[][] = [];
  for (const day of days) {
    const asked = day.asked ?? targets.at(-1) ?? full;
    all.push(workout(e, all.length, full, asked, day));
    const cap = capAfter(all, e);
    caps.push(cap);
    targets.push(under(e, full, cap));
  }
  return { all, caps, targets };
}

const heaviest = (sets: TargetSet[]): number => Math.max(...sets.map(({ kg }) => kg));
const longest = (sets: TargetSet[]): number => Math.max(...sets.map(amountOf));
const times = (count: number, day: Day): Day[] => Array.from({ length: count }, () => day);

const at62 = three(reps(62.5, 6));
const by40: Day = { did: three(reps(40, 6)), hurt: 3 };

describe("the next weight", () => {
  it.each<[string, RoutineExercise, TargetSet[], Day[], number[]]>([
    ["bench press", bench, at62, [hurt, ...times(4, good)], [55, 55, 57.5, 60, 62.5]],
    [
      "40 kg by hand",
      bench,
      at62,
      [by40, ...times(12, good)],
      [35, 35, 37.5, 40, 42.5, 45, 47.5, 50, 52.5, 55, 57.5, 60, 62.5],
    ],
    [
      "hurt again",
      bench,
      at62,
      [hurt, hurt, ...times(7, good)],
      [55, 47.5, 47.5, 50, 52.5, 55, 57.5, 60, 62.5],
    ],
    [
      "hurt between good ones",
      bench,
      at62,
      [hurt, good, hurt, good, good],
      [55, 55, 47.5, 47.5, 50],
    ],
    ["one set of 2", bench, at62, [hurt, good, { did: [reps(55, 2)] }], [55, 55, 55]],
    ["too hard", bench, at62, [hurt, good, { feel: "hard" }], [55, 55, 55]],
    ["before the first set", bench, at62, [{ hurt: 0 }], [55]],
    ["GZCLP", gzclp, three(reps(42.5, 3)), [hurt], [37.5]],
    ["5/3/1", w531, [reps(35, 5), reps(40, 5), reps(45, 5)], [{ hurt: 3 }], [40]],
    ["dumbbells of 2 kg", dumbbells, three(reps(2, 10)), [hurt], [2]],
    ["empty bar", bench, three(reps(20, 8)), times(5, hurt), [20, 20, 20, 20, 20]],
    ["more help", assisted, three(reps(30, 8)), [hurt, good, good], [35, 35, 30]],
    ["more help from 40 kg", assisted, three(reps(40, 8)), [hurt, good, good], [45, 45, 40]],
  ])("%s", (_name, e, full, days, expected) => {
    expect(chain(e, full, days).targets.map(heaviest)).toEqual(expected);
  });
});

describe("the next reps or seconds without a weight", () => {
  it.each<[string, RoutineExercise, TargetSet[], Day[], number[]]>([
    ["push-ups", pushUp, three(reps(0, 12)), [hurt, ...times(4, good)], [9, 9, 10, 11, 12]],
    [
      "plank",
      plank,
      three(seconds(0, 60)),
      [hurt, ...times(6, good)],
      [45, 45, 48, 51, 54, 57, 60],
    ],
    ["at least 3", pushUp, three(reps(0, 4)), [hurt, hurt], [3, 3]],
    ["never more than what hurt", pushUp, three(reps(0, 2)), [hurt], [2]],
  ])("%s", (_name, e, full, days, expected) => {
    expect(chain(e, full, days).targets.map(longest)).toEqual(expected);
  });

  it("names the unit", () => {
    expect(chain(pushUp, three(reps(0, 12)), [hurt]).caps).toEqual([
      { unit: "reps", most: 9, reps: null },
    ]);
    expect(chain(plank, three(seconds(0, 60)), [hurt]).caps).toEqual([
      { unit: "seconds", most: 45, reps: null },
    ]);
  });
});

describe("pain at the smallest weight", () => {
  it.each<[string, RoutineExercise, TargetSet[], Day[], [number, number][]]>([
    [
      "dumbbells of 2 kg",
      dumbbells,
      three(reps(2, 10)),
      [hurt, ...times(4, good)],
      [
        [2, 7],
        [2, 7],
        [2, 8],
        [2, 9],
        [2, 10],
      ],
    ],
    [
      "empty bar",
      bench,
      three(reps(20, 8)),
      times(3, hurt),
      [
        [20, 6],
        [20, 4],
        [20, 3],
      ],
    ],
    [
      "weighted dip",
      dip,
      three(reps(2.5, 8)),
      [hurt, good, good],
      [
        [0, 8],
        [0, 8],
        [2.5, 8],
      ],
    ],
    [
      "weighted dip, hurt twice",
      dip,
      three(reps(2.5, 8)),
      [hurt, hurt, ...times(4, good)],
      [
        [0, 8],
        [0, 6],
        [0, 6],
        [0, 7],
        [0, 8],
        [2.5, 8],
      ],
    ],
    [
      "weighted plank, hurt twice",
      weightedPlank,
      three(seconds(2.5, 20)),
      [hurt, hurt, ...times(4, good)],
      [
        [0, 20],
        [0, 15],
        [0, 15],
        [0, 18],
        [0, 20],
        [2.5, 20],
      ],
    ],
    [
      "first the reps come back, then the weight",
      dumbbells,
      three(reps(4, 8)),
      [hurt, hurt, ...times(5, good)],
      [
        [2, 8],
        [2, 6],
        [2, 6],
        [2, 7],
        [2, 8],
        [4, 8],
        [4, 8],
      ],
    ],
  ])("%s", (_name, e, full, days, expected) => {
    const { targets } = chain(e, full, days);
    expect(targets.map((sets) => [heaviest(sets), longest(sets)])).toEqual(expected);
  });

  it("has reps only when the weight can't go down", () => {
    const { caps } = chain(dip, three(reps(2.5, 8)), [hurt, hurt]);
    expect(caps).toEqual([
      { unit: "kg", most: 0, reps: null },
      { unit: "kg", most: 0, reps: 6 },
    ]);
  });

  it("knows a dip that was done without its weight", () => {
    // It hurt at 0 kg, so 2.5 kg would be more than what hurt
    const { caps } = chain(dip, three(reps(2.5, 8)), [{ did: three(reps(0, 8)), hurt: 1 }]);
    expect(caps).toEqual([{ unit: "kg", most: 0, reps: 6 }]);
  });

  it("lets the weight go up when the plan has fewer reps than the cap", () => {
    const all = [
      workout(dumbbells, 0, three(reps(2, 12)), three(reps(2, 12)), hurt),
      ...[1, 2].map((n) => workout(dumbbells, n, three(reps(4, 8)), three(reps(2, 8)))),
    ];
    expect(capAfter(all, dumbbells)).toEqual({ unit: "kg", most: 4, reps: null });
  });
});

describe("the end of a cap", () => {
  it.each<[string, RoutineExercise, TargetSet[], number]>([
    ["bench press", bench, at62, 4],
    ["push-ups", pushUp, three(reps(0, 12)), 4],
    ["plank", plank, three(seconds(0, 60)), 6],
    ["assisted", assisted, three(reps(30, 8)), 2],
    ["dumbbells of 2 kg", dumbbells, three(reps(2, 10)), 4],
    ["weighted dip", dip, three(reps(2.5, 8)), 2],
    // Its last step is at 5 kg of help, because the step is 5 kg and one step always stays
    ["less help than one step", assisted, three(reps(2, 8)), 2],
  ])("%s: one good workout at the plan ends it", (_name, e, full, goods) => {
    const { caps } = chain(e, full, [hurt, ...times(goods + 1, good)]);
    expect(caps.slice(0, -1)).not.toContain(null);
    expect(caps.at(-1)).toBeNull();
  });

  it("goes up one step and not to the plan after a heavier workout by hand", () => {
    const { targets } = chain(bench, at62, [hurt, good, { did: at62 }]);
    expect(targets.map(heaviest)).toEqual([55, 55, 57.5]);
  });

  it("counts to the highest plan since the pain", () => {
    const { all } = chain(bench, at62, [hurt, good]);
    all.push(workout(bench, 2, three(reps(50, 6)), three(reps(50, 6))));
    all.push(workout(bench, 3, three(reps(55, 6)), three(reps(55, 6))));
    expect(capAfter(all, bench)?.most).toBe(57.5);
  });

  it("keeps the highest plan from before a second pain", () => {
    const { all } = chain(bench, at62, [hurt]);
    all.push(workout(bench, 1, three(reps(50, 6)), three(reps(50, 6)), hurt));
    for (const [index, kg] of [45, 45, 47.5, 50].entries()) {
      all.push(workout(bench, index + 2, three(reps(50, 6)), three(reps(kg, 6))));
    }
    expect(capAfter(all, bench)?.most).toBe(52.5);
  });

  it("counts to the weight that hurt when the plan has no weight yet", () => {
    const { caps } = chain(bench, three(reps(0, 6)), [
      { did: at62, hurt: 3 },
      { asked: three(reps(55, 6)) },
    ]);
    expect(caps.map((cap) => cap?.most)).toEqual([55, 55]);
  });
});

describe("what changes nothing", () => {
  const after = (day: Day) => chain(bench, at62, [hurt, good, day]).targets.map(heaviest);

  it.each<[string, Day]>([
    ["a missing set", { did: [reps(55, 6), reps(55, 6)] }],
    ["a missing rep", { did: [reps(55, 6), reps(55, 6), reps(55, 5)] }],
    ["a set that was too light", { did: [reps(55, 6), reps(55, 6), reps(52.5, 6)] }],
    ["a day that an injury made lighter", { asked: three(reps(40, 6)) }],
    ["pain in another place", { hurtElsewhere: true }],
    ["a workout from outside the app", { outside: true }],
  ])("%s", (_name, day) => {
    expect(after(day)).toEqual([55, 55, 55]);
  });

  it("a good day after today", () => {
    const { all } = chain(bench, at62, [hurt, good, good]);
    const days = liftDays(all, keyOf(bench));
    expect(painCap(days, bench, "2026-11-02")?.most).toBe(55);
    expect(painCap(days, bench, "2026-11-03")?.most).toBe(55);
    expect(painCap(days, bench, "2026-11-04")?.most).toBe(57.5);
  });

  it("the second time that the exercise comes in one workout", () => {
    const { all } = chain(bench, at62, [hurt, good]);
    const twice = all[1]!;
    twice.exercises.push(...twice.exercises);
    expect(capAfter(all, bench)?.most).toBe(55);
  });
});

it("counts a pain after today, as after a flight to another time zone", () => {
  const days = liftDays(chain(bench, at62, [good, hurt, good, good]).all, keyOf(bench));
  expect(painCap(days, bench, "2026-11-01")).toEqual({ unit: "kg", most: 55, reps: null });
});

describe("the weight that hurt", () => {
  const mixed = [reps(60, 6), reps(50, 6), reps(40, 6)];

  it("is the lightest of the sets before the pain", () => {
    expect(chain(bench, at62, [{ did: mixed, hurt: 2 }]).caps[0]?.most).toBe(45);
    expect(chain(bench, at62, [{ did: mixed, hurt: 3 }]).caps[0]?.most).toBe(35);
  });

  it("is the heaviest one in a program", () => {
    expect(chain(gzclp, at62, [{ did: mixed, hurt: 3 }]).caps[0]?.most).toBe(52.5);
  });

  it("counts from the fewest reps at the smallest weight", () => {
    const did = [reps(20, 12), reps(20, 8)];
    expect(chain(bench, three(reps(20, 12)), [{ did, hurt: 2 }]).caps[0]?.reps).toBe(6);
  });

  it("never brings the cap up", () => {
    const { caps } = chain(bench, at62, [by40, { did: at62, hurt: 1 }]);
    expect(caps.map((cap) => cap?.most)).toEqual([35, 35]);
  });

  it("is the cap when no weight was noted", () => {
    const { caps } = chain(bench, at62, [hurt, { did: three(reps(0, 6)), hurt: 1 }]);
    expect(caps).toEqual([
      { unit: "kg", most: 55, reps: null },
      { unit: "kg", most: 47.5, reps: null },
    ]);
  });
});

describe("the weight that hurt when 0 kg was noted", () => {
  const without = (sets: TargetSet[]) => sets.map((set) => ({ ...set, kg: 0 }));

  it.each<[string, RoutineExercise, TargetSet[], Day[], [number, number | null][]]>([
    ["is the one asked for", bench, at62, [{ did: without(at62), hurt: 1 }], [[55, null]]],
    [
      "is the one asked for when the plan has more",
      bench,
      at62,
      [{ asked: three(reps(40, 6)), did: without(at62), hurt: 1 }],
      [[35, null]],
    ],
    [
      "is also known before the first set",
      bench,
      at62,
      [{ did: without(at62), hurt: 0 }],
      [[55, null]],
    ],
    [
      "is the one of the same set",
      bench,
      [reps(62.5, 6), reps(50, 6), reps(40, 6)],
      [{ did: [reps(62.5, 6), reps(0, 6), reps(40, 6)], hurt: 2 }],
      [[45, null]],
    ],
    [
      "is the heaviest of a program so far",
      w531,
      [reps(35, 5), reps(40, 5), reps(45, 5)],
      [{ did: three(reps(0, 5)), hurt: 2 }],
      [[35, null]],
    ],
    [
      "is the last one asked for in a set more than planned",
      bench,
      [reps(62.5, 6), reps(50, 6)],
      [{ did: [reps(62.5, 6), reps(60, 6), reps(0, 6)], hurt: 3 }],
      [[45, null]],
    ],
    [
      "is the help asked for",
      assisted,
      three(reps(30, 8)),
      [{ did: three(reps(0, 8)), hurt: 1 }],
      [[35, null]],
    ],
    [
      "brings the reps down at the smallest weight",
      bench,
      three(reps(20, 8)),
      times(2, { did: three(reps(0, 8)), hurt: 1 }),
      [
        [20, 6],
        [20, 6],
      ],
    ],
    [
      "is never more than the cap",
      bench,
      at62,
      [hurt, { asked: at62, did: without(at62), hurt: 1 }],
      [
        [55, null],
        [47.5, null],
      ],
    ],
    [
      "is the cap when there is no plan and nothing was asked for",
      bench,
      at62,
      [hurt, { did: without(at62), hurt: 1, outside: true }],
      [
        [55, null],
        [47.5, null],
      ],
    ],
  ])("%s", (_name, e, full, days, expected) => {
    const { caps } = chain(e, full, days);
    expect(caps).toEqual(expected.map(([most, count]) => ({ unit: "kg", most, reps: count })));
  });

  it.each<[string, TargetSet[] | null]>([
    ["nothing was asked for", null],
    ["it was asked for without a weight", without(at62)],
  ])("is the one of the plan when %s", (_name, asked) => {
    const day = workout(bench, 0, at62, at62, { did: without(at62), hurt: 1 });
    day.exercises[0]!.asked = asked;
    expect(capAfter([day], bench)).toEqual({ unit: "kg", most: 55, reps: null });
  });

  it("goes by reps when the plan has no weight either", () => {
    const { caps } = chain(bench, without(at62), [hurt]);
    expect(caps).toEqual([{ unit: "reps", most: 4, reps: null }]);
  });

  it("is 0 kg for a pull-up without its weight", () => {
    const { caps } = chain(exerciseOf("weighted-pull-up"), three(reps(10, 8)), [
      { did: three(reps(0, 8)), hurt: 1 },
    ]);
    expect(caps).toEqual([{ unit: "kg", most: 0, reps: 6 }]);
  });
});

describe("the log", () => {
  it("has no cap without the workout with the pain", () => {
    const { all } = chain(bench, at62, [hurt, good]);
    expect(capAfter(all.slice(1), bench)).toBeNull();
  });

  it("counts from the corrected weight", () => {
    const corrected = workout(bench, 0, at62, at62, { did: three(reps(60, 6)), hurt: 3 });
    expect(capAfter([corrected], bench)?.most).toBe(52.5);
  });

  it("has no cap for pain in another exercise, and that workout isn't a good one", () => {
    const [first, second] = chain(bench, at62, [hurt, good]).all;
    if (!first || !second) throw new Error("No workouts");
    const other = workout(pushUp, 2, three(reps(0, 12)), three(reps(0, 12)), hurt);
    const both = workout(bench, 2, at62, three(reps(55, 6)));
    both.exercises.push(...other.exercises);
    expect(capAfter([both], bench)).toBeNull();
    expect(liftDays([both], keyOf(bench))[0]?.good).toBe(false);
    expect(capAfter([first, second, both], bench)?.most).toBe(55);
  });

  it("takes a pain from outside the app, and no way up", () => {
    const { caps } = chain(bench, at62, [
      { hurt: 1, outside: true },
      ...times(3, { did: at62, outside: true }),
    ]);
    expect(caps.map((cap) => cap?.most)).toEqual([55, 55, 55, 55]);
  });

  it("gives the days of one exercise, the oldest first and without warm-ups", () => {
    const { all } = chain(bench, at62, [hurt, { feel: "hard" }]);
    all[0]?.exercises[0]?.sets.unshift(doneSet(reps(20, 10), true));
    const other = workout(pushUp, 5, three(reps(0, 12)), three(reps(0, 12)));
    const days = liftDays([other, ...all.toReversed()], keyOf(bench));
    expect(days).toMatchObject([
      { date: "2026-11-01", at: "2026-11-01T10:00:00.000Z", good: false, hard: false },
      { date: "2026-11-02", at: "2026-11-02T10:00:00.000Z", good: false, hard: true },
    ]);
    expect(days[0]?.sets.map(({ kg }) => kg)).toEqual([62.5, 62.5, 62.5]);
    expect(days[0]?.pain).toEqual({ after: 1, bar: [] });
  });

  it("orders two workouts of one day by their start", () => {
    const early = workout(bench, 0, at62, at62);
    const late = { ...early, id: "a", startedAt: "2026-11-01T13:00:00.000+02:00" };
    expect(liftDays([late, early], keyOf(bench)).map(({ at }) => at)).toEqual([
      early.startedAt,
      late.startedAt,
    ]);
  });
});

describe("allDone", () => {
  const dayOf = (e: RoutineExercise, full: TargetSet[], day: Day): LiftDay => {
    const [found] = liftDays([workout(e, 0, full, day.asked ?? full, day)], keyOf(e));
    if (!found) throw new Error("No day");
    return found;
  };

  it.each<[string, RoutineExercise, TargetSet[], Day, boolean]>([
    ["everything", bench, at62, good, true],
    ["more than asked", bench, at62, { did: three(reps(65, 7)) }, true],
    ["too light", bench, at62, { did: three(reps(60, 6)) }, false],
    ["fewer sets than planned", bench, at62, { asked: at62.slice(1) }, false],
    ["from outside", bench, at62, { outside: true }, false],
    ["less help", assisted, three(reps(30, 8)), { did: three(reps(25, 8)) }, true],
    ["more help", assisted, three(reps(30, 8)), { did: three(reps(35, 8)) }, false],
    [
      "help when no weight was asked for",
      assisted,
      three(reps(0, 8)),
      { did: three(reps(30, 8)) },
      true,
    ],
    ["a shorter hold", plank, three(seconds(0, 60)), { did: three(seconds(0, 59)) }, false],
  ])("%s", (_name, e, full, day, expected) => {
    expect(allDone(dayOf(e, full, day))).toBe(expected);
  });
});

describe("the pains since the last day without one", () => {
  const rowOf = (all: WorkoutRecord[], today = TODAY) =>
    painsInRow(liftDays(all, keyOf(bench)), today);

  it.each<[string, Day[], number]>([
    ["nothing done yet", [], 0],
    ["every time", [hurt, hurt, hurt], 3],
    ["a good day between", [hurt, good, hurt, { hurt: 0 }], 2],
    ["a good day at the end", [hurt, good], 0],
    ["only warm-ups at the end, so it wasn't tried", [hurt, { did: [] }], 1],
  ])("%s", (_name, days, expected) => {
    expect(rowOf(chain(bench, at62, days).all)).toBe(expected);
  });

  it("starts again after a good day only when its date has come", () => {
    const { all } = chain(bench, at62, [hurt, hurt, good]);
    expect(rowOf(all, "2026-11-02")).toBe(2);
    expect(rowOf(all, "2026-11-03")).toBe(0);
  });

  it("counts a pain after today", () => {
    expect(rowOf(chain(bench, at62, [hurt, good, hurt]).all, "2026-11-01")).toBe(2);
  });

  it("counts a workout with the exercise twice as one day", () => {
    const { all } = chain(bench, at62, [hurt, hurt]);
    const again = chain(bench, at62, [hurt, good]).all;
    all.forEach((day, index) => day.exercises.push(...again[index]!.exercises));
    expect(rowOf(all)).toBe(2);
  });
});

it("holds in 10,000 random histories", () => {
  // A linear congruential generator, so every run checks the same histories
  let seed = 1;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const below = (count: number): number => Math.floor(random() * count);
  const chance = (part: number): boolean => random() < part;
  const kinds: [RoutineExercise, () => TargetSet[]][] = [
    [bench, () => three(reps(20 + 2.5 * below(30), 5 + below(8)))],
    [gzclp, () => three(reps(20 + 2.5 * below(30), 3))],
    [w531, () => [0, 5, 10].map((more) => reps(20 + more + 2.5 * below(20), 5))],
    [dumbbells, () => three(reps(2 + 2 * below(10), 5 + below(10)))],
    [pushUp, () => three(reps(0, 3 + below(20)))],
    [plank, () => three(seconds(0, 10 + below(80)))],
    [assisted, () => three(reps(2.5 + 2.5 * below(20), 5 + below(8)))],
    [dip, () => three(reps(2.5 * below(6), 5 + below(8)))],
    [weightedPlank, () => three(seconds(2.5 * below(6), 10 + below(50)))],
  ];
  const wrong: string[] = [];
  let raised = 0;
  let ended = 0;
  for (let run = 0; run < 10_000; run++) {
    const [e, plan] = kinds[run % kinds.length] ?? kinds[0]!;
    const full = plan();
    const isHung = e === dip || e === weightedPlank;
    const all: WorkoutRecord[] = [];
    let before: Cap | null = null;
    for (let number = 0; number < 12; number++) {
      const asked = under(e, full, before);
      const day: Day = {
        ...(chance(0.25) ? { hurt: below(4) } : {}),
        ...(chance(0.1) ? { feel: "hard" } : {}),
        ...(chance(0.05) ? { outside: true } : {}),
        ...(chance(0.05) ? { hurtElsewhere: true } : {}),
        ...(chance(0.1) ? { did: asked.slice(1) } : {}),
        ...(chance(0.1) ? { did: asked.map((s) => ({ ...s, kg: lighterKg(e, s.kg) })) } : {}),
        ...(chance(0.05) ? { did: full } : {}),
      };
      // Outside the app nothing says which weight is missing
      if (!day.outside && chance(0.1)) day.did = asked.map((set) => ({ ...set, kg: 0 }));
      all.push(workout(e, number, full, asked, day));
      const days = liftDays(all, keyOf(e));
      const last = days.at(-1);
      const cap = painCap(days, e, TODAY);
      const complete = !!last && last.good && allDone(last);
      const say = (what: string) =>
        wrong.push(`${run}/${number} ${e.name}: ${what}, ${JSON.stringify([before, day, cap])}`);

      if (cap && (cap.most < 0 || (cap.most === 0 && !(isHung && cap.unit === "kg")))) say("0");
      if (cap?.reps === 0) say("0 reps");
      if (last?.pain && !cap) say("no cap after pain");
      const hasWeight = !!last?.full?.some(({ kg }) => kg > 0);
      if (last?.pain && hasWeight && cap?.unit !== "kg") say("no weight after pain");
      if (before && isMore(e, cap, before)) {
        raised++;
        if (!complete) say("up without a complete workout");
        if (cap && !isOneStep(e, cap, before)) say("up by more than one step");
        if (!cap) {
          ended++;
          const same = JSON.stringify(under(e, full, before)) === JSON.stringify(full);
          // heavierKg never gives less help than one step, so the last bit is smaller than a step
          const isLastHelp =
            e === assisted && before.most === e.stepKg && full.every(({ kg }) => kg < e.stepKg);
          if (!same && !isLastHelp) say("over before the plan was reached");
        }
      }
      before = cap;
    }
  }
  expect(wrong.slice(0, 5)).toEqual([]);
  // The check says nothing when the cap never moves
  expect(raised).toBeGreaterThan(5000);
  expect(ended).toBeGreaterThan(500);
});

/** Does `cap` allow anything that `before` didn't? */
function isMore(e: RoutineExercise, cap: Cap | null, before: Cap): boolean {
  if (!cap) return true;
  if (cap.unit !== before.unit) return true;
  if (cap.unit !== "kg") return cap.most > before.most;
  if (cap.most !== before.most) return easier(e, cap.most, before.most) === before.most;
  return (cap.reps ?? Infinity) > (before.reps ?? Infinity);
}

function isOneStep(e: RoutineExercise, cap: Cap, before: Cap): boolean {
  const more = e.timed ? 3 : 1;
  if (cap.unit !== before.unit) return false;
  if (cap.unit !== "kg") return cap.most === before.most + more;
  if (cap.most === before.most) return cap.reps === (before.reps ?? 0) + more;
  return cap.most === (before.most === 0 ? e.stepKg : heavierKg(e, before.most));
}

it("doesn't go up for a workout with fewer sets, and goes up after the next whole one", () => {
  const full = three(reps(40, 8));
  const { all } = chain(bench, full, [hurt, good]);
  const before = capAfter(all, bench);
  const asked = under(bench, full, before);
  const short = workout(bench, 2, full, asked.slice(0, 2));
  short.exercises = short.exercises.map((e) => ({ ...e, left: 1 }));
  expect(capAfter([...all, short], bench)).toEqual(before);

  const whole = workout(bench, 3, full, asked);
  expect(capAfter([...all, short, whole], bench)).toEqual(capAfter([...all, whole], bench));
  expect(capAfter([...all, whole], bench)).not.toEqual(before);
});
