import { heldAgain } from "../src/core/history";
import { findOne } from "../src/core/review";
import { byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import { fromNext } from "../src/core/week";
import type { Plan } from "../src/core/week";
import type { DoneSet, WorkoutRecord } from "../src/core/workoutTypes";
import { addLog } from "../src/log";
import { liveBody } from "../src/services/liveBody";
import { livePlan } from "../src/services/livePlan";
import { liveReview } from "../src/services/liveReview";
import { liveRoutines } from "../src/services/liveRoutines";
import { liveSettings } from "../src/services/liveSettings";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import type { RestAlarm } from "../src/services/restAlarm";
import type { ReviewItem, WeekReview } from "../src/services/reviewTypes";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-23";
const NEXT_MONDAY = "2026-12-28";
const ROW = "barbell-bent-over-row";
const BENCH = "barbell-bench-press";
const SQUAT = "barbell-back-squat";
const PRESS = "barbell-overhead-press";
const PULLDOWN = "lat-pulldown";
const LEG_PRESS = "leg-press";
const PUSH_UP = "push-up";
const CURL = "dumbbell-curl";

const lift = (id: string, parts: Partial<RoutineExercise> = {}): RoutineExercise => ({
  ...routineExercise(byId(id)!),
  ...{ sets: 3, repsMin: 8, repsMax: 12, restSeconds: 90 },
  ...parts,
});
const routineOf = (id: string, ...exercises: RoutineExercise[]): Routine => ({
  ...{ id, name: id.charAt(0).toUpperCase() + id.slice(1), folder: null, sport: "lift" },
  exercises,
});

type Sets = [kg: number, ...reps: number[]];

const doneSet = (kg: number, reps: number): DoneSet => ({
  ...{ kg, reps, seconds: null, warmup: false, setType: null, meters: null, restSeconds: null },
  ...{ rir: null, rpe: null, startedAt: null, completedAt: null },
});

function workout(
  routineId: string,
  date: string,
  lifts: Record<string, Sets>,
  feel: WorkoutRecord["feel"] = "ok",
): WorkoutRecord {
  return {
    ...{ id: `${routineId} ${date}`, date, name: routineId, sport: "lift", routineId },
    ...{ startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` },
    ...{ feel, pain: false },
    exercises: Object.entries(lifts).map(([key, [kg, ...reps]]) => {
      const asked = reps.map(() => ({ kg, reps: 8, seconds: null }));
      return {
        ...{ entryId: `${date} ${key}`, key, name: key, supersetGroup: null, pain: null },
        ...{ state: null, program: false, planned: reps.length, asked, full: asked },
        sets: reps.map((count) => doneSet(kg, count)),
      };
    }),
  };
}

const ROWS: Sets[] = [
  [50, 10, 9, 8],
  [50, 10, 9, 7],
  [50, 10, 8, 8],
  [50, 10, 9, 8],
];
const WEEKS = ["2026-11-28", "2026-12-05", "2026-12-12", "2026-12-19"];

/** The exercises stand still, one workout each week. */
const still = (keys: string[], dates = WEEKS, routineId = "pull") =>
  dates.map((date, week) =>
    workout(routineId, date, Object.fromEntries(keys.map((key) => [key, ROWS[week]!]))),
  );

let store: LocalStore;
let due: Muscle[];

beforeEach(async () => {
  store = await openStore(createRawTestDb());
  due = [];
  jest.mocked(addLog).mockClear();
});

function services(at = TODAY) {
  const body = liveBody(store, mockExercises());
  const workouts = liveWorkout(store, body, { set: async () => {} } as unknown as RestAlarm);
  const plan = livePlan(store);
  const routines = liveRoutines(store);
  const reminders = {
    due: async () => due.map((muscle) => ({ muscle, sets: 0 })),
    read: async () => ({ goal: 10, notification: false, watched: [] }),
  };
  const review = liveReview(
    store,
    { body, plan, reminders, routines, workout: workouts },
    () => `${at}T12:00:00.000Z`,
  );
  return { body, workouts, plan, routines, review };
}

async function save(routines: Routine[], done: WorkoutRecord[], plan: Partial<Plan> = {}) {
  await store.write([
    ...routines.map((value) => ({ kind: "routine" as const, id: value.id, value })),
    ...done.map((value) => ({ kind: "workout" as const, id: value.id, value })),
  ]);
  await services().plan.write({
    ...{ start: "2026-11-01", order: routines.map(({ id }) => id), daysPerWeek: 3 },
    ...{ mode: "in-order", weekday: {} },
    ...plan,
  });
}

const read = (today = TODAY) => services(today).review.read(today);
const itemsOf = (r: WeekReview | null): ReviewItem[] => (r?.kind === "changes" ? r.items : []);
const keys = (r: WeekReview | null) => itemsOf(r).map(({ key }) => key);

const pull = routineOf("pull", lift(ROW));

describe("the review of one exercise", () => {
  it("isn't there while Suggest the next weight is off", async () => {
    await save([pull], still([ROW]));
    await liveSettings(store).setTraining({ suggest: false });
    expect(await read()).toBeNull();
    await liveSettings(store).setTraining({ suggest: true });
    expect(itemsOf(await read())).toHaveLength(1);
  });

  it("has a row that stood still up to Sunday, with its routine and one change", async () => {
    await save([pull], still([ROW]));
    expect(itemsOf(await read())).toMatchObject([
      { key: ROW, routineId: "pull", routineName: "Pull", kind: "still" },
    ]);
    expect(itemsOf(await read())[0]).toMatchObject({
      name: pull.sport === "lift" && pull.exercises[0]!.name,
      now: { catalogId: ROW, restSeconds: 90 },
      offer: { kind: "rest", seconds: 120 },
    });
  });

  it("drops it after a better workout on Tuesday", async () => {
    const tuesday = (kg: number) => workout("pull", "2026-12-22", { [ROW]: [kg, 10, 9, 8] });
    // Three days later, when the muscles of Tuesday are rested
    const friday = "2026-12-25";
    await save([pull], [...still([ROW]), tuesday(52.5)]);
    expect(await read(friday)).toBeNull();
    expect(addLog).not.toHaveBeenCalled();
    await store.write([{ kind: "workout", id: tuesday(50).id, value: tuesday(50) }]);
    expect(keys(await read(friday))).toEqual([ROW]);
  });

  it("waits for Monday with one that stands still only since Tuesday", async () => {
    const dates = ["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22"];
    await save([pull], still([ROW], dates));
    expect(await read()).toBeNull();
    expect(keys(await read(NEXT_MONDAY))).toEqual([ROW]);
  });

  it("gives three of four, in the order of the plan", async () => {
    const two = routineOf("pull", lift(ROW), lift(BENCH));
    const more = routineOf("legs", lift(SQUAT), lift(PRESS));
    await save([more, two], [...still([SQUAT, PRESS], WEEKS, "legs"), ...still([ROW, BENCH])], {
      order: ["pull", "legs"],
    });
    expect(keys(await read())).toEqual([ROW, BENCH, SQUAT]);
  });

  it("looks at a routine outside the plan after the ones in it", async () => {
    const other = routineOf("arms", lift(BENCH));
    await save([other, pull], [...still([BENCH], WEEKS, "arms"), ...still([ROW])], {
      order: ["pull"],
    });
    expect(keys(await read())).toEqual([ROW, BENCH]);
  });

  it("is silent about what the app has no business to change", async () => {
    const program = { kind: "t1" as const, startKg: 50, stepKg: 2.5 };
    await save([routineOf("pull", lift(ROW, { program: program as never }))], still([ROW]));
    expect(await read()).toBeNull();
  });

  it("gives nothing for a place that is injured or hurts", async () => {
    await save([routineOf("pull", lift(PRESS))], still([PRESS]));
    expect(keys(await read())).toEqual([PRESS]);
    const now = { day: TODAY, at: `${TODAY}T08:00:00.000Z` };
    const injured = await services().body.addInjury({
      ...{ area: "shoulder", side: "left", cleared: null, from: now },
    });
    expect(await read()).toBeNull();
    await injured.undo();
    await services().body.mark(["front-delts"], "hurt", now);
    expect(await read()).toBeNull();
  });

  it("gives nothing for a pain in a workout that was thrown away", async () => {
    await save([pull], still([ROW]));
    const lost = workout("pull", "2026-12-22", { [ROW]: [50, 10] });
    lost.pain = true;
    lost.exercises[0]!.pain = { after: 1, bar: [] };
    await store.write([{ kind: "lost-pain", id: lost.id, value: lost }]);
    expect(await read()).toBeNull();
  });

  it("asks what the body does only about an exercise with a finding", async () => {
    await save([routineOf("pull", lift(ROW), lift(BENCH))], still([ROW]));
    const { workouts, review } = services();
    const asked = jest.spyOn(workouts, "prepare");
    expect(keys(await review.read(TODAY))).toEqual([ROW]);
    expect(asked.mock.calls[0]![0]).toMatchObject({ exercises: [{ catalogId: ROW }] });
    expect(asked.mock.calls[0]![0]).toHaveProperty("exercises.length", 1);
  });

  it("gives nothing for a muscle that is due", async () => {
    await save([pull], still([ROW]));
    due = [...routineExercise(byId(ROW)!).muscles!.main];
    expect(await read()).toBeNull();
  });

  it("gives nothing for a routine with unsaved changes", async () => {
    await save([pull], still([ROW]));
    await services().routines.keepDraft(pull);
    expect(await read()).toBeNull();
  });

  it("is null without a finding", async () => {
    await save([pull], []);
    expect(await read()).toBeNull();
  });

  it.each(["sore", "tired"])("still speaks of a muscle that is only %s", async (state) => {
    // Trained on Sunday, so the lats aren't rested on Monday
    const dates = ["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27"];
    await save([pull], still([ROW], state === "tired" ? dates : WEEKS));
    const day = state === "tired" ? NEXT_MONDAY : TODAY;
    const { review, workouts, body } = services(day);
    if (state === "sore") await body.mark(["lats"], "sore", { day, at: `${day}T08:00:00.000Z` });
    expect((await workouts.prepare(pull, day, [])).changes).toMatchObject([{ kind: "hold" }]);
    const [item] = itemsOf(await review.read(day));
    expect(item?.key).toBe(ROW);
    await review.take(item!);
  });

  it("offers a harder step while the chest is only sore, but none that hurt", async () => {
    const push = routineOf("push", lift(PUSH_UP));
    const top = (date: string) => workout("push", date, { [PUSH_UP]: [0, 12, 12, 12] });
    await save([push], [top("2026-12-12"), top("2026-12-19")]);
    await services().body.mark(["chest"], "sore", { day: TODAY, at: `${TODAY}T08:00:00.000Z` });
    const [item] = itemsOf(await read());
    expect(item?.offer.kind).toBe("harder");
    const to = item!.offer.kind === "harder" ? item!.offer.to : "";
    // It hurt at more reps than are asked for now, so nothing gets lighter
    const old = workout("other", "2026-10-03", { [to]: [0, 30] });
    old.pain = true;
    old.exercises[0]!.pain = { after: 0, bar: [{ kg: 0, reps: 30, seconds: null }] };
    await store.write([{ kind: "workout", id: old.id, value: old }]);
    expect(await read()).toBeNull();
  });

  it("gives nothing for a weight that a pain makes lighter", async () => {
    await save([pull], still([ROW]));
    const now = { day: TODAY, at: `${TODAY}T08:00:00.000Z` };
    await services().body.mark(["biceps"], "hurt", now);
    const { workouts } = services();
    expect((await workouts.prepare(pull, TODAY, [])).changes).toMatchObject([{ kind: "light" }]);
    expect(await read()).toBeNull();
  });

  it("offers no harder step that hurt the last time", async () => {
    const push = routineOf("push", lift(PUSH_UP));
    const top = (date: string) => workout("push", date, { [PUSH_UP]: [0, 12, 12, 12] });
    await save([push], [top("2026-12-12"), top("2026-12-19")]);
    const [item] = itemsOf(await read());
    expect(item?.offer.kind).toBe("harder");
    const to = item!.offer.kind === "harder" ? item!.offer.to : "";
    const old = workout("other", "2026-10-03", { [to]: [0, 8] });
    old.pain = true;
    old.exercises[0]!.pain = { after: 1, bar: [] };
    await store.write([{ kind: "workout", id: old.id, value: old }]);
    expect(await read()).toBeNull();
  });

  it("gives null and a line in the log when it can't be read", async () => {
    await save([pull], still([ROW]));
    store.list = () => Promise.reject(new Error("broken"));
    expect(await read()).toBeNull();
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("review"), "ERROR");
  });
});

describe("a tap on a change", () => {
  const two = routineOf("pull", lift(ROW), lift(BENCH));
  const four = routineOf("pull", lift(ROW), lift(BENCH), lift(SQUAT), lift(PRESS));
  const all = () => Promise.all([store.list("routine"), store.list("workout")]);

  it("changes one routine only when it is taken, and Undo brings all of it back", async () => {
    await save([two], still([ROW, BENCH]));
    const { review, workouts } = services();
    const before = await all();
    const targets = (await workouts.prepare(two, TODAY, [])).targets;
    const [row, bench] = itemsOf(await review.read(TODAY));
    expect(await all()).toEqual(before);

    const taken = await review.take(row!);
    const [saved] = await store.list<Routine>("routine");
    expect(saved?.sport === "lift" && saved.exercises.map((e) => e.restSeconds)).toEqual([120, 90]);
    expect(await store.list("workout")).toEqual(before[1]);
    expect((await workouts.prepare(saved!, TODAY, [])).targets).toEqual(targets);
    expect(keys(await review.read(TODAY))).toEqual([bench!.key]);

    await taken.undo();
    expect(await all()).toEqual(before);
    expect(keys(await review.read(TODAY))).toEqual([ROW, BENCH]);
  });

  it("takes a harder step back, with the set and the new exercise", async () => {
    const push = routineOf("push", lift(PUSH_UP));
    const top = (date: string) => workout("push", date, { [PUSH_UP]: [0, 12, 12, 12] });
    await save([push], [top("2026-12-12"), top("2026-12-19")]);
    const { review } = services();
    const before = await all();
    const [item] = itemsOf(await review.read(TODAY));
    const taken = await review.take(item!);
    expect((await store.list<Routine>("routine"))[0]).toMatchObject({
      exercises: [{ sets: 1 }, { catalogId: PUSH_UP, sets: 2 }],
    });
    await taken.undo();
    expect(await all()).toEqual(before);
  });

  it("brings all of it back when the first change is undone first", async () => {
    const decline = "decline-push-up";
    const push = routineOf("push", lift(PUSH_UP), lift(decline));
    const top = (date: string) =>
      workout("push", date, { [PUSH_UP]: [0, 12, 12, 12], [decline]: [0, 12, 12, 12] });
    await save([push], [top("2026-12-12"), top("2026-12-19")]);
    const { review } = services();
    const before = await all();
    const first = await review.take(itemsOf(await review.read(TODAY))[0]!);
    const second = await review.take(itemsOf(await review.read(TODAY))[0]!);
    expect(await all()).not.toEqual(before);
    await first.undo();
    await second.undo();
    expect(await all()).toEqual(before);
  });

  it("does not let a fourth one in", async () => {
    await save([four], still([ROW, BENCH, SQUAT, PRESS]));
    const { review } = services();
    const [first] = itemsOf(await review.read(TODAY));
    await review.take(first!);
    expect(keys(await review.read(TODAY))).toEqual([BENCH, SQUAT]);
  });

  it("changes nothing more on a second tap, and its Undo still works", async () => {
    await save([pull], still([ROW]));
    const { review } = services();
    const [item] = itemsOf(await review.read(TODAY));
    const before = await all();
    const [, second] = await Promise.all([review.take(item!), review.take(item!)]);
    await second.undo();
    expect(await all()).toEqual(before);
    expect(keys(await review.read(TODAY))).toEqual([ROW]);
  });

  it("changes nothing when the place hurts since the review was read", async () => {
    await save([pull], still([ROW]));
    const { review, body } = services();
    const [item] = itemsOf(await review.read(TODAY));
    const before = await all();
    await body.mark(["lats"], "hurt", { day: TODAY, at: `${TODAY}T09:00:00.000Z` });
    await expect(review.take(item!)).rejects.toThrow();
    expect(await all()).toEqual(before);
  });

  it.each([
    ["has unsaved changes", () => services().routines.keepDraft(pull)],
    ["was deleted", () => services().routines.remove("pull")],
    ["was changed", () => services().routines.save(routineOf("pull", lift(ROW, { sets: 4 })))],
    [
      "got better since",
      () => {
        const better = workout("pull", TODAY, { [ROW]: [55, 10, 9, 8] });
        return store.write([{ kind: "workout", id: better.id, value: better }]);
      },
    ],
  ])("changes nothing when the routine %s since the review was read", async (_, since) => {
    await save([pull], still([ROW]));
    const { review } = services();
    const [item] = itemsOf(await review.read(TODAY));
    await since();
    const before = await all();
    await expect(review.take(item!)).rejects.toThrow();
    expect(await all()).toEqual(before);
  });

  it("takes a change after the routine got another name", async () => {
    await save([pull], still([ROW]));
    const { review, routines } = services();
    const [item] = itemsOf(await review.read(TODAY));
    await routines.save({ ...pull, name: "Back" });
    await review.take(item!);
    expect(await routines.list()).toMatchObject([
      { name: "Back", exercises: [{ restSeconds: 120 }] },
    ]);
  });

  it("keeps the fourth quiet after Done", async () => {
    await save([four], still([ROW, BENCH, SQUAT, PRESS]));
    const { review } = services();
    await review.close(keys(await review.read(TODAY)), TODAY);
    expect(await review.read(TODAY)).toBeNull();
  });

  it("stays quiet after Done, also about what comes free later that week", async () => {
    const other = routineOf("arms", lift(BENCH));
    await save([pull, other], [...still([ROW]), ...still([BENCH], WEEKS, "arms")]);
    const { review, routines } = services();
    await routines.keepDraft(other);
    await review.close(keys(await review.read(TODAY)), TODAY);
    await routines.dropDraft("arms");
    expect(await review.read(TODAY)).toBeNull();
  });

  it("offers no more sets after a hard workout since Sunday", async () => {
    const long = routineOf("pull", lift(ROW, { restSeconds: 120 }));
    const hard = workout("pull", "2026-12-22", { [ROW]: ROWS[3]! }, "hard");
    await save([long], [...still([ROW]), hard]);
    expect(itemsOf(await read("2026-12-25"))[0]?.offer.kind).toBe("swap");
  });

  it("keeps an edit that was saved since, at Undo", async () => {
    await save([pull], still([ROW]));
    const { review, routines } = services();
    const taken = await review.take(itemsOf(await review.read(TODAY))[0]!);
    const [saved] = await routines.list();
    await routines.save({ ...saved!, name: "Back" });
    await taken.undo();
    expect(await routines.list()).toMatchObject([
      { name: "Back", exercises: [{ restSeconds: 90 }] },
    ]);
  });

  it("keeps unsaved changes that came since, also at Undo", async () => {
    await save([pull], still([ROW]));
    const { review, routines } = services();
    const [item] = itemsOf(await review.read(TODAY));
    const taken = await review.take(item!);
    const [saved] = await routines.list();
    await routines.keepDraft({ ...saved!, name: "Back" });
    await taken.undo();
    expect(await routines.drafts()).toMatchObject([
      { name: "Back", exercises: [{ restSeconds: 90 }] },
    ]);
    expect((await routines.list())[0]).toMatchObject({
      name: "Pull",
      exercises: [{ restSeconds: 90 }],
    });
  });

  it("never makes a weight heavier than before, also with one set more", async () => {
    const long = routineOf("pull", lift(ROW, { restSeconds: 120 }));
    await save([long], still([ROW]));
    const { review, workouts, routines } = services();
    const most = async () => {
      const [now] = await routines.list();
      const view = await workouts.prepare(now!, TODAY, []);
      return Math.max(...view.targets[ROW]!.sets.map(({ kg }) => kg));
    };
    const before = await most();
    const [item] = itemsOf(await review.read(TODAY));
    expect(item?.offer).toEqual({ kind: "sets", sets: 4 });
    await review.take(item!);
    expect(await most()).toBeLessThanOrEqual(before);
  });

  it("does not give a swap twice, also not in a later week", async () => {
    const hard = { restSeconds: 120, sets: 5 };
    const both = routineOf("pull", lift(CURL, hard), lift("dumbbell-hammer-curl", hard));
    await save([both], still([CURL, "dumbbell-hammer-curl"]));
    const { review } = services();
    const [first, second] = itemsOf(await review.read(TODAY));
    expect(first?.offer.kind).toBe("swap");
    expect(second?.offer).not.toEqual(first?.offer);
    const to = first!.offer.kind === "swap" ? first!.offer.to : "";
    await review.take(first!);
    // The person takes the new one out again
    await services().routines.save(routineOf("pull", lift("dumbbell-hammer-curl", hard)));
    const [later] = itemsOf(await read(NEXT_MONDAY));
    expect(later?.offer).not.toEqual({ kind: "swap", to });
  });

  it("is quiet after Done until Monday, and then still about the same exercise", async () => {
    await save([pull], still([ROW]));
    const { review } = services();
    await review.close(keys(await review.read(TODAY)), TODAY);
    expect(await review.read(TODAY)).toBeNull();
    expect(await read("2026-12-27")).toBeNull();
    const later = ["2026-12-24", "2026-12-25", "2026-12-26"];
    await store.write(
      still([ROW], later).map((value) => ({ kind: "workout", id: value.id, value })),
    );
    expect(await read(NEXT_MONDAY)).toBeNull();
    // A week later, three new ones are not enough
    expect(await read("2027-01-04")).toBeNull();
    const fourth = workout("pull", "2026-12-27", { [ROW]: ROWS[3]! });
    await store.write([{ kind: "workout", id: fourth.id, value: fourth }]);
    expect(keys(await read("2027-01-04"))).toEqual([ROW]);
  });
});

const push = routineOf("push", lift(PRESS));
const pullDay = routineOf("pull", lift(PULLDOWN), lift(ROW), lift(CURL), lift("cable-face-pull"));
const legs = routineOf("legs", lift(SQUAT), lift(LEG_PRESS), lift("barbell-romanian-deadlift"));
const THREE = [push, pullDay, legs];

/** The pulldown in one hard workout, the squat and the leg press in another. */
const downs = [
  workout("pull", "2026-12-08", { [PULLDOWN]: [55, 10, 10, 9] }),
  workout("legs", "2026-12-10", { [SQUAT]: [80, 8, 8, 7], [LEG_PRESS]: [140, 12, 12, 11] }),
  workout("pull", "2026-12-15", { [PULLDOWN]: [55, 9, 8, 8] }, "hard"),
  workout("legs", "2026-12-17", { [SQUAT]: [80, 7, 6, 5], [LEG_PRESS]: [140, 11, 10, 9] }, "hard"),
];

/** Lets the given routine be the next one. */
const nextIs = (id: string) => services().plan.chooseToday({ date: TODAY, routineId: id });

const PULL_LIGHTER = { kind: "lighter", routineId: "pull", name: "Pull", sets: 8, of: 12 };
const LEGS_LIGHTER = { kind: "lighter", routineId: "legs", name: "Legs", sets: 6, of: 9 };

describe("which workout gets lighter", () => {
  it.each([
    ["push", PULL_LIGHTER],
    ["pull", PULL_LIGHTER],
    ["legs", LEGS_LIGHTER],
  ])("with %s next", async (next, expected) => {
    await save(THREE, downs);
    await nextIs(next);
    expect(await read()).toMatchObject({ ...expected, down: { workouts: 2 } });
  });

  it("goes by the order of the plan", async () => {
    await save(THREE, downs, { order: ["push", "legs", "pull"] });
    await nextIs("push");
    expect(await read()).toMatchObject(LEGS_LIGHTER);
  });

  it("goes by the day on fixed days", async () => {
    // Thursday for Legs, Friday for Pull, and today is a Wednesday
    await save(THREE, downs, { mode: "fixed", weekday: { push: 1, legs: 4, pull: 5 } });
    expect(await read()).toMatchObject(LEGS_LIGHTER);
  });

  it("starts without a choice that is not in the plan", async () => {
    await save(THREE, downs, { order: ["push", "legs"] });
    await nextIs("pull");
    expect(await read()).toMatchObject(LEGS_LIGHTER);
  });

  it("is never lighter with only Push in the plan", async () => {
    await save(THREE, downs, { order: ["push"] });
    expect((await read())?.kind).not.toBe("lighter");
  });

  it("counts what a pain only makes lighter", async () => {
    await save(THREE, downs);
    await nextIs("pull");
    await services().body.mark(["rear-delts"], "hurt", {
      day: TODAY,
      at: `${TODAY}T08:00:00.000Z`,
    });
    expect(await read()).toMatchObject({ kind: "lighter", routineId: "pull", sets: 8, of: 12 });
  });

  it("stays with a workout where a pain only makes lighter what went down", async () => {
    await save(THREE, downs);
    await nextIs("pull");
    await services().body.mark(["lats"], "hurt", { day: TODAY, at: `${TODAY}T08:00:00.000Z` });
    expect(await read()).toMatchObject({ kind: "lighter", routineId: "pull" });
  });

  it("is gone when a better workout came since Sunday", async () => {
    await save(THREE, [...downs, workout("pull", "2026-12-22", { [PULLDOWN]: [55, 10, 10, 10] })]);
    expect((await read())?.kind).not.toBe("lighter");
  });
});

describe("a lighter workout", () => {
  async function made() {
    await save(THREE, downs);
    await nextIs("pull");
    const { review } = services();
    const found = await review.read(TODAY);
    if (found?.kind !== "lighter") throw new Error("not lighter");
    const before = await store.list("routine");
    const taken = await review.makeLighter(found);
    return { review, found, before, taken };
  }

  it("waits, changes no routine and is the whole review", async () => {
    const { review, before } = await made();
    expect(await review.lighter()).toEqual({
      routineId: "pull",
      name: "Pull",
      sets: 8,
      of: 12,
    });
    expect(await store.list("routine")).toEqual(before);
    expect(await review.read(TODAY)).toBeNull();
  });

  it("is the whole review, also with another exercise that stands still", async () => {
    await save(THREE, [...downs, ...still([PRESS], WEEKS, "push")]);
    const { review } = services();
    const found = await review.read(TODAY);
    if (found?.kind !== "lighter") throw new Error("not lighter");
    await review.makeLighter(found);
    expect(await review.read(TODAY)).toBeNull();
  });

  it("is over with the next finished workout of its routine", async () => {
    const { review } = await made();
    const other = workout("push", "2026-12-24", { [PRESS]: [30, 8] });
    await store.write([{ kind: "workout", id: other.id, value: other }]);
    expect(await review.lighter()).not.toBeNull();
    const done = workout("pull", "2026-12-24", { [PULLDOWN]: [55, 8, 8] });
    await store.write([{ kind: "workout", id: done.id, value: done }]);
    expect(await review.lighter()).toBeNull();
  });

  it("is taken back by Undo, also after a second tap", async () => {
    const { review, found, taken } = await made();
    const second = await review.makeLighter(found);
    await second.undo();
    await taken.undo();
    expect(await review.lighter()).toBeNull();
    expect(await review.read(TODAY)).toMatchObject(PULL_LIGHTER);
  });

  it("is dropped without its Undo, and then the review offers it again", async () => {
    await made();
    // Another start of the app, which has no Undo of the tap
    const { review } = services();
    await review.dropLighter();
    expect(await review.lighter()).toBeNull();
    expect(await review.read(TODAY)).toMatchObject(PULL_LIGHTER);
  });

  it("stays closed when it is dropped after Done", async () => {
    const { review } = await made();
    await review.close(["lighter"], TODAY);
    await review.dropLighter();
    expect(await review.lighter()).toBeNull();
    expect(await review.read(TODAY)).toBeNull();
  });

  it("keeps the answer of Done when it is dropped in the next week", async () => {
    const { review } = await made();
    await review.close(["lighter"], TODAY);
    const later = services(NEXT_MONDAY).review;
    await later.dropLighter();
    expect(await later.read(NEXT_MONDAY)).toBeNull();
  });

  it("is null with a line in the log when it can't be read", async () => {
    const { review } = await made();
    store.workoutsSince = () => Promise.reject(new Error("broken"));
    expect(await review.lighter()).toBeNull();
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("review"), "ERROR");
  });

  it("is gone when its routine is deleted or has no set to lose", async () => {
    const { review } = await made();
    await services().routines.save(routineOf("pull", lift(PULLDOWN, { sets: 2 })));
    expect(await review.lighter()).toBeNull();
    await services().routines.remove("pull");
    expect(await review.lighter()).toBeNull();
  });
});

describe("a workout with fewer sets", () => {
  const AT = `${TODAY}T12:00:00.000Z`;
  const clock = (at: string) => jest.setSystemTime(new Date(at));

  beforeEach(() => {
    jest.useFakeTimers({ advanceTimers: true });
    clock(`${TODAY}T13:00:00.000Z`);
  });
  afterEach(() => jest.useRealTimers());

  async function made() {
    await save(THREE, downs);
    await nextIs("pull");
    const { review, workouts } = services();
    const found = await review.read(TODAY);
    if (found?.kind !== "lighter") throw new Error("not lighter");
    const taken = await review.makeLighter(found);
    return { review, workouts, taken };
  }

  type Workouts = ReturnType<typeof services>["workouts"];
  const setsOf = (workouts: Workouts) =>
    workouts.running()!.session.exercises.map(({ sets }) => sets.length);

  async function tickAll(workouts: Workouts) {
    await workouts.change((r) => ({
      ...r,
      session: {
        ...r.session,
        exercises: r.session.exercises.map((e) => ({
          ...e,
          sets: e.sets.map((set) => ({ ...set, completedAt: new Date().toISOString() })),
        })),
      },
    }));
  }

  async function finish(workouts: Workouts, feel: WorkoutRecord["feel"] = "ok") {
    await tickAll(workouts);
    await workouts.finish({ feel, hurt: null, repeat: [] }, TODAY);
  }

  const targetOf = async (workouts: Workouts, key: string) =>
    (await workouts.prepare(pullDay, TODAY, [])).targets[key]!.sets;

  it("leaves the other routines as they are", async () => {
    const { workouts } = await made();
    await workouts.start(push, TODAY, []);
    expect(setsOf(workouts)).toEqual([3]);
  });

  it("starts with 4 x 2, once, and keeps the planned sets and the targets", async () => {
    const { review, workouts } = await made();
    const before = await targetOf(workouts, PULLDOWN);
    await workouts.start(pullDay, TODAY, []);
    expect(setsOf(workouts)).toEqual([2, 2, 2, 2]);
    expect(workouts.running()!.planned[PULLDOWN]).toBe(3);
    expect(workouts.running()!.day.targets[PULLDOWN]!.sets).toEqual(before.slice(0, 2));
    clock(`${TODAY}T14:00:00.000Z`);
    await finish(workouts);
    expect(await review.lighter()).toBeNull();
    expect(await targetOf(workouts, PULLDOWN)).toEqual(before);
    await workouts.start(pullDay, TODAY, []);
    expect(setsOf(workouts)).toEqual([3, 3, 3, 3]);
  });

  it("is not used up by one that is thrown away", async () => {
    const { review, workouts } = await made();
    await workouts.start(pullDay, TODAY, []);
    await workouts.discard();
    expect(await review.lighter()).not.toBeNull();
    await workouts.start(pullDay, TODAY, []);
    expect(setsOf(workouts)).toEqual([2, 2, 2, 2]);
  });

  it("has all its sets after Undo", async () => {
    const { workouts, taken } = await made();
    await taken.undo();
    await workouts.start(pullDay, TODAY, []);
    expect(setsOf(workouts)).toEqual([3, 3, 3, 3]);
  });

  it("keeps what a pain only makes lighter", async () => {
    const { workouts } = await made();
    await services().body.mark(["rear-delts"], "hurt", { day: TODAY, at: AT });
    await workouts.start(pullDay, TODAY, []);
    expect(setsOf(workouts)).toEqual([2, 2, 2, 2]);
  });

  it("is not used up by one that already ran with all its sets", async () => {
    await save(THREE, downs);
    await nextIs("pull");
    clock(`${TODAY}T11:00:00.000Z`);
    const { review, workouts } = services();
    await workouts.start(pullDay, TODAY, []);
    const found = await review.read(TODAY);
    if (found?.kind !== "lighter") throw new Error("not lighter");
    await review.makeLighter(found);
    clock(`${TODAY}T13:00:00.000Z`);
    await finish(workouts);
    expect(await review.lighter()).not.toBeNull();
    await workouts.start(pullDay, TODAY, []);
    expect(setsOf(workouts)).toEqual([2, 2, 2, 2]);
  });

  it("never asks for more weight after one that was hard", async () => {
    const { workouts } = await made();
    const before = await targetOf(workouts, PULLDOWN);
    await workouts.start(pullDay, TODAY, []);
    clock(`${TODAY}T14:00:00.000Z`);
    await finish(workouts, "hard");
    const after = await targetOf(workouts, PULLDOWN);
    expect(after).toHaveLength(3);
    after.forEach(({ kg }, i) => expect(kg).toBeLessThanOrEqual(before[i]!.kg));
  });

  const later = async (workouts: Workouts) =>
    (await workouts.prepare(pullDay, NEXT_MONDAY, [])).targets[PULLDOWN]!;
  async function lighterWorkout(ticked: (index: number) => boolean, kg = 0, repeat: string[] = []) {
    const all = await made();
    const { workouts } = all;
    const before = await targetOf(workouts, PULLDOWN);
    await workouts.start(pullDay, TODAY, []);
    await workouts.change((r) => ({
      ...r,
      session: {
        ...r.session,
        exercises: r.session.exercises.map((e) => ({
          ...e,
          sets: e.sets.map((set, i) =>
            ticked(i) ? { ...set, kg: set.kg + kg, completedAt: new Date().toISOString() } : set,
          ),
        })),
      },
    }));
    clock(`${TODAY}T14:00:00.000Z`);
    await workouts.finish({ feel: "ok", hurt: null, repeat }, TODAY);
    return { ...all, before };
  }

  it("says that the target stays, and not that a set was missed", async () => {
    const { workouts, before } = await lighterWorkout(() => true);
    const { sets, why } = await later(workouts);
    expect(sets).toEqual(before);
    expect(why).toMatch(/Your target stays/);
    expect(why).not.toMatch(/of \d sets/);
  });

  it("counts only the sets that were there when one was missed", async () => {
    const { workouts, before } = await lighterWorkout((i) => i === 0);
    const { sets, why } = await later(workouts);
    expect(why).toMatch(/You did 1 of 2 sets/);
    expect(sets).toEqual(before);
  });

  it("follows a weight that was lowered, as after any workout", async () => {
    const { workouts, before } = await lighterWorkout(() => true, -5);
    const after = (await later(workouts)).sets;
    expect(after).toHaveLength(3);
    after.forEach(({ kg }) => expect(kg).toBeLessThan(before[0]!.kg));
  });

  it("is a workout that went well when all sets that were there are done", async () => {
    await lighterWorkout(() => true);
    const { body } = services();
    expect((await body.read(TODAY)).workouts.at(-1)!.good).toBe(true);
  });

  it("doesn't count for the review, which compares all sets", async () => {
    await lighterWorkout(() => true);
    const all = await store.list<WorkoutRecord>("workout");
    const e = pullDay.sport === "lift" ? pullDay.exercises[0]! : null;
    const days = (rows: WorkoutRecord[]) => findOne(rows, e!, pullDay.id, {}, "2027-01-30", TODAY);
    const without = all.filter(({ startedAt }) => !startedAt.startsWith(TODAY));
    expect(days(all)).toEqual(days(without));
  });

  it("repeats the left out set as it was asked, not as the set before it", async () => {
    const { workouts } = await made();
    const full = (await workouts.prepare(pullDay, TODAY, [])).targets[PULLDOWN]!.sets;
    await workouts.start(pullDay, TODAY, []);
    await tickAll(workouts);
    await workouts.finish({ feel: "ok", hurt: null, repeat: [PULLDOWN] }, TODAY);
    const hold = await store.get<{ sets: unknown[] }>("hold", PULLDOWN);
    expect(hold!.sets).toHaveLength(3);
    const [, second, third] = full;
    expect(hold!.sets[2]).toEqual({ ...third!, reps: Math.min(third!.reps!, second!.reps!) });
  });

  it("waits with the left out set as it was asked, after a hard day on a sore muscle", () => {
    const of = (reps: number) => ({ kg: 40, reps, seconds: null });
    const sets = [of(10), of(10)];
    const day = {
      ...{ key: ROW, pain: null, program: false, planned: 2, left: 1, state: "sore" as const },
      ...{ asked: sets, full: [of(11), of(11), of(9)], date: TODAY, at: AT },
      ...{ good: false, hard: true, sets: sets.map((set) => ({ ...set, warmup: false })) },
    };
    expect(heldAgain([day], routineExercise(byId(ROW)!))?.sets).toEqual([of(10), of(10), of(9)]);
  });

  it("starts with all its sets and a line in the log when the review can't be read", async () => {
    const { workouts } = await made();
    const get = store.get.bind(store);
    store.get = ((kind: string, id: string) =>
      id === "review" ? Promise.reject(new Error("broken")) : get(kind as never, id)) as never;
    await workouts.start(pullDay, TODAY, []);
    expect(setsOf(workouts)).toEqual([3, 3, 3, 3]);
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("review"), "ERROR");
  });
});

describe("the routines from the next one on", () => {
  const plan: Plan = {
    ...{ start: "2026-11-01", order: ["a", "b", "a", "c"], daysPerWeek: 3 },
    ...{ mode: "in-order", weekday: {} },
  };

  it("has each once, from next on", () => {
    expect(fromNext(plan, "b")).toEqual(["b", "c", "a"]);
  });

  it("goes by day on fixed days", () => {
    const fixed: Plan = { ...plan, mode: "fixed", weekday: { a: 5, b: 1, c: 3 } };
    expect(fromNext(fixed, "c")).toEqual(["c", "a", "b"]);
  });
});

describe("after an import from Hevy", () => {
  const hevy = still([ROW]).map((w): WorkoutRecord => ({ ...w, from: "hevy" }));
  const here = (date: string) => workout("other", date, { [CURL]: [10, 10, 10, 10] });

  it("waits for a lift that is logged in the app", async () => {
    await save([pull], hevy);
    expect(await read()).toBeNull();
  });

  it("comes with one lift of the last 14 days", async () => {
    await save([pull], [...hevy, here("2026-12-09")]);
    expect(keys(await read())).toEqual([ROW]);
  });

  it("doesn't count an older one", async () => {
    await save([pull], [...hevy, here("2026-12-08")]);
    expect(await read()).toBeNull();
  });
});
