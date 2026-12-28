import { byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { NO_BODY } from "../src/core/body";
import type { Body, Injury, Mark, Moment } from "../src/core/body";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import { removeExercise } from "../src/core/running";
import type { LiveSet } from "../src/core/running";
import type { DayItem, TargetSet, TargetView } from "../src/core/targetTypes";
import type { DoneExercise, FinishAnswers, WorkoutRecord } from "../src/core/workoutTypes";
import {
  chosenHurt,
  finishWorkout,
  needsPainAnswer,
  saidAtFinish,
} from "../src/services/finishRecord";
import type { Finished } from "../src/services/finishRecord";
import { liveBody, markChanges } from "../src/services/liveBody";
import { liveWorkout, toLive } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { Change, LocalStore } from "../src/services/store/storeTypes";
import type { Running } from "../src/services/workoutTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const BENCH = "barbell-bench-press";
const PRESS = "barbell-overhead-press";
const SHOULDER: Muscle[] = ["front-delts", "side-delts", "rear-delts", "rotator-cuff"];

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  ...{ id: "r1", name: "Upper", folder: null, sport: "lift", exercises },
});
const three = (kg: number, reps = 10): TargetSet[] =>
  [1, 2, 3].map(() => ({ kg, reps, seconds: null }));

const START = Date.UTC(2026, 0, 5);
const dateOf = (day: number): string =>
  new Date(START + day * 86_400_000).toISOString().slice(0, 10);
const moment = (day: number, time = "11:00"): Moment => ({
  day: dateOf(day),
  at: `${dateOf(day)}T${time}:00.000Z`,
});

const OK: FinishAnswers = { feel: "ok", hurt: "no", repeat: [] };
const NOW = moment(0);

type Planned = Partial<Pick<TargetView, "full" | "from">> & {
  e?: Partial<RoutineExercise>;
  kind?: DayItem["kind"];
};

/** Bench press at 40 kg and overhead press at 30 kg, each 3 x 10, with no set done yet. */
function runningOf(bench: Planned = {}, benchKg = 40): Running {
  const benchPress = lift(BENCH, bench.e);
  const press = lift(PRESS);
  const targetOf = (sets: TargetSet[], { full = sets, from = "rule" }: Planned): TargetView => ({
    ...{ sets, full, from, why: "", pains: 0 },
  });
  const targets = { [BENCH]: targetOf(three(benchKg), bench), [PRESS]: targetOf(three(30), {}) };
  const itemOf = (key: string, kind: DayItem["kind"]): DayItem => ({
    ...{ key, kind, muscle: null, why: "", because: null, sets: null, ask: null },
  });
  return {
    session: {
      ...{ id: "w1", name: "Upper", startedAt: moment(0, "10:00").at, rest: null },
      exercises: [toLive(benchPress, targets[BENCH]!, []), toLive(press, targets[PRESS]!, [])],
    },
    ...{ routineId: "r1", sport: "lift", asPlanned: [], hurt: [] },
    day: {
      routine: routineOf(benchPress, press),
      items: [itemOf(BENCH, bench.kind ?? "planned"), itemOf(PRESS, "planned")],
      ...{ changes: [], targets },
    },
    states: { [BENCH]: null, [PRESS]: null },
    planned: { [BENCH]: 3, [PRESS]: 3 },
  };
}

/** Changes the sets of one exercise. */
function withSets(r: Running, key: string, change: (set: LiveSet, index: number) => LiveSet) {
  const exercises = r.session.exercises.map((e) =>
    e.key === key ? { ...e, sets: e.sets.map(change) } : e,
  );
  return { ...r, session: { ...r.session, exercises } };
}
const DONE_AT = "2026-01-05T10:30:00.000Z";
/** Ticks the first sets. */
const done = (r: Running, key: string, count = 3): Running =>
  withSets(r, key, (set, index) => (index < count ? { ...set, completedAt: DONE_AT } : set));
const bothDone = () => done(done(runningOf(), BENCH), PRESS);

const exerciseOf = ({ record }: Finished, key: string): DoneExercise | undefined =>
  record.exercises.find((e) => e.key === key);
