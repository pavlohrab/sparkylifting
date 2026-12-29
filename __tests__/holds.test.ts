import { byId } from "../src/catalog/types";
import { capped } from "../src/core/capped";
import { pastSets, programSets, signal, waiting, whyKept } from "../src/core/history";
import { liftDays } from "../src/core/painCap";
import { replay, setsFor, startState } from "../src/core/programs";
import { routineExercise } from "../src/core/routineTypes";
import type { RoutineExercise } from "../src/core/routineTypes";
import { baseTarget, fullTarget, holdAfter, nextTarget } from "../src/core/targets";
import type { BaseTarget, Hold } from "../src/core/targets";
import type { DayItem, TargetSet, TargetView } from "../src/core/targetTypes";
import type { DoneExercise, Feel, WorkoutRecord } from "../src/core/workoutTypes";

const BENCH = "barbell-bench-press";
const HELPED = "assisted-pull-up";

const three = (kg: number, reps: number | null = 10, seconds: number | null = null): TargetSet[] =>
  [1, 2, 3].map(() => ({ kg, reps, seconds }));

const itemOf = (kind: DayItem["kind"], sets: TargetSet[] | null = null, key = BENCH): DayItem => ({
  ...{ key, kind, muscle: "chest", why: "The reason of the day.", because: null },
  ...{ sets, ask: null },
});

describe("holdAfter", () => {
  type Day = Parameters<typeof holdAfter>[0];
  const after = (more: Partial<Day> = {}): Hold | null =>
    holdAfter({
      ...{ done: three(40), planned: 3, state: null, dayItem: null, pain: false },
      ...{ from: "rule", repeat: false },
      ...more,
    });
  const light = itemOf("light", three(35));

  it.each<[string, Partial<Day>]>([
    ["today's sets once more", {}],
    ["a day without more weight", { from: "day", dayItem: itemOf("hold") }],
    ["two of three sets", { done: three(40).slice(1) }],
  ])("has the sets to repeat, after %s", (_name, day) => {
    const sets = day.done ?? three(40);
    expect(after({ ...day, repeat: true })).toEqual({ sets, reason: "repeat", planned: 3 });
  });

  it.each<[string, Partial<Day>]>([
    ["an injury", { state: "injury" }],
    ["a muscle that hurts", { state: "hurt" }],
    ["a pain", { pain: true }],
    ["the way back after a pain", { from: "pain" }],
    ["the way back after a long break", { from: "light" }],
    ["a lighter day", { from: "day", dayItem: light }],
    ["no set", { done: [] }],
  ])("has nothing to repeat after %s", (_name, day) => {
    expect(after({ ...day, repeat: true })).toBeNull();
  });

  it("is null when the person repeats nothing, because the workout says the rest", () => {
    for (const day of [{}, { state: "injury" }, { pain: true }, { done: three(40).slice(1) }])
      expect(after(day as Partial<Day>)).toBeNull();
  });
});

