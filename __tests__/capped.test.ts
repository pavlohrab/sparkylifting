import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { byId } from "../src/catalog/types";
import { capped, lightAgain } from "../src/core/capped";
import type { LightAgain } from "../src/core/capped";
import { easier, lighterKg, partKg } from "../src/core/loads";
import { liftDays, painCap } from "../src/core/painCap";
import { routineExercise } from "../src/core/routineTypes";
import type { ProgramLift, RoutineExercise } from "../src/core/routineTypes";
import type { DayItem, TargetSet, TargetView } from "../src/core/targetTypes";
import type { DoneExercise, WorkoutRecord } from "../src/core/workoutTypes";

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
const dumbbellT3 = exerciseOf("dumbbell-bench-press", { kind: "t3" });
const pushUp = exerciseOf("push-up");
const plank = exerciseOf("plank");
const assisted = exerciseOf("assisted-pull-up");
const assistedT3 = exerciseOf("assisted-pull-up", { kind: "t3" });
const dip = exerciseOf("weighted-chest-dip");
const carry = exerciseOf("dumbbell-farmers-walk");

const keyOf = (e: RoutineExercise): string => e.catalogId ?? "";
const reps = (kg: number, count: number): TargetSet => ({ kg, reps: count, seconds: null });
const seconds = (kg: number, count: number): TargetSet => ({ kg, reps: null, seconds: count });
const three = (set: TargetSet): TargetSet[] => [set, set, set];
/** The last set is open at the top, as in a program. */
const open = (sets: TargetSet[]): TargetSet[] =>
  sets.map((set, index) => (index === sets.length - 1 ? { ...set, orMore: true } : set));

type Day = {
  date: string;
  full: TargetSet[];
  /** `null`: a workout from outside the app. Left out, it is `full`. */
  asked?: TargetSet[] | null;
  /** Left out, everything that was asked for. */
  did?: TargetSet[];
  /** After how many sets it hurt. */
  hurt?: number;
  hard?: boolean;
  state?: DoneExercise["state"];
};

function workout(e: RoutineExercise, day: Day, id = day.date): WorkoutRecord {
  const asked = day.asked === undefined ? day.full : day.asked;
  const outside = { meters: null, setType: null, restSeconds: null, rir: null, rpe: null };
  const exercise: DoneExercise = {
    entryId: id,
    key: keyOf(e),
    name: e.name,
    supersetGroup: null,
    pain: day.hurt === undefined ? null : { after: day.hurt, bar: [] },
    state: day.state ?? null,
    program: e.program !== null,
    planned: day.full.length,
    asked,
    full: asked && day.full,
    sets: (day.did ?? asked ?? day.full).map(({ kg, reps, seconds }) => ({
      ...{ kg, reps, seconds, warmup: false, startedAt: null, completedAt: null },
      ...outside,
    })),
  };
  return {
    id,
    date: day.date,
    startedAt: `${day.date}T10:00:00.000Z`,
    finishedAt: `${day.date}T11:00:00.000Z`,
    name: "Workout",
    sport: "lift",
    routineId: null,
    feel: day.hard ? "hard" : "ok",
    pain: false,
    exercises: [exercise],
  };
}

const historyOf = (e: RoutineExercise, days: Day[]) =>
  liftDays(
    days.map((day) => workout(e, day)),
    keyOf(e),
  );

const WHY = "The reason of the plan.";
const viewOf = (full: TargetSet[], sets = full, from: TargetView["from"] = "rule"): TargetView => ({
  ...{ sets, full, why: WHY, from },
  pains: 0,
});

type Options = {
  item?: DayItem;
  sets?: TargetSet[];
  from?: TargetView["from"];
  today?: string;
  asPlanned?: boolean;
};

const next = (e: RoutineExercise, full: TargetSet[], days: Day[], options: Options = {}) =>
  capped(
    viewOf(full, options.sets, options.from),
    e,
    historyOf(e, days),
    options.item ?? null,
    options.today ?? TODAY,
    options.asPlanned ?? false,
  );