const keysOf = ({ record }: Finished) => record.exercises.map(({ key }) => key);

const injury: Injury = {
  ...{ id: "i1", area: "shoulder", side: "left", cleared: null },
  ...{ from: moment(-3), to: null },
};
const markOf = (muscle: Muscle, kind: Mark["kind"]): Mark => ({
  ...{ id: `${muscle} ${kind}`, muscle, kind, from: moment(0, "08:00"), to: null },
});

describe("whether Finish needs an answer about pain", () => {
  it("does with a pain, an injury or a way back", () => {
    expect(needsPainAnswer({ ...NO_BODY, marks: [markOf("chest", "hurt")] }, false)).toBe(true);
    expect(needsPainAnswer({ ...NO_BODY, injuries: [injury] }, false)).toBe(true);
    expect(needsPainAnswer(NO_BODY, true)).toBe(true);
  });

  it("doesn't without them, or with a soreness", () => {
    expect(needsPainAnswer(NO_BODY, false)).toBe(false);
    expect(needsPainAnswer({ ...NO_BODY, marks: [markOf("chest", "sore")] }, false)).toBe(false);
  });
});

it("keeps a pain that an older version saved before its place was said", () => {
  const atFinish = { feel: null, answer: { no: false, chosen: { [BENCH]: null } }, repeat: [] };
  const { answer } = saidAtFinish({ atFinish } as unknown as Partial<Running>);
  expect(chosenHurt(answer.chosen)).toEqual([{ key: BENCH, area: "other" }]);
});

describe("the record", () => {
  it("has the session, its answers and what was asked for", () => {
    const r = done(runningOf({ full: three(42.5) }), BENCH);
    const { record } = finishWorkout(r, OK, NO_BODY, NOW);
    const bench = r.session.exercises[0]!;
    expect(record).toEqual({
      ...{ id: "w1", date: "2026-01-05", name: "Upper", sport: "lift", routineId: "r1" },
      ...{ startedAt: moment(0, "10:00").at, finishedAt: NOW.at, feel: "ok", pain: false },
      exercises: [
        {
          ...{ entryId: bench.entryId, key: BENCH, name: bench.name, supersetGroup: null },
          ...{ pain: null, state: null, program: false, planned: 3 },
          ...{ asked: three(40), full: three(42.5) },
          sets: three(40).map((set) => ({
            ...{ ...set, warmup: false, meters: null, setType: null, restSeconds: 120 },
            ...{ rir: null, rpe: null, startedAt: null, completedAt: DONE_AT },
          })),
        },
      ],
    });
  });

  it("has the day of Start when it ends after midnight", () => {
    const r = done(runningOf(), BENCH);
    r.session.startedAt = new Date(2026, 0, 5, 23, 30).toISOString();
    const end = { day: "2026-01-06", at: new Date(2026, 0, 6, 0, 30).toISOString() };
    expect(finishWorkout(r, OK, NO_BODY, end).record).toMatchObject({
      ...{ date: "2026-01-05", finishedAt: end.at },
    });
  });

  it("has only sets that are ticked, and no exercise without one", () => {
    const finished = finishWorkout(done(runningOf(), BENCH, 2), OK, NO_BODY, NOW);
    expect(keysOf(finished)).toEqual([BENCH]);
    expect(exerciseOf(finished, BENCH)?.sets).toHaveLength(2);
    expect(Object.keys(finished.holds)).toEqual([BENCH]);
  });

  it("keeps a set that was ticked without a weight", () => {
    const r = withSets(done(runningOf(), BENCH), BENCH, (set) => ({ ...set, kg: 0 }));
    const sets = exerciseOf(finishWorkout(r, OK, NO_BODY, NOW), BENCH)?.sets;
    expect(sets?.map(({ kg, reps }) => [kg, reps])).toEqual([
      [0, 10],
      [0, 10],
      [0, 10],
    ]);
  });

  it("has the sets of the routine as planned when the workout was shorter", () => {
    const r = done(runningOf(), BENCH, 2);
    r.session.exercises[0]!.sets.pop();
    expect(exerciseOf(finishWorkout(r, OK, NO_BODY, NOW), BENCH)?.planned).toBe(3);
  });

  it("says that a lift has a program, and gives it no hold", () => {
    const r = done(runningOf({ e: { program: { kind: "t1" } } }), BENCH);
    const finished = finishWorkout(r, { ...OK, repeat: [BENCH] }, NO_BODY, NOW);
    expect(exerciseOf(finished, BENCH)?.program).toBe(true);
    expect(finished.holds).toEqual({});
  });
});