describe("nextTarget", () => {
  const baseOf = (sets: TargetSet[], last = sets, more: Partial<BaseTarget> = {}): BaseTarget => ({
    ...{ sets, last, why: "The reason of the rule.", from: "rule" },
    ...more,
  });
  const held: Hold = { sets: three(40), reason: "day" };

  it("takes the sets of a lighter day, and the full target when it has none", () => {
    const base = baseOf(three(42.5), three(40));
    expect(nextTarget(base, held, itemOf("light", three(35)))).toEqual({
      ...{ sets: three(35), full: three(40), why: "The reason of the day.", from: "day" },
      pains: 0,
    });
    const pushUps = nextTarget(baseOf(three(0)), null, itemOf("light", null, "push-up"));
    expect(pushUps).toMatchObject({ sets: three(0), full: three(0), from: "day" });
  });

  it("repeats the last sets on a day without more weight", () => {
    const view = nextTarget(baseOf(three(42.5), three(40)), null, itemOf("hold"));
    expect(view).toEqual({
      ...{ sets: three(40), full: three(42.5), why: "The reason of the day.", from: "day" },
      pains: 0,
    });
  });

  it.each<[string, string, TargetSet[], TargetSet[], TargetSet[]]>([
    ["more reps", BENCH, three(40, 11), three(40, 10), three(40, 10)],
    ["more seconds", "plank", three(0, null, 35), three(0, null, 30), three(0, null, 30)],
    ["less help", HELPED, three(25, 8), three(30, 12), three(30, 12)],
    ["more reps with the same help", HELPED, three(30, 11), three(30), three(30)],
    // The full target is the easier one
    ["less weight", BENCH, three(35), three(40, 9), three(35)],
    ["more help", HELPED, three(35), three(30, 9), three(35)],
    ["fewer reps", BENCH, three(40, 8), three(40, 10), three(40, 8)],
    ["the same", BENCH, three(40), three(40), three(40)],
    ["no last time", BENCH, three(40), [], three(40)],
    ["a last set missing", BENCH, three(42.5), three(40).slice(1), three(40)],
    ["a last set more", BENCH, three(42.5), [...three(40), ...three(30)], three(40)],
  ])("on a day without more, with %s in the full target", (_name, key, full, last, sets) => {
    const view = nextTarget(baseOf(full, last), null, itemOf("hold", null, key));
    expect(view).toMatchObject({ sets, full, from: "day" });
  });

  it("compares the last sets with what was held", () => {
    const view = nextTarget(baseOf(three(42.5), three(37.5)), held, itemOf("hold"));
    expect(view).toMatchObject({ sets: three(37.5), full: three(40), from: "day" });
  });

  it("takes what was held", () => {
    for (const item of [null, itemOf("planned")]) {
      const view = nextTarget(baseOf(three(42.5)), held, item);
      expect(view).toMatchObject({ sets: three(40), full: three(40), from: "hold", pains: 0 });
    }
  });

  it.each(["rule", "program", "timed"] as const)("is the base otherwise, from %s", (from) => {
    const base = baseOf(three(40), three(37.5), { from });
    expect(nextTarget(base, null, null)).toEqual({
      ...{ sets: three(40), full: three(40), why: "The reason of the rule.", from },
      pains: 0,
    });
  });

  it("has the same full target as the plan of the day gets", () => {
    const base = baseOf(three(42.5));
    expect(fullTarget(base, held)).toEqual(three(40));
    expect(fullTarget(base, null)).toEqual(three(42.5));
  });
});

const START = Date.UTC(2026, 0, 5);
const dateOf = (day: number): string =>
  new Date(START + day * 86_400_000).toISOString().slice(0, 10);

/** A workout on this day that did what was asked for. */
function workout(
  day: number,
  { sets: asked, full }: Pick<TargetView, "sets" | "full">,
  { feel = "ok", ...more }: Partial<DoneExercise> & { feel?: Feel } = {},
): WorkoutRecord {
  const date = dateOf(day);
  const unknown = { meters: null, setType: null, restSeconds: null, rir: null, rpe: null };
  const done: DoneExercise = {
    ...{ entryId: date, key: BENCH, name: "Bench press", supersetGroup: null, pain: null },
    ...{ state: null, program: false, planned: 3, asked, full },
    sets: asked.map(({ kg, reps, seconds }) => ({
      ...{ kg, reps, seconds, warmup: false, startedAt: null, completedAt: null },
      ...unknown,
    })),
    ...more,
  };
  return {
    ...{ id: date, date, name: "Workout", sport: "lift", routineId: null, feel, pain: false },
    startedAt: `${date}T10:00:00.000Z`,
    finishedAt: `${date}T11:00:00.000Z`,
    exercises: [done],
  };
}
const atFull = (sets: TargetSet[]) => ({ sets, full: sets });

function exerciseOf(id: string): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return routineExercise(found);
}