const itemOf = (e: RoutineExercise, kind: DayItem["kind"], sets: TargetSet[] | null): DayItem => ({
  ...{ key: keyOf(e), kind, muscle: "chest", why: WHY, sets, ask: null },
  because: kind === "light" ? "This also works your left shoulder" : null,
});

const at62 = three(reps(62.5, 6));
const at40 = three(reps(40, 10));
const at35 = three(reps(35, 10));
const at30Help = three(reps(30, 8));
const on = (day: number): string => `2026-12-${String(day).padStart(2, "0")}`;
/** Workouts from 20 December on, one a day, each of them with pain. */
const pains = (count: number, full: TargetSet[]): Day[] =>
  Array.from({ length: count }, (_, index) => ({ date: on(20 + index), full, hurt: 1 }));

const HURT = "It hurt last time, so it is lighter today.";
const SWAP = "It hurt last time. If it hurts again, swap it.";
const THREE = "It hurt three times. See a physiotherapist.";
const MORE = "It keeps hurting. See a physiotherapist.";

describe("after a pain", () => {
  it.each<[string, RoutineExercise, TargetSet[], TargetSet[], string]>([
    ["bench press", bench, at62, three(reps(55, 6)), HURT],
    ["GZCLP", gzclp, open(three(reps(42.5, 3))), three(reps(37.5, 3)), HURT],
    [
      "5/3/1",
      w531,
      open([reps(35, 5), reps(40, 5), reps(45, 5)]),
      [reps(30, 5), reps(35, 5), reps(40, 5)],
      HURT,
    ],
    [
      "push-ups",
      pushUp,
      three(reps(0, 12)),
      three(reps(0, 9)),
      "Fewer reps today, because it hurt last time.",
    ],
    [
      "plank",
      plank,
      three(seconds(0, 60)),
      three(seconds(0, 45)),
      "Shorter today, because it hurt last time.",
    ],
    [
      "assisted pull-up",
      assisted,
      at30Help,
      three(reps(35, 8)),
      "More help today, because it hurt last time.",
    ],
    [
      "assisted pull-up in a program",
      assistedT3,
      open([reps(30, 15), reps(40, 15)]),
      [reps(35, 15), reps(40, 15)],
      "More help today, because it hurt last time.",
    ],
    [
      "weighted dip",
      dip,
      three(reps(2.5, 8)),
      three(reps(0, 8)),
      "Without extra weight today, because it hurt last time.",
    ],
    [
      "the smallest dumbbells",
      dumbbells,
      three(reps(2, 10)),
      three(reps(2, 7)),
      "Fewer reps today, because it hurt last time.",
    ],
  ])("%s", (_name, e, full, sets, why) => {
    const hurt = e === w531 || e === assistedT3 ? full.length : 1;
    expect(next(e, full, [{ date: on(20), full, hurt }])).toEqual({
      ...{ sets, full, why, from: "pain", pains: 1 },
    });
  });

  it("keeps every set of a program at the empty bar or above, and none at 0", () => {
    const bar = [reps(20, 5), reps(30, 5), reps(50, 5)];
    expect(next(w531, bar, [{ date: on(20), full: bar, hurt: 3 }]).sets).toEqual([
      ...[reps(20, 5), reps(25, 5), reps(45, 5)],
    ]);
    const light = [reps(2, 15), reps(10, 15)];
    expect(next(dumbbellT3, light, [{ date: on(20), full: light, hurt: 2 }]).sets).toEqual([
      ...[reps(2, 15), reps(8, 15)],
    ]);
  });

  it("caps each set on its own without a program", () => {
    const full = [reps(60, 6), reps(50, 6), reps(40, 6)];
    const days = [{ date: on(20), full, hurt: 2 }];
    expect(next(bench, full, days).sets).toEqual([reps(45, 6), reps(45, 6), reps(40, 6)]);
  });

  it.each<[string, RoutineExercise, TargetSet[], string]>([
    ["bench press", bench, at62, "Still lighter than before it hurt."],
    ["push-ups", pushUp, three(reps(0, 12)), "Still fewer than before it hurt."],
    ["plank", plank, three(seconds(0, 60)), "Still shorter than before it hurt."],
    ["assisted pull-up", assisted, at30Help, "Still more help than before it hurt."],
  ])("%s: the way back", (_name, e, full, why) => {
    const first = next(e, full, [{ date: on(20), full, hurt: 1 }]);
    const days: Day[] = [
      { date: on(20), full, hurt: 1 },
      { date: on(23), full, asked: first.sets },
    ];
    expect(next(e, full, days)).toEqual({ ...first, why, pains: 0 });
  });

  it("is over when the cap reaches the plan, and then only the open set waits", () => {
    const full = open(three(reps(40, 5)));
    const days: Day[] = [
      { date: on(18), full, hurt: 1 },
      { date: on(20), full, asked: three(reps(35, 5)) },
      { date: on(22), full, asked: three(reps(35, 5)) },
      { date: on(24), full, asked: three(reps(37.5, 5)) },
    ];
    expect(next(bench, full, days, { from: "hold" })).toEqual({
      ...{ sets: three(reps(40, 5)), full, why: WHY, from: "hold", pains: 0 },
    });
    days.push({ date: on(26), full, asked: three(reps(40, 5)) });
    expect(next(bench, full, days).sets).toEqual(full);
  });

  it("says it when nothing can get lighter", () => {
    const reps3 = three(reps(0, 3));
    expect(next(pushUp, reps3, pains(1, reps3))).toEqual({
      ...{ sets: reps3, full: reps3, why: SWAP, from: "rule", pains: 1, stays: true },
    });
    const bar3 = three(reps(20, 3));
    expect(next(bench, bar3, pains(1, bar3)).why).toBe(
      "It hurt last time. Use an empty bar, or a lighter one.",
    );
    // The plan is lighter than the cap already
    expect(next(bench, at40, pains(1, at62)).why).toBe(SWAP);
  });

  it("keeps the empty bar, and names a physiotherapist from the third time on", () => {
    const bar = three(reps(20, 8));
    const days: Day[] = [];
    const views: TargetView[] = [];
    for (const day of pains(5, bar)) {
      days.push({ ...day, asked: views.at(-1)?.sets ?? bar });
      views.push(next(bench, bar, days));
    }
    expect(views.map(({ sets, why, pains: row }) => [row, sets[0], why])).toEqual([
      [1, reps(20, 6), "Fewer reps today, because it hurt last time."],
      [2, reps(20, 4), "Fewer reps today, because it hurt last time."],
      [3, reps(20, 3), THREE],
      [4, reps(20, 3), MORE],
      [5, reps(20, 3), MORE],
    ]);
  });

  it("counts also as planned", () => {
    const view = next(bench, at62, pains(1, at62), { asPlanned: true });
    expect(view).toMatchObject({ sets: three(reps(55, 6)), from: "pain", why: HURT });
  });
});

