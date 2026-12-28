import { byId } from "../src/catalog/types";
import { capped } from "../src/core/capped";
import { easier } from "../src/core/loads";
import { painCap } from "../src/core/painCap";
import type { LiftDay } from "../src/core/painCap";
import { advance, setsFor, startState } from "../src/core/programs";
import { routineExercise } from "../src/core/routineTypes";
import type { ProgramLift, RoutineExercise } from "../src/core/routineTypes";
import type { TargetSet, TargetView } from "../src/core/targetTypes";
import { wayBack } from "../src/core/wayBack";

const START = Date.UTC(2025, 0, 1);
const dateOf = (day: number): string =>
  new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const three = (kg: number): TargetSet[] => [1, 2, 3].map(() => ({ kg, reps: 5, seconds: null }));

const FULL = three(100);
const LIGHTER = three(60);

/** A day that was asked for lighter and done, unless `more` says something else. */
function on(day: number, more: Partial<LiftDay> = {}): LiftDay {
  const asked = more.asked === undefined ? LIGHTER : more.asked;
  return {
    ...{ key: "barbell-back-squat", pain: null, program: false, planned: 3, state: null },
    ...{ date: dateOf(day), at: `${dateOf(day)}T10:00:00.000Z`, good: true, hard: false },
    ...{ asked, full: FULL, sets: (asked ?? FULL).map((set) => ({ ...set, warmup: false })) },
    ...more,
  };
}

const before = on(0, { asked: FULL });
const hurt = { pain: { after: 1, bar: [] }, good: false };
const missing = { sets: [{ kg: 60, reps: 5, seconds: null, warmup: false }] };
const at = (history: LiftDay[], day: number) => wayBack(history, dateOf(day));
const partAt = (history: LiftDay[], day: number) => at(history, day)?.part ?? 1;

/** A good day in each of these weeks, because 3 weeks without one are a second break. */
const weekly = (day: number, weeks: number): LiftDay[] =>
  Array.from({ length: weeks }, (_, index) => on(day + 7 * index));

/** 14 weeks away, so 60 % on day 98 and 7 weeks on the way. */
const BACK = 98;
const back = on(BACK);
const afterWeeks = (weeks: number): number => 0.6 + (0.4 * weeks) / 7;

it.each([
  [20, null, null],
  [21, 0.8, 3],
  [27, 0.8, 3],
  [28, 0.7, 4],
  [83, 0.7, 11],
  [84, 0.6, 12],
  [364, 0.6, 52],
  [365, 0.5, 52],
  [900, 0.5, 128],
])("after %i days", (days, part, weeks) => {
  const expected = part === null ? null : { part, weeksAway: weeks, tooHard: false };
  expect(at([before], days)).toEqual(expected);
});

it.each([
  [28, 2],
  [35, 3],
  [83, 6],
  [84, 6],
  [98, 7],
  [364, 12],
  [365, 12],
])("after %i days it takes %i weeks", (days, weeks) => {
  const history = [before, ...weekly(days, weeks)];
  expect(partAt(history, days + 7 * weeks - 1)).toBeLessThan(1);
  expect(at(history, days + 7 * weeks)).toBeNull();
});

it("is over after one good day when the break was under 4 weeks", () => {
  expect(at([before, on(21)], 22)).toBeNull();
  const hard = [before, on(21, { hard: true })];
  expect(at(hard, 41)).toEqual({ part: 0.8, weeksAway: null, tooHard: true });
  expect(at([...hard, on(24)], 26)).toBeNull();
});

it("goes up after a full week, and only once until the next workout", () => {
  const history = [before, back];
  for (const [days, weeks] of [
    [0, 0],
    [6, 0],
    [7, 1],
    [13, 1],
    [14, 1],
  ] as const) {
    expect(partAt(history, BACK + days)).toBeCloseTo(afterWeeks(weeks));
  }
  expect(at(history, BACK + 7)).toMatchObject({ weeksAway: null, tooHard: false });
});