describe("whyKept and waiting", () => {
  const full = atFull(three(40));
  const lighter = { sets: three(35), full: three(40) };
  const short = { sets: three(40).slice(1), full: three(40) };
  const hurt = { pain: { after: 3, bar: [] } };

  it.each<[string, WorkoutRecord, Hold["reason"] | null]>([
    ["an injury", workout(3, lighter, { state: "injury" }), "injury"],
    ["an injury, done as planned", workout(3, full, { state: "injury" }), "injury"],
    ["a muscle that hurts", workout(3, lighter, { state: "hurt" }), "pain"],
    ["a pain", workout(3, full, hurt), "pain"],
    ["an injury and a pain", workout(3, full, { ...hurt, state: "injury" }), "injury"],
    ["the first time back, done as planned", workout(3, full, { state: "back" }), "day"],
    ["a lighter day", workout(3, lighter), "day"],
    ["two of three sets", workout(3, short, { asked: three(40) }), "unfinished"],
    [
      "two of three sets, too hard",
      workout(3, short, { asked: three(40), feel: "hard" }),
      "unfinished",
    ],
    ["a lighter day with two sets", workout(3, { ...short, sets: three(35).slice(1) }), "day"],
    ["all sets", workout(3, full), null],
    ["a sore muscle at the full weight", workout(3, full, { state: "sore" }), null],
    ["another app", workout(3, short, { asked: null, full: null }), null],
  ])("after %s", (_name, last, reason) => {
    const history = liftDays([workout(0, full), last], BENCH);
    expect(whyKept(history, history[1]!)).toBe(reason);
    const days = [history[1]];
    expect(waiting(history)).toEqual(reason && { days, reason, sets: null });
  });

  it("keeps the weight after a workout from another phone in which something else hurt", () => {
    const away = workout(3, full, { asked: null, full: null });
    const history = liftDays([workout(0, full), { ...away, pain: true }], BENCH);
    expect(whyKept(history, history[1]!)).toBe("pain");
    // One of this phone knows which muscles hurt, and says so itself
    const own = liftDays([workout(0, full), { ...workout(3, full), pain: true }], BENCH);
    expect(whyKept(own, own[1]!)).toBeNull();
  });

  it("lets go of missing sets when it was too hard again, and never of a pain", () => {
    const hard = { asked: three(40), feel: "hard" as const };
    const after = (more: Partial<DoneExercise>) =>
      waiting(liftDays([workout(0, full, hard), workout(3, short, { ...hard, ...more })], BENCH));
    expect(after({})).toBeNull();
    expect(after(hurt)?.reason).toBe("pain");
  });

  it.each<[string, Partial<DoneExercise>, Hold["reason"]]>([
    ["a pain", hurt, "pain"],
    ["two of three sets", { sets: workout(0, short).exercises[0]!.sets }, "unfinished"],
  ])("keeps the first weight that a person chose, after %s", (_name, more, reason) => {
    const first = workout(0, full, { asked: three(0, 8), full: three(0, 8), ...more });
    const history = liftDays([first], BENCH);
    expect(waiting(history)).toEqual({ days: history, reason, sets: three(40) });
  });

  it("keeps the full target when only lighter days are left", () => {
    const history = liftDays([workout(0, lighter), workout(3, lighter)], BENCH);
    expect(waiting(history)).toEqual({ days: history, reason: "day", sets: three(40) });
  });
});