describe("a light item", () => {
  const at55 = three(reps(55, 6));
  const item = itemOf(bench, "light", at55);

  it("goes down to the cap, and its sentence names that weight", () => {
    const days: Day[] = [{ date: on(20), full: at62, did: at55, hurt: 1 }];
    expect(next(bench, at62, days, { item, sets: at55, from: "day" })).toEqual({
      sets: three(reps(47.5, 6)),
      full: at62,
      why: "This also works your left shoulder, so do 47.5 kg today. Stop if it hurts.",
      from: "pain",
      pains: 1,
    });
  });

  it("isn't lighter twice after a break or a pain", () => {
    const options: Options = { item, sets: at55, from: "day" };
    // 70 % of 62.5 kg after 5 weeks, and not of the 55 kg of this day
    expect(next(bench, at62, [{ date: "2026-11-22", full: at62 }], options)).toMatchObject({
      sets: three(reps(42.5, 6)),
      why: "This also works your left shoulder, so do 42.5 kg today. Stop if it hurts.",
      from: "light",
    });
    expect(next(bench, at62, [{ date: on(20), full: at62, hurt: 1 }], options)).toMatchObject({
      sets: at55,
      why: "This also works your left shoulder, so do 55 kg today. Stop if it hurts.",
      from: "day",
    });
  });

  it("gives way after three pains", () => {
    expect(next(bench, at62, pains(3, at62), { item, sets: at55 }).why).toBe(THREE);
  });
});