it.each<[string, Partial<LiftDay>, boolean]>([
  ["too hard", { hard: true }, true],
  ["with a set missing", missing, false],
  ["with a pain", hurt, false],
])("stays after a day %s, and counts on from the next day", (_name, more, tooHard) => {
  const history = [before, back, on(BACK + 7), on(BACK + 14, more)];
  expect(at(history, BACK + 28)).toMatchObject({ tooHard });
  expect(partAt(history, BACK + 28)).toBeCloseTo(afterWeeks(2));
  history.push(on(BACK + 28));
  expect(partAt(history, BACK + 34)).toBeCloseTo(afterWeeks(2));
  expect(partAt(history, BACK + 35)).toBeCloseTo(afterWeeks(3));
  expect(at(history, BACK + 35)).toMatchObject({ tooHard: false });
});

it("stays after a pain before the first set, which isn't a time back", () => {
  const pain = { ...hurt, sets: [] };
  const history = [before, back, on(BACK + 7), on(BACK + 14, pain)];
  expect(partAt(history, BACK + 21)).toBeCloseTo(afterWeeks(2));
  expect(at([before, on(BACK - 2, pain)], BACK)).toMatchObject({ part: 0.6, weeksAway: 14 });
});

it("stays when the exercise came twice and one of them wasn't good", () => {
  const twice = [on(BACK, missing), on(BACK)];
  for (const days of [twice, twice.toReversed()]) {
    expect(partAt([before, ...days], BACK + 14)).toBeCloseTo(0.6);
  }
});

describe("a day at the full target", () => {
  it("ends it when it was good", () => {
    expect(at([before, back, on(BACK + 3, { asked: FULL })], BACK + 5)).toBeNull();
    expect(at([before, on(BACK, { asked: FULL })], BACK + 3)).toBeNull();
  });

  it("changes nothing when it was too hard", () => {
    const history = [before, back, on(BACK + 7, { asked: FULL, hard: true })];
    expect(at(history, BACK + 14)).toMatchObject({ weeksAway: null, tooHard: false });
    expect(partAt(history, BACK + 14)).toBeCloseTo(afterWeeks(2));
  });

  it("isn't called too hard because of the day before it", () => {
    const planned = on(BACK + 14, { asked: FULL, sets: on(0, { asked: FULL }).sets.slice(1) });
    const history = [before, back, on(BACK + 7, { hard: true }), planned];
    expect(at(history, BACK + 16)).toMatchObject({ tooHard: false });
    expect(partAt(history, BACK + 16)).toBeCloseTo(afterWeeks(1));
  });

  it("leaves the first part when it was the first day and too hard", () => {
    const history = [before, on(BACK, { asked: FULL, hard: true })];
    expect(at(history, BACK + 14)).toEqual({ part: 0.6, weeksAway: null, tooHard: false });
  });
});

it("ends with a workout from another app", () => {
  expect(at([before, back, on(BACK + 3, { asked: null })], BACK + 5)).toBeNull();
  expect(at([before, on(BACK, { asked: null })], BACK + 5)).toBeNull();
});

describe("a second break", () => {
  // At the last workout 3 of 7 weeks are done
  const history = [before, back, on(BACK + 7), on(BACK + 14), on(BACK + 21)];

  it("starts from the part that was reached", () => {
    const again = BACK + 21 + 35;
    expect(at(history, again)).toMatchObject({ weeksAway: 5, tooHard: false });
    expect(partAt(history, again)).toBeCloseTo(afterWeeks(3) * 0.7);
    // 4 weeks were left, and half of 5 weeks is 3
    history.push(...weekly(again, 7));
    expect(partAt(history, again + 48)).toBeLessThan(1);
    expect(at(history, again + 49)).toBeNull();
  });

  it("counts from the last time with a set, and not from a pain before the first one", () => {
    const pain = on(BACK + 35, { ...hurt, sets: [] });
    expect(at([...history, pain], BACK + 42)).toMatchObject({ weeksAway: 3 });
  });

  it("is never under half, and takes 12 weeks at most", () => {
    const early = [before, back];
    const again = BACK + 300;
    expect(partAt(early, again)).toBe(0.5);
    early.push(...weekly(again, 12));
    expect(partAt(early, again + 83)).toBeLessThan(1);
    expect(at(early, again + 84)).toBeNull();
  });

  it("takes its time also when it was short", () => {
    const early = [before, back];
    expect(partAt(early, BACK + 21)).toBe(0.5);
    early.push(...weekly(BACK + 21, 9));
    // 7 weeks were left, and half of 3 weeks is 2
    expect(partAt(early, BACK + 21 + 62)).toBeLessThan(1);
    expect(at(early, BACK + 21 + 63)).toBeNull();
  });
});