describe("a lighter day", () => {
  const bench = exerciseOf(BENCH);
  const next = (all: WorkoutRecord[], day: number) =>
    baseTarget(bench, pastSets(all, BENCH, null), signal(all, BENCH, dateOf(day)));

  it.each<[string, TargetSet[]]>([
    ["less weight", three(35)],
    ["fewer reps", three(40, 7)],
    ["shorter", three(40, 10, 20)],
  ])("with %s isn't the start of the next full target", (_name, sets) => {
    const full = sets[0]?.seconds ? three(40, 10, 30) : three(40);
    const all = [workout(0, atFull(full)), workout(3, { sets, full })];
    expect(pastSets(all, BENCH, null)).toEqual(pastSets(all.slice(0, 1), BENCH, null));
  });

  it("counts when there is no other day, and so does a workout from another app", () => {
    const light = workout(3, { sets: three(35), full: three(40) });
    expect(next([light], 6).sets).toEqual(three(35, 11));
    const outside = workout(5, atFull(three(37.5)), { asked: null, full: null });
    expect(next([workout(0, atFull(three(40))), light, outside], 6).sets).toEqual(three(37.5, 11));
  });

  it("gives way to a full day in another routine", () => {
    const light = workout(3, { sets: three(35), full: three(40) });
    const all = [workout(0, atFull(three(40))), { ...light, routineId: "push" }];
    expect(pastSets(all, BENCH, "push")[0]?.[0]?.weight).toBe(40);
  });

  it.each<[Feel, number]>([
    ["hard", 10],
    ["easy", 11],
  ])("says nothing about the full target when it was %s", (feel, reps) => {
    const light = [0, 3].map((day) =>
      workout(day + 3, { sets: three(35), full: three(40) }, { feel }),
    );
    const all = [workout(0, atFull(three(40))), ...light];
    expect(next(all, 9).sets).toEqual(three(40, 11));
    // One answer at the full target, and it takes two for another weight
    expect(next([...all, workout(9, atFull(three(40)), { feel })], 12).sets).toEqual(
      three(40, reps),
    );
  });
});

describe("two of three sets, and too hard each time", () => {
  it.each([
    [BENCH, 42.5, [42.5, 42.5, 37.5, 32.5]],
    [HELPED, 30, [30, 30, 35, 40]],
  ])("the simple rule gets easier from the third time on, with %s", (key, kg, kgs) => {
    const e = exerciseOf(key);
    const all: WorkoutRecord[] = [];
    let hold: Hold | null = null;
    const got = [0, 3, 7, 10].map((day) => {
      const base: BaseTarget =
        day === 0
          ? { sets: three(kg, 8), last: [], why: "", from: "rule" }
          : baseTarget(e, pastSets(all, key, null), signal(all, key, dateOf(day)));
      const { sets, full } = nextTarget(base, hold, null);
      const done = sets.slice(1);
      all.push(workout(day, { sets: done, full }, { key, asked: sets, feel: "hard" }));
      const wait = waiting(liftDays(all, key));
      hold = wait && { sets: full, reason: wait.reason };
      return sets[0]?.kg;
    });
    expect(got).toEqual(kgs);
  });

  const stateAfter = (kind: "t1" | "t2" | "t3", feels: Feel[]) => {
    const lift = { kind };
    const start = { ...startState(lift, 0), kg: 80 };
    const all: WorkoutRecord[] = [];
    feels.forEach((feel, index) => {
      const now = replay(lift, start, programSets(liftDays(all, BENCH)), false);
      const asked = setsFor(lift, now).map(({ kg, reps }) => ({ kg, reps, seconds: null }));
      const done = { sets: asked.slice(0, 2), full: asked };
      all.push(workout(index * 3, done, { asked, feel }));
    });
    const { kg, stage } = replay(lift, start, programSets(liftDays(all, BENCH)), false);
    return { kg, stage };
  };

  it.each<["t1" | "t2" | "t3", number, number]>([
    ["t1", 80, 1],
    ["t2", 80, 1],
    ["t3", 72.5, 0],
  ])("%s of GZCLP counts it as missed the second time", (kind, kg, stage) => {
    expect(stateAfter(kind, ["hard"])).toEqual({ kg: 80, stage: 0 });
    expect(stateAfter(kind, ["hard", "ok", "hard"])).toEqual({ kg: 80, stage: 0 });
    expect(stateAfter(kind, ["hard", "hard"])).toEqual({ kg, stage });
  });

  it.each(["t1", "t2"] as const)("%s of GZCLP gets lighter after its last stage", (kind) => {
    expect(stateAfter(kind, ["hard", "hard", "hard", "hard"])).toEqual({ kg: 72.5, stage: 0 });
  });
});