describe("a hold day", () => {
  const hold = (e: RoutineExercise) => itemOf(e, "hold", null);

  it("takes the reps of the full target when it gets lighter", () => {
    const last = three(reps(62.5, 5));
    const days: Day[] = [{ date: on(20), full: at62, did: last, hurt: 1 }];
    const view = next(bench, at62, days, { item: hold(bench), sets: last, from: "day" });
    expect(view).toMatchObject({ sets: three(reps(55, 6)), full: at62, from: "pain", why: HURT });
  });

  it("never gets heavier than the last sets", () => {
    const full = three(reps(47.5, 8));
    const days: Day[] = [{ date: on(20), full, hurt: 1 }];
    const last = three(reps(40, 12));
    const view = next(bench, full, days, { item: hold(bench), sets: last, from: "day" });
    expect(view).toMatchObject({ sets: last, from: "day" });
  });

  it("stays as it is with nothing to make it lighter", () => {
    const last = three(reps(40, 12));
    const options: Options = { item: hold(bench), sets: last, from: "day" };
    const view = next(bench, three(reps(42.5, 8)), [{ date: on(23), full: last }], options);
    expect(view).toEqual(viewOf(three(reps(42.5, 8)), last, "day"));
  });
});

describe("after a long break", () => {
  const FIVE = "Lighter, because your last time was 5 weeks ago.";
  const HARD = "It was too hard last time, so the weight stays the same today.";
  const WAY = "On the way back after your break.";
  const at27 = three(reps(27.5, 10));
  const NOV: Day = { date: "2026-11-22", full: at40 };
  const back: Day = { date: TODAY, full: at40, asked: at27 };
  const later = { today: "2026-12-30" };

  it.each<[string, Day[], Options, TargetSet[], TargetView["from"], string]>([
    ["20 days", [{ date: on(7), full: at40 }], {}, at40, "rule", WHY],
    [
      "21 days",
      [{ date: on(6), full: at40 }],
      {},
      three(reps(30, 10)),
      "light",
      "Lighter, because your last time was 3 weeks ago.",
    ],
    ["35 days", [NOV], {}, at27, "light", FIVE],
    ["35 days as planned", [NOV], { asPlanned: true }, at40, "rule", WHY],
    ["then a good one", [NOV, back], later, at27, "light", WAY],
    ["then one set missing", [NOV, { ...back, did: at27.slice(1) }], later, at27, "light", WAY],
    ["then too hard", [NOV, { ...back, hard: true }], later, at27, "light", HARD],
    [
      "then too hard and then a good one",
      [NOV, { ...back, hard: true }, { ...back, date: "2026-12-30" }],
      { today: "2027-01-02" },
      at27,
      "light",
      WAY,
    ],
    [
      "then one from outside the app",
      [NOV, { date: on(24), full: at40, asked: null }],
      {},
      at40,
      "rule",
      WHY,
    ],
  ])("%s", (_name, days, options, sets, from, why) => {
    expect(next(bench, at40, days, options)).toEqual({ sets, full: at40, why, from, pains: 0 });
  });

  const nov = (full: TargetSet[]): Day[] => [{ date: "2026-11-22", full }];

  it.each<[string, RoutineExercise, TargetSet[], TargetSet[], TargetView["from"], string]>([
    ["GZCLP", gzclp, open(three(reps(85, 3))), three(reps(57.5, 3)), "light", FIVE],
    [
      "assisted pull-up",
      assisted,
      at30Help,
      three(reps(45, 8)),
      "light",
      "More help, because your last time was 5 weeks ago.",
    ],
    ["push-ups", pushUp, open(three(reps(0, 12))), open(three(reps(0, 12))), "rule", WHY],
    ["plank", plank, three(seconds(0, 60)), three(seconds(0, 60)), "rule", WHY],
    ["bench press without a weight yet", bench, three(reps(0, 8)), three(reps(0, 8)), "rule", WHY],
    ["the empty bar", bench, three(reps(20, 8)), three(reps(20, 8)), "rule", WHY],
    ["a carry", carry, three(seconds(20, 40)), three(seconds(14, 40)), "light", FIVE],
    [
      "each set on its own without a program",
      bench,
      [reps(60, 6), reps(50, 6), reps(40, 6)],
      [reps(40, 6), reps(35, 6), reps(27.5, 6)],
      "light",
      FIVE,
    ],
  ])("%s", (_name, e, full, sets, from, why) => {
    expect(next(e, full, nov(full))).toEqual({ sets, full, why, from, pains: 0 });
  });

  it("says more help on an assisted machine while it stays", () => {
    const more = three(reps(45, 8));
    const days = [...nov(at30Help), { date: TODAY, full: at30Help, asked: more, did: [more[0]!] }];
    expect(next(assisted, at30Help, days, later)).toMatchObject({
      sets: more,
      why: WAY,
    });
  });

  it("goes down once with a pain on top", () => {
    const view = next(bench, at62, [{ date: "2026-11-22", full: at62, hurt: 1 }]);
    expect(view).toMatchObject({
      ...{ sets: three(reps(42.5, 6)), from: "light" },
      why: "It hurt last time, and that was 5 weeks ago, so it is lighter today.",
    });
  });

  it("gives the reason of the one that made it lighter", () => {
    // The pain was at 50 kg by hand, so its cap is 45, and the break gives 27.5
    const did = three(reps(50, 10));
    const view = next(bench, at40, [{ date: "2026-11-22", full: at40, did, hurt: 1 }]);
    expect(view).toMatchObject({
      ...{ sets: at27, from: "light", pains: 1 },
      why: "It hurt last time, and that was 5 weeks ago, so it is lighter today.",
    });
    const help = [{ date: "2026-11-22", full: at30Help, did: three(reps(20, 8)), hurt: 1 }];
    expect(next(assisted, at30Help, help)).toMatchObject({
      ...{ sets: three(reps(45, 8)), from: "light", pains: 1 },
      why: "It hurt last time, and that was 5 weeks ago, so you get more help today.",
    });
  });

  it("counts the weeks from the pain, also when no set was done then", () => {
    const did = three(reps(50, 10));
    const pain = (date: string): Day => ({ date, full: at40, asked: did, did: [], hurt: 0 });
    expect(next(bench, at40, [NOV, pain("2026-11-29")])).toMatchObject({
      ...{ sets: at27, from: "light", pains: 1 },
      why: "It hurt last time, and that was 4 weeks ago, so it is lighter today.",
    });
    expect(next(bench, at40, [NOV, pain(on(20))])).toMatchObject({
      ...{ sets: at27, from: "light", why: HURT, pains: 1 },
    });
  });

  it("names the pain when its cap gave the heaviest set", () => {
    const full = [reps(60, 6), reps(50, 6), reps(40, 6)];
    const view = next(bench, full, [{ date: on(6), full, hurt: 2 }]);
    expect(view).toMatchObject({
      ...{ sets: [reps(45, 6), reps(40, 6), reps(30, 6)], from: "pain", why: HURT },
    });
  });

  it("goes under the target of today and not under the last weight", () => {
    expect(next(bench, three(reps(42.5, 8)), [NOV]).sets).toEqual(three(reps(27.5, 8)));
  });

  it.each([
    [21, { kind: "way", part: 0.8, weeksAway: null, tooHard: false }],
    [20, null],
  ])("counts %i days between two workouts as it does up to today", (days, expected) => {
    const first: Day = { date: on(27 - days), full: at40 };
    const history = historyOf(bench, [first, { ...back, did: at27.slice(1) }]);
    expect(lightAgain(history, "2026-12-30")).toEqual(expected);
  });

  it("isn't over when the exercise came twice and one of them has a set missing", () => {
    const twice = workout(bench, back);
    twice.exercises.push(...workout(bench, { ...back, did: at27.slice(1) }).exercises);
    for (const exercises of [twice.exercises, twice.exercises.toReversed()]) {
      const all = [workout(bench, NOV), { ...twice, exercises }];
      expect(lightAgain(liftDays(all, keyOf(bench)), "2026-12-30")).toEqual({
        ...{ kind: "way", part: 0.7, weeksAway: null, tooHard: false },
      });
    }
  });

  it("doesn't count a workout after today, as after a flight to another time zone", () => {
    const days = historyOf(bench, [NOV, { ...back, date: "2026-12-28" }]);
    expect(lightAgain(days, TODAY)).toEqual({
      ...{ kind: "way", part: 0.7, weeksAway: 5, tooHard: false },
    });
  });

  it("goes on after a pain, which has its own cap", () => {
    const days = historyOf(bench, [NOV, { ...back, hurt: 1, hard: true, state: "hurt" }]);
    expect(lightAgain(days, "2026-12-30")).toEqual({
      ...{ kind: "way", part: 0.7, weeksAway: null, tooHard: true },
    });
  });
});