describe("a pain", () => {
  it("isn't there without an answer", () => {
    const { record, marks } = finishWorkout(bothDone(), { ...OK, hurt: null }, NO_BODY, NOW);
    expect(record.pain).toBe(false);
    expect(record.exercises.map(({ pain }) => pain)).toEqual([null, null]);
    expect(marks).toEqual({ opened: [], closed: [] });
  });

  it("is on the exercise and marks the muscles of the place", () => {
    const hurt: FinishAnswers["hurt"] = [{ key: BENCH, area: "shoulder" }];
    const finished = finishWorkout(bothDone(), { ...OK, hurt }, NO_BODY, NOW);
    expect(exerciseOf(finished, BENCH)).toMatchObject({
      ...{ pain: { after: 3, bar: [] }, state: "hurt" },
    });
    expect(exerciseOf(finished, PRESS)).toMatchObject({ pain: null, state: "hurt" });
    expect(finished.record.pain).toBe(false);
    expect(finished.marks.closed).toEqual([]);
    expect(finished.marks.opened.map(({ muscle }) => muscle)).toEqual(SHOULDER);
    for (const mark of finished.marks.opened) {
      expect(mark).toMatchObject({ kind: "hurt", from: NOW, to: null });
    }
  });

  it("ends a soreness and leaves a pain that is marked already", () => {
    const marks = [markOf("front-delts", "sore"), markOf("side-delts", "hurt")];
    const hurt: FinishAnswers["hurt"] = [{ key: BENCH, area: "shoulder" }];
    const finished = finishWorkout(bothDone(), { ...OK, hurt }, { ...NO_BODY, marks }, NOW);
    expect(finished.marks.closed).toEqual([{ ...marks[0], to: NOW }]);
    expect(finished.marks.opened.map(({ muscle }) => muscle)).toEqual([
      ...["front-delts", "rear-delts", "rotator-cuff"],
    ]);
  });

  it("can be in two exercises", () => {
    const hurt: FinishAnswers["hurt"] = [
      { key: BENCH, area: "shoulder" },
      { key: PRESS, area: "arm" },
    ];
    const finished = finishWorkout(done(bothDone(), PRESS), { ...OK, hurt }, NO_BODY, NOW);
    expect(finished.record.exercises.map(({ pain }) => pain)).toEqual([
      { after: 3, bar: [] },
      { after: 3, bar: [] },
    ]);
    expect(finished.marks.opened.map(({ muscle }) => muscle)).toEqual([
      ...[...SHOULDER, "biceps", "triceps", "forearms"],
    ]);
  });

  it("from the middle of the workout stays, whatever is said at Finish", () => {
    const pain = { after: 1, bar: [] };
    const r = { ...bothDone(), hurt: [{ key: BENCH, name: "Bench", area: "shoulder", pain }] };
    const answers: FinishAnswers["hurt"][] = [
      ...["no" as const, null],
      ...[[{ key: PRESS, area: "arm" as const }], [{ key: BENCH, area: "chest" as const }]],
    ];
    for (const hurt of answers) {
      const finished = finishWorkout(r as Running, { ...OK, hurt }, NO_BODY, NOW);
      expect(exerciseOf(finished, BENCH)?.pain).toEqual(pain);
    }
  });

  it("is the last one when an exercise hurt twice", () => {
    const r = bothDone();
    r.hurt = [1, 2].map((after) => ({
      ...{ key: BENCH, name: "Bench press", area: "shoulder", pain: { after, bar: [] } },
    }));
    expect(exerciseOf(finishWorkout(r, OK, NO_BODY, NOW), BENCH)?.pain?.after).toBe(2);
  });

  it("stays with an exercise that was swapped before its first set", () => {
    const r = done(runningOf(), PRESS);
    const pain = { after: 0, bar: three(40) };
    r.hurt = [{ key: BENCH, name: "Bench press", area: "shoulder", pain }];
    r.session = removeExercise(r.session, BENCH);
    const finished = finishWorkout(r, OK, NO_BODY, NOW);
    expect(exerciseOf(finished, BENCH)).toMatchObject({
      ...{ key: BENCH, name: "Bench press", pain, sets: [], planned: 3 },
      ...{ asked: three(40), full: three(40), program: false },
    });
    expect(Object.keys(finished.holds)).toEqual([PRESS]);
  });

  it("is on the workout when no exercise is named", () => {
    const hurt: FinishAnswers["hurt"] = [{ key: null, area: "knee" }];
    const { record, marks } = finishWorkout(bothDone(), { ...OK, hurt }, NO_BODY, NOW);
    expect(record.pain).toBe(true);
    expect(record.exercises.map(({ pain }) => pain)).toEqual([null, null]);
    expect(marks.opened.map(({ muscle }) => muscle)).toEqual(["quads", "hamstrings"]);
  });

  it("isn't lost when the exercise has no working set or isn't there", () => {
    const hurt: FinishAnswers["hurt"] = [{ key: BENCH, area: "shoulder" }];
    // With 35 kg typed by hand, the next weight goes by those 35 kg
    const r = withSets(done(runningOf(), PRESS), BENCH, (set) => ({ ...set, kg: 35 }));
    const finished = finishWorkout(r, { ...OK, hurt }, NO_BODY, NOW);
    expect(exerciseOf(finished, BENCH)).toMatchObject({
      ...{ sets: [], pain: { after: 0, bar: three(35) } },
    });
    const gone: FinishAnswers["hurt"] = [{ key: "not-there", area: "other" }];
    expect(finishWorkout(r, { ...OK, hurt: gone }, NO_BODY, NOW).record.pain).toBe(true);
  });
});