it("follows a deleted workout", () => {
  const between = on(90, { asked: FULL });
  expect(at([before, between], BACK)).toBeNull();
  expect(partAt([before], BACK)).toBe(0.6);
});

it("knows nothing without a workout, and a day without a set isn't one", () => {
  expect(at([], 5)).toBeNull();
  expect(partAt([before, on(90, { sets: [] })], BACK)).toBe(0.6);
});

it("doesn't count a workout after today, as after a flight to another time zone", () => {
  expect(at([before, on(BACK + 1)], BACK)).toMatchObject({ part: 0.6, weeksAway: 14 });
  // A pain counts already, and no week has gone by
  expect(at([before, on(BACK + 1, hurt)], BACK)).toMatchObject({ part: 0.6, weeksAway: null });
});

describe("the weights", () => {
  const exerciseOf = (id: string, program: ProgramLift | null = null): RoutineExercise => {
    const found = byId(id);
    if (!found) throw new Error(`No exercise ${id}`);
    return { ...routineExercise(found), program };
  };
  const bench = exerciseOf("barbell-bench-press");
  const squat = exerciseOf("barbell-back-squat");
  const gzclp = exerciseOf("barbell-back-squat", { kind: "t1" });
  const w531 = exerciseOf("barbell-back-squat", { kind: "w531" });
  const assisted = exerciseOf("assisted-pull-up");

  const programSets = (e: RoutineExercise, kg: number): TargetSet[] => {
    const state = { ...startState(e.program!, 100), kg };
    return setsFor(e.program!, state).map(({ kg, reps, orMore }) => ({
      ...{ kg, reps, seconds: null },
      ...(orMore ? { orMore } : {}),
    }));
  };

  const next = (
    e: RoutineExercise,
    full: TargetSet[],
    history: LiftDay[],
    day: number,
    asPlanned = false,
  ): TargetView => {
    const view: TargetView = { sets: full, full, why: "The plan.", from: "rule", pains: 0 };
    return capped(view, e, history, null, dateOf(day), asPlanned);
  };
  const dayOf = (
    e: RoutineExercise,
    full: TargetSet[],
    day: number,
    asked = full,
    more: Partial<LiftDay> = {},
  ): LiftDay =>
    on(day, {
      key: e.catalogId!,
      planned: full.length,
      program: !!e.program,
      asked,
      full,
      ...more,
    });
  const kgs = ({ sets }: TargetView) => sets.map(({ kg }) => kg);

  const at531 = (light: number, middle: number, top: number) => [
    ...[light, middle, top],
    ...Array.from({ length: 5 }, () => light),
  ];
  const five = (kg: number) => [kg, kg, kg, kg, kg];
  const all3 = (kg: number) => [kg, kg, kg];

  it.each<[string, RoutineExercise, TargetSet[], number[][]]>([
    ["bench press 40 kg", bench, three(40), [30, 27.5, 22.5, 20].map(all3)],
    ["squat 100 kg", squat, three(100), [80, 70, 60, 50].map(all3)],
    ["GZCLP 85 kg", gzclp, programSets(gzclp, 85), [67.5, 57.5, 50, 42.5].map(five)],
    [
      "5/3/1 with 100 kg",
      w531,
      programSets(w531, 100),
      [
        ...[at531(50, 57.5, 67.5), at531(42.5, 50, 57.5)],
        ...[at531(37.5, 42.5, 50), at531(32.5, 37.5, 42.5)],
      ],
    ],
    ["assisted pull-up 30 kg", assisted, three(30), [40, 45, 50, 55].map(all3)],
  ])("%s on the first day", (_name, e, full, expected) => {
    const history = [dayOf(e, full, 0)];
    const views = [21, 28, 84, 365].map((days) => next(e, full, history, days));
    expect(views.map(kgs)).toEqual(expected);
    const start = e === assisted ? "More help" : "Lighter";
    expect(views.map(({ why }) => why)).toEqual(
      [3, 4, 12, 52].map((weeks) => `${start}, because your last time was ${weeks} weeks ago.`),
    );
    expect(views.every(({ from }) => from === "light")).toBe(true);
    expect(views.some(({ sets }) => sets.some(({ orMore }) => orMore))).toBe(false);
    expect(next(e, full, history, 84, true).sets).toEqual(full);
  });

  /** Twice a week, on Monday and Thursday. */
  const TWICE = [0, 3, 7, 10, 14, 17, 21, 24, 28, 31, 35, 38, 42, 45, 49].map((day) => BACK + day);

  it.each<[string, RoutineExercise, number, number[]]>([
    ["squat", squat, 100, [60, 65, 70, 75, 82.5, 87.5, 92.5, 100]],
    ["bench press", bench, 40, [22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40]],
  ])("%s comes back in 7 weeks after 14", (_name, e, kg, perWeek) => {
    const full = three(kg);
    const history = [dayOf(e, full, 0)];
    const views = TWICE.map((day) => {
      const view = next(e, full, history, day);
      history.push(dayOf(e, full, day, view.sets));
      return view;
    });
    expect(views.map(({ sets }) => sets[0]?.kg)).toEqual(
      perWeek.flatMap((each) => [each, each]).slice(0, -1),
    );
    expect(views.map(({ why }) => why)).toEqual([
      "Lighter, because your last time was 14 weeks ago.",
      ...Array.from({ length: 13 }, () => "On the way back after your break."),
      "The plan.",
    ]);
  });

  // From 40 kg: 5 weeks away is 70 % and 3 steps, 12 weeks 60 % and 6 steps, 14 weeks 60 % and 7
  it.each<[string, number, number[], number[]]>([
    ["once a week", 35, [0, 7, 14, 21], [27.5, 30, 35, 40]],
    ["twice a week", 35, [0, 3, 7, 10, 14, 17, 21], [27.5, 27.5, 30, 30, 35, 35, 40]],
    ["every 3 days", 35, [0, 3, 6, 9, 12, 15, 18, 21], [27.5, 27.5, 27.5, 30, 30, 35, 35, 40]],
    ["once and then not for 20 days", 35, [0, 20, 23, 27, 34], [27.5, 30, 30, 35, 40]],
    ["every 8 days", 35, [0, 8, 16, 24], [27.5, 30, 35, 40]],
    ["every 10 days", 35, [0, 10, 20, 30], [27.5, 30, 35, 40]],
    [
      "every 10 days after 14 weeks",
      98,
      [0, 10, 20, 30, 40, 50, 60, 70],
      [22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40],
    ],
    ["every 13 days", 35, [0, 13, 26, 39], [27.5, 30, 35, 40]],
    [
      "once a week with a fortnight between two workouts",
      84,
      [0, 7, 14, 28, 35, 42, 49],
      [22.5, 25, 27.5, 30, 32.5, 35, 40],
    ],
  ])("goes up one step at most between two workouts: %s", (_name, away, days, expected) => {
    const full = three(40);
    const history = [dayOf(bench, full, 0)];
    const weights = days.map((day) => {
      const { sets } = next(bench, full, history, away + day);
      history.push(dayOf(bench, full, away + day, sets));
      return sets[0]?.kg;
    });
    expect(weights).toEqual(expected);
  });

  it("gives more help until the last week of an assisted machine", () => {
    const full = three(30);
    const history = [dayOf(assisted, full, 0)];
    const help = weekly(BACK, 8).map((_, week) => {
      const { sets } = next(assisted, full, history, BACK + 7 * week);
      history.push(dayOf(assisted, full, BACK + 7 * week, sets));
      return sets[0]?.kg;
    });
    expect(help).toEqual([50, 50, 45, 45, 40, 40, 35, 30]);
  });

  it("isn't heavier after a day that an injury made lighter and that was too hard", () => {
    const full = three(100);
    const history = [dayOf(squat, full, 0)];
    for (let week = 0; week < 6; week++) {
      const day = BACK + 7 * week;
      history.push(dayOf(squat, full, day, next(squat, full, history, day).sets));
    }
    const injured = { state: "injury", hard: true } as const;
    history.push(dayOf(squat, full, BACK + 42, three(90), injured));
    // The way back alone would give 92.5 kg
    expect(next(squat, full, history, BACK + 45)).toMatchObject({
      sets: three(90),
      why: "It was too hard last time, so it is lighter today.",
    });
  });

  it("stays the same after a hard day", () => {
    const full = three(100);
    const lighter = next(squat, full, [dayOf(squat, full, 0)], BACK).sets;
    const history = [dayOf(squat, full, 0), dayOf(squat, full, BACK, lighter, { hard: true })];
    expect(next(squat, full, history, BACK + 14)).toMatchObject({
      sets: lighter,
      why: "It was too hard last time, so the weight stays the same today.",
    });
  });

  it("keeps the cap after a pain on the way", () => {
    const full = three(100);
    const lighter = three(60);
    const history = [dayOf(squat, full, 0), dayOf(squat, full, BACK, lighter, hurt)];
    const view = next(squat, full, history, BACK + 3);
    expect(view).toMatchObject({ from: "pain", pains: 1 });
    expect(kgs(view)).toEqual([52.5, 52.5, 52.5]);
  });

  it("doesn't move the stage of GZCLP or the week of 5/3/1", () => {
    for (const e of [gzclp, w531]) {
      const program = e.program!;
      const state = { ...startState(program, 100), kg: 100 };
      const full = programSets(e, 100);
      const { sets } = next(e, full, [dayOf(e, full, 0)], BACK);
      const done = sets.map((set) => ({ ...set, warmup: false }));
      expect(advance(program, state, done, true).state).toEqual(state);
    }
  });

  it("holds in 5,000 random histories", () => {
    // A linear congruential generator, so every run checks the same histories
    let seed = 7;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const below = (count: number): number => Math.floor(random() * count);
    const chance = (part: number): boolean => random() < part;
    const wrong: string[] = [];
    let onTheWay = 0;

    for (let run = 0; run < 5000; run++) {
      const e = [bench, squat, gzclp, w531, assisted][run % 5]!;
      const kg = 20 + 2.5 * below(50);
      const full = e.program ? programSets(e, kg) : three(e === assisted ? 5 + 5 * below(10) : kg);
      const isHeavier = (a: number, b: number) => a !== b && easier(e, a, b) === b;
      const history = [dayOf(e, full, 0)];
      let day = 0;
      let before: TargetSet[] | null = null;
      for (let number = 0; number < 12; number++) {
        const away = chance(0.2) ? 21 + below(400) : 1 + below(9);
        day += away;
        const asPlanned = chance(0.05);
        const { sets, from, why } = next(e, full, history, day, asPlanned);
        const cap = painCap(history, e, dateOf(day));
        if (from === "light") onTheWay++;
        sets.forEach((set, index) => {
          const say = (what: string) => wrong.push(`${run}/${number} ${e.name}: ${what}, ${why}`);
          if (isHeavier(set.kg, full[index]!.kg)) say("above the full target");
          if (cap?.unit === "kg" && isHeavier(set.kg, cap.most)) say("above the cap");
          if (set.kg <= 0) say("0 kg");
          if (e !== assisted && set.kg < 20) say("under the empty bar");
          const last = before?.[index]?.kg;
          if (last !== undefined && away < 21 && isHeavier(last, set.kg))
            say("lighter than before");
        });
        const isHurt = chance(0.05);
        const isHard = chance(0.15);
        // As planned is for one day. With a cap it isn't the full target, so the way goes on
        before = isHurt || isHard || asPlanned ? null : sets;
        history.push(dayOf(e, full, day, sets, { ...(isHurt ? hurt : {}), hard: isHard }));
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(onTheWay).toBeGreaterThan(10_000);
  });
});