describe("twice a week after 14 weeks away", () => {
  const BACK = 98;
  const DAYS = [0, 3, 7, 10, 14, 17, 21, 24, 28, 31, 35, 38, 42, 45, 49].map((day) => BACK + day);
  const WAY = [60, 60, 65, 65, 70, 70, 75, 75, 82.5, 82.5, 87.5, 87.5, 92.5, 92.5, 100];
  const SQUAT = "barbell-back-squat";
  const squat = exerciseOf(SQUAT);

  it.each<[string, boolean, Feel]>([
    ["with a hold", true, "ok"],
    ["from the finished workouts alone", false, "ok"],
    ["from the finished workouts alone, when it felt easy", false, "easy"],
  ])("the simple rule ends at the old weight, %s", (_name, keeps, feel) => {
    const all = [workout(0, atFull(three(100, 8)), { key: SQUAT })];
    let hold: Hold | null = null;
    const views = DAYS.map((day) => {
      const today = dateOf(day);
      const base = baseTarget(squat, pastSets(all, SQUAT, null), signal(all, SQUAT, today));
      const target = nextTarget(base, hold, null);
      const view = capped(target, squat, liftDays(all, SQUAT), null, today, false);
      all.push(workout(day, view, { key: SQUAT, feel }));
      const wait = waiting(liftDays(all, SQUAT));
      if (keeps) hold = wait && { sets: view.full, reason: wait.reason };
      return view;
    });
    expect(views.map(({ sets }) => sets[0]?.kg)).toEqual(WAY);
    for (const { full } of views) expect(full).toEqual(three(100, 9));
    expect(hold).toBeNull();
  });

  it("the small lift of GZCLP ends at the old weight", () => {
    const lift = { kind: "t3" } as const;
    const e = { ...squat, program: lift };
    const all = [workout(0, atFull(three(100, 15)), { key: SQUAT, program: true })];
    const kgNow = () =>
      replay(lift, startState(lift, 0), programSets(liftDays(all, SQUAT)), true).kg;
    const kgs = DAYS.map((day) => {
      const state = { ...startState(lift, 0), kg: kgNow() };
      const full = setsFor(lift, state).map(({ kg, reps, orMore }) => ({
        ...{ kg, reps, seconds: null },
        ...(orMore ? { orMore } : {}),
      }));
      const target: TargetView = { sets: full, full, why: "", from: "program", pains: 0 };
      const view = capped(target, e, liftDays(all, SQUAT), null, dateOf(day), false);
      all.push(workout(day, view, { key: SQUAT, program: true }));
      return view.sets[0]?.kg;
    });
    expect(kgs).toEqual(WAY);
    expect(kgNow()).toBe(100);
  });
});

it("gives a program only the days that say something about its weight", () => {
  const full = atFull(three(100, 15));
  const all = [
    workout(0, full),
    workout(2, { ...full, sets: three(60, 15) }),
    workout(4, atFull(three(101, 15)), { pain: { after: 1, bar: [] } }),
    workout(6, atFull(three(102, 15)), { state: "injury" }),
    workout(8, atFull(three(103, 15)), { state: "hurt" }),
    workout(10, atFull(three(104, 15)), { state: "back" }),
    workout(12, atFull(three(105, 15)), { state: "sore" }),
    workout(14, atFull(three(106, 15)), { state: "tired" }),
    workout(16, atFull(three(107, 15)), { asked: null, full: null }),
  ];
  const days = programSets(liftDays(all, BENCH));
  expect(days.map((sets) => sets[0]?.kg)).toEqual([100, 105, 106, 107]);
});