describe("the state of the body", () => {
  it("is still an injury when it healed during the workout", () => {
    const r = bothDone();
    r.states[BENCH] = "injury";
    const body: Body = { ...NO_BODY, over: [{ ...injury, to: moment(0, "10:30") }] };
    expect(exerciseOf(finishWorkout(r, OK, body, NOW), BENCH)?.state).toBe("injury");
  });

  it("is an injury when it was marked during the workout", () => {
    const r = bothDone();
    r.states[BENCH] = "tired";
    const body: Body = { ...NO_BODY, injuries: [injury] };
    expect(exerciseOf(finishWorkout(r, OK, body, NOW), BENCH)?.state).toBe("injury");
  });

  it("is the first time back rather than a soreness", () => {
    const r = bothDone();
    r.states[BENCH] = "back";
    const body: Body = { ...NO_BODY, marks: [markOf("chest", "sore")] };
    expect(exerciseOf(finishWorkout(r, OK, body, NOW), BENCH)?.state).toBe("back");
  });
});

describe("the row for what is repeated", () => {
  const repeat = [BENCH];

  it("has the sets that were done", () => {
    const r = done(runningOf({ full: three(42.5) }), BENCH);
    const { holds } = finishWorkout(r, { ...OK, repeat }, NO_BODY, NOW);
    expect(holds).toEqual({ [BENCH]: { sets: three(40), reason: "repeat" } });
  });

  it("goes when the exercise was done and nothing is repeated", () => {
    expect(finishWorkout(done(runningOf(), BENCH), OK, NO_BODY, NOW).holds).toEqual({
      [BENCH]: null,
    });
  });

  it("stays as it was when only a warm-up was done", () => {
    const r = withSets(done(runningOf(), BENCH, 1), BENCH, (s, i) => ({ ...s, warmup: i === 0 }));
    const finished = finishWorkout(r, OK, NO_BODY, NOW);
    expect(finished.holds).toEqual({});
    expect(exerciseOf(finished, BENCH)?.sets).toHaveLength(1);
  });

  it("never repeats a lighter weight or one that hurt", () => {
    const lighter = [
      runningOf({ full: three(62.5), from: "pain" }, 55),
      runningOf({ full: three(40), from: "light" }, 35),
      runningOf({ full: three(40), from: "day", kind: "light" }, 35),
    ];
    for (const r of lighter) {
      const { holds } = finishWorkout(done(r, BENCH), { ...OK, repeat }, NO_BODY, NOW);
      expect(holds).toEqual({ [BENCH]: null });
    }
    const hurt: FinishAnswers["hurt"] = [{ key: BENCH, area: "chest" }];
    const { holds } = finishWorkout(
      done(runningOf(), BENCH),
      { ...OK, hurt, repeat },
      NO_BODY,
      NOW,
    );
    expect(holds).toEqual({ [BENCH]: null });
  });
});