describe("done as planned after a break", () => {
  const later = { today: "2026-12-30" };
  const planned = (more: Partial<Day>): Day => ({ date: TODAY, full: at40, ...more });

  it.each([
    ["2026-11-22", 27.5],
    ["2025-12-28", 22.5],
  ])("since %s", (date, kg) => {
    const lighter = {
      ...{ sets: three(reps(kg, 10)), from: "light" },
      why: "On the way back after your break.",
    };
    const long: Day = { date, full: at40 };
    const missing = planned({ did: at40.slice(1) });
    expect(next(bench, at40, [long, missing], later)).toMatchObject(lighter);
    expect(next(bench, at40, [long, planned({})], later)).toEqual(viewOf(at40));
    const hard = next(bench, at40, [long, planned({ hard: true })], later);
    expect(hard).toMatchObject(lighter);
  });
});

describe("a lighter day", () => {
  const day = (more: Partial<Day>): Day => ({ date: on(20), full: at40, asked: at35, ...more });
  const HARD = "It was too hard last time, so it is lighter today.";

  it.each(["back", "injury", "hurt"] as const)("comes once more when %s was too hard", (state) => {
    const hard = day({ state, hard: true });
    expect(next(bench, at40, [hard])).toMatchObject({ sets: at35, from: "light", why: HARD });
    expect(next(bench, at40, [hard, day({ date: on(23) })])).toEqual(viewOf(at40));
  });

  it.each<[string, Partial<Day>]>([
    ["just right", { state: "back" }],
    ["only sore", { state: "sore", hard: true }],
    ["not lighter", { state: "back", hard: true, asked: at40 }],
    ["from outside the app", { state: "back", hard: true, asked: null }],
  ])("is over when it was %s", (_name, more) => {
    expect(next(bench, at40, [day(more)])).toEqual(viewOf(at40));
  });

  it("names no break when there was none", () => {
    const hard = day({ state: "back", hard: true });
    const missing = day({ date: on(23), did: at35.slice(1) });
    expect(next(bench, at40, [hard, missing])).toMatchObject({
      ...{ sets: at35, from: "light", why: "Still lighter, until you finish all sets." },
    });
    const more = three(reps(35, 8));
    const help = { full: at30Help, asked: more };
    expect(
      next(assisted, at30Help, [
        { ...hard, ...help },
        { ...missing, ...help, did: more.slice(1) },
      ]),
    ).toMatchObject({ sets: more, why: "Still more help, until you finish all sets." });
  });

  it("isn't still lighter after a day at the full weight without a break", () => {
    const hard = day({ state: "back", hard: true });
    const full = day({ date: on(23), asked: at40 });
    expect(next(bench, at40, [hard, { ...full, did: at40.slice(1) }])).toEqual(viewOf(at40));
    expect(next(bench, at40, [hard, { ...full, hard: true }]).why).toBe(HARD);
  });

  it("names the break when the first day after it was too hard", () => {
    const days = [
      day({ date: "2026-11-01", asked: at40 }),
      day({ hard: true }),
      day({ date: on(23), did: at35.slice(1) }),
    ];
    expect(next(bench, at40, days).why).toBe("On the way back after your break.");
  });

  it("knows that more help is lighter", () => {
    const asked = three(reps(35, 8));
    const hard: Day = { date: on(20), full: at30Help, asked, state: "back", hard: true };
    expect(next(assisted, at30Help, [hard])).toMatchObject({
      sets: asked,
      why: "It was too hard last time, so you get more help today.",
    });
    const less = { ...hard, asked: three(reps(25, 8)) };
    expect(next(assisted, at30Help, [less]).sets).toEqual(at30Help);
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
    [bench, () => [0, 1, 2].map(() => reps(20 + 2.5 * below(20), 5 + below(8)))],
    [gzclp, () => open(three(reps(20 + 2.5 * below(30), 3)))],
    [w531, () => open([0, 5, 10].map((more) => reps(20 + more + 2.5 * below(20), 5)))],
    [dumbbells, () => three(reps(2 + 2 * below(10), 5 + below(10)))],
    [dumbbellT3, () => open([0, 1, 2].map(() => reps(2 + 2 * below(10), 15)))],
    [pushUp, () => three(reps(0, 3 + below(20)))],
    [plank, () => three(seconds(0, 10 + below(80)))],
    [assisted, () => three(reps(5 + 5 * below(10), 5 + below(8)))],
    [assistedT3, () => open([0, 1, 2].map(() => reps(5 + 5 * below(10), 15)))],
    [dip, () => three(reps(2.5 * below(6), 5 + below(8)))],
    [carry, () => three(seconds(2 + 2 * below(10), 20 + below(40)))],
  ];
  const amountOf = (set: TargetSet): number => set.reps ?? set.seconds ?? 0;
  const lighterSets = (e: RoutineExercise, sets: TargetSet[]) =>
    sets.map(({ kg, reps, seconds }) => ({ kg: lighterKg(e, kg), reps, seconds }));
  const lightOf = (e: RoutineExercise, kg: number, light: LightAgain): number =>
    light.kind === "way" ? partKg(e, kg, light.part) : lighterKg(e, kg);
  const wrong: string[] = [];
  const seen = { pain: 0, light: 0, both: 0 };

  for (let run = 0; run < 10_000; run++) {
    const [e, plan] = kinds[run % kinds.length]!;
    const start = Date.UTC(2026, 0, 1);
    const days: Day[] = [];
    let dayNumber = 0;
    for (let number = 0; number < 8; number++) {
      const today = new Date(start + dayNumber * 86_400_000).toISOString().slice(0, 10);
      const full = plan();
      const kind = chance(0.2) ? "light" : chance(0.1) ? "hold" : "planned";
      const lighter = lighterSets(e, full);
      const before = kind === "light" || kind === "hold" ? lighter : full;
      const item = itemOf(e, kind, kind === "light" ? before : null);
      const asPlanned = kind === "planned" && chance(0.1);
      const history = historyOf(e, days);
      const view = next(e, full, days, { item, sets: before, today, asPlanned });
      const cap = painCap(history, e, today);
      const light = e.stepKg > 0 && !asPlanned ? lightAgain(history, today) : null;
      const isHeavier = (kg: number, than: number) => kg !== than && easier(e, kg, than) === than;
      const say = (what: string) =>
        wrong.push(`${run}/${number} ${e.name}: ${what} ${JSON.stringify([before, cap, view])}`);

      if (cap && light) seen.both++;
      if (view.from === "pain") seen.pain++;
      if (view.from === "light") seen.light++;
      view.sets.forEach((set, index) => {
        const goal = full[index]!;
        if (isHeavier(set.kg, before[index]!.kg)) say("heavier than before");
        if (cap?.unit === "kg" && isHeavier(set.kg, cap.most)) say("over the cap");
        const most = cap && (cap.unit === "kg" ? cap.reps : cap.most);
        if (most !== null && amountOf(set) > most) say("more than the cap");
        if (isHeavier(set.kg, goal.kg)) say("heavier than full");
        if (light && !e.program && isHeavier(set.kg, lightOf(e, goal.kg, light))) say("not light");
        if (set.kg === 0 && goal.kg > 0 && !(e === dip && cap?.most === 0)) say("0 kg");
        if (amountOf(set) === 0) say("0 reps");
        if (set.orMore && (cap || light)) say("open at the top");
        // Down once: it is never under all of the weights that it may come from
        const lightKg = light ? lightOf(e, goal.kg, light) : goal.kg;
        const least = [before[index]!.kg, lightKg, cap?.unit === "kg" && cap.most];
        const lowest = least.reduce<number>(
          (a, b) => (typeof b === "number" ? easier(e, a, b) : a),
          set.kg,
        );
        if (!e.program && lowest !== set.kg && isHeavier(lowest, set.kg)) say("down twice");
      });
      if (light && e.program) {
        const top = (sets: TargetSet[]) =>
          sets.map(({ kg }) => kg).reduce((a, b) => (easier(e, a, b) === a ? b : a));
        if (isHeavier(top(view.sets), lightOf(e, top(full), light)))
          say("a program that isn't light");
      }
      const isChanged = JSON.stringify(view.sets) !== JSON.stringify(before);
      if (!cap && !light && !view.pains && isChanged) say("changed");
      if (view.full !== full) say("another full target");

      const sets = view.sets;
      days.push({
        ...{ date: today, full, asked: chance(0.05) ? null : sets, hard: chance(0.2) },
        ...(chance(0.2) ? { hurt: 1 + below(3) } : {}),
        ...(chance(0.15) ? { did: sets.slice(1) } : {}),
        state: kind === "light" ? (chance(0.5) ? "back" : "injury") : null,
      });
      // One time in three it is a break, half of them of 3 to 12 weeks and half of 12 to 60
      const isBreak = chance(1 / 3);
      if (isBreak) dayNumber += chance(0.5) ? 21 + below(64) : 84 + below(337);
      else dayNumber += 1 + below(7);
    }
  }
  expect(wrong.slice(0, 5)).toEqual([]);
  // The checks say nothing when nothing gets lighter
  expect(seen.pain).toBeGreaterThan(5000);
  expect(seen.light).toBeGreaterThan(5000);
  expect(seen.both).toBeGreaterThan(1000);
});

it("is the only place that knows the cap and the break", () => {
  const src = join(__dirname, "..", "src");
  const files = readdirSync(src, { recursive: true })
    .map(String)
    .filter((file) => /\.tsx?$/.test(file));
  // An import from the file painCap.ts is fine, so its path doesn't count
  const naming = files.filter((file) =>
    /\b(painCap|lightAgain|wayBack)\b/.test(
      readFileSync(join(src, file), "utf8").replace(/["'][^"'\n]*\/painCap["']/g, ""),
    ),
  );
  expect(naming.sort()).toEqual(["core/capped.ts", "core/painCap.ts", "core/wayBack.ts"]);
});