describe("from Finish to the next target", () => {
  let db: ReturnType<typeof createRawTestDb>;
  let store: LocalStore;
  beforeEach(async () => {
    db = createRawTestDb();
    store = await openStore(db);
  });
  afterEach(() => db.close());

  const silent = {
    set: async () => {},
    exact: async () => true,
    openExactSettings: async () => {},
  };
  const body = () => liveBody(store, mockExercises());
  const service = () => liveWorkout(store, body(), silent);
  const routine = routineOf(lift(BENCH));

  /** Three sets of bench press on day 0, all as asked for. */
  async function before(kg: number, reps: number) {
    const sets = three(kg, reps);
    const value: WorkoutRecord = {
      ...{ id: "before", date: dateOf(0), name: "Upper", sport: "lift", routineId: "r1" },
      ...{ startedAt: moment(0, "10:00").at, finishedAt: moment(0).at, feel: "ok", pain: false },
      exercises: [
        {
          ...{ entryId: "before", key: BENCH, name: "Bench press", supersetGroup: null },
          ...{ pain: null, state: null, program: false, planned: 3, asked: sets, full: sets },
          sets: sets.map((set) => ({
            ...{ ...set, warmup: false, meters: null, setType: null, restSeconds: null },
            ...{ rir: null, rpe: null, startedAt: null, completedAt: DONE_AT },
          })),
        },
      ],
    };
    await store.write([
      { kind: "workout", id: value.id, value },
      // Only a saved routine gives its id to the workout
      { kind: "routine", id: routine.id, value: routine },
    ]);
  }

  async function next(day: number) {
    const view = await service().prepare(routine, dateOf(day), []);
    const target = view.targets[BENCH]!;
    return { ...target, kg: target.sets[0]?.kg, fullKg: target.full[0]?.kg };
  }

  type Step = Partial<FinishAnswers> & {
    /** Changes the workout before Finish. Left out, every set is done. */
    change?: (r: Running) => Running;
    during?: () => Promise<unknown>;
  };

  /** Starts a workout, finishes it and saves all of it. */
  async function train(day: number, step: Step = {}) {
    const { change = (r) => done(r, BENCH), during, ...answers } = step;
    const target = await next(day);
    const workouts = service();
    expect(await workouts.start(routine, dateOf(day), [])).toEqual({ state: "started" });
    const started = workouts.running()!;
    const session = { ...started.session, startedAt: moment(day, "10:00").at };
    await during?.();
    const now = moment(day);
    const bodyNow = await body().read(now.day);
    const finished = finishWorkout(
      change({ ...started, session }),
      { ...OK, ...answers },
      bodyNow,
      now,
    );
    const { record, holds, marks } = finished;
    await workouts.discard();
    await store.write([
      { kind: "workout", id: record.id, value: record },
      ...Object.entries(holds).map(([id, value]): Change => ({ kind: "hold", id, value })),
      ...markChanges(marks),
    ]);
    return { ...finished, target };
  }
  async function trainAll(from: number, count: number) {
    const kgs: (number | undefined)[] = [];
    for (let i = 0; i < count; i++) kgs.push((await train(from + 3 * i)).target.kg);
    return kgs;
  }

  it("is 55, 55, 57.5, 60 and 62.5 kg after a pain at 62.5 kg", async () => {
    await before(60, 12);
    const hurt: FinishAnswers["hurt"] = [{ key: BENCH, area: "shoulder" }];
    expect((await train(3, { hurt })).target.kg).toBe(62.5);
    expect(await next(4)).toMatchObject({ kg: 55, fullKg: 62.5 });
    await body().unmark(SHOULDER, moment(4));
    expect(await trainAll(6, 5)).toEqual([55, 55, 57.5, 60, 62.5]);
  });

  it("keeps the goal of 62.5 kg when 55 kg was too hard", async () => {
    await before(60, 12);
    await train(3, { hurt: [{ key: BENCH, area: "shoulder" }] });
    await body().unmark(SHOULDER, moment(4));
    const { target, holds } = await train(6, { feel: "hard" });
    expect(target.kg).toBe(55);
    expect(holds).toEqual({ [BENCH]: null });
    expect(await next(9)).toMatchObject({ kg: 55, fullKg: 62.5 });
  });

  it("goes down from 62.5 kg when the sets that hurt have no weight", async () => {
    await before(60, 12);
    const change = (r: Running) => withSets(done(r, BENCH), BENCH, (set) => ({ ...set, kg: 0 }));
    await train(3, { change, hurt: [{ key: BENCH, area: "chest" }] });
    expect((await next(6)).kg).toBe(55);
  });

  it("goes down after a pain before the first set, also when it was swapped", async () => {
    await before(60, 12);
    const change = (r: Running): Running => {
      const pain = { after: 0, bar: three(62.5, 8) };
      const hurt: Running["hurt"] = [{ key: BENCH, name: "Bench", area: "shoulder", pain }];
      return { ...r, hurt, session: removeExercise(r.session, BENCH) };
    };
    await train(3, { change });
    expect(await next(6)).toMatchObject({ kg: 55, fullKg: 62.5 });
  });

  it("is 40 kg again after a day at 35 kg", async () => {
    await before(40, 10);
    await body().mark(["chest"], "hurt", moment(1));
    await body().unmark(["chest"], moment(2));
    const back = await train(3, { feel: "hard" });
    expect(back.target).toMatchObject({ kg: 35, from: "day" });
    expect(back.record.exercises[0]?.state).toBe("back");
    const again = await train(6);
    expect(again.target).toMatchObject({ kg: 35, fullKg: 40, from: "light" });
    expect(again.holds).toEqual({ [BENCH]: null });
    expect(await next(9)).toMatchObject({ kg: 40, fullKg: 40 });
  });

  it("stays at 40 kg after two of three sets", async () => {
    await before(40, 10);
    const { holds } = await train(3, { change: (r) => done(r, BENCH, 2) });
    expect(holds).toEqual({ [BENCH]: null });
    expect((await next(6)).sets).toEqual(three(40, 11));
  });

  it("is 40 kg once more when that is repeated, and then 42.5 kg", async () => {
    await before(40, 12);
    const change = (r: Running) =>
      withSets(done(r, BENCH), BENCH, (set) => ({ ...set, kg: 40, reps: 12 }));
    const { target, holds } = await train(3, { change, repeat: [BENCH] });
    expect(target.kg).toBe(42.5);
    expect(holds).toEqual({ [BENCH]: { sets: three(40, 12), reason: "repeat" } });
    expect((await train(6)).target.sets).toEqual(three(40, 12));
    expect((await next(9)).kg).toBe(42.5);
  });

  it("is 55 kg when the shoulder was marked as injured during the workout", async () => {
    await before(60, 12);
    const { target, record } = await train(3, {
      during: () =>
        body().addInjury({
          ...{ area: "shoulder", side: "left", cleared: null },
          from: moment(3, "10:30"),
        }),
    });
    expect(target.kg).toBe(62.5);
    expect(record.exercises[0]?.state).toBe("injury");
    expect(await next(6)).toMatchObject({ kg: 55, fullKg: 62.5 });
  });

  it("goes up by a rep when something else hurt", async () => {
    await before(40, 10);
    const { record } = await train(3, { hurt: [{ key: null, area: "knee" }] });
    expect(record.pain).toBe(true);
    expect((await next(6)).sets).toEqual(three(40, 12));
  });
});
