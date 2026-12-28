import type { Body, Injury } from "../src/core/body";
import { NO_BODY } from "../src/core/body";
import { byId, CATALOG } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { stateToday } from "../src/core/dayPlan";
import type { Found } from "../src/core/review";
import { change, offerFor } from "../src/core/reviewOffer";
import type { Offer } from "../src/core/reviewOffer";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import { oneSetLess } from "../src/core/shorten";

const ROW = "barbell-bent-over-row";
const RAISE = "dumbbell-lateral-raise";
const PUSH_UP = "push-up";
const DECLINE = "decline-push-up";
const ARCHER = "archer-push-up";
const CURL = "dumbbell-curl";
const SQUAT = "bodyweight-squat";
const GOBLET = "dumbbell-goblet-squat";
const TODAY = "2026-12-02";

const planned = (id: string, parts: Partial<RoutineExercise> = {}): RoutineExercise => ({
  ...routineExercise(byId(id)!),
  ...parts,
});
const routine = (exercises: RoutineExercise[], id = "pull"): Routine => ({
  ...{ id, name: "Pull", folder: null, sport: "lift" },
  exercises,
});
const exercisesOf = (r: Routine) => (r.sport === "lift" ? r.exercises : []);
const withExercises = (r: Routine, exercises: RoutineExercise[]): Routine =>
  routine(exercises, r.id);
const edit = (r: Routine, id: string, parts: Partial<RoutineExercise>) =>
  withExercises(
    r,
    exercisesOf(r).map((e) => (e.catalogId === id ? { ...e, ...parts } : e)),
  );
const remove = (r: Routine, id: string) =>
  withExercises(
    r,
    exercisesOf(r).filter((e) => e.catalogId !== id),
  );
const setsOf = (r: Routine) => exercisesOf(r).map((e) => [e.catalogId, e.sets]);

const still = (key: string, hard = false): Found => ({
  ...{ key, routineId: "pull", kind: "still", best: [], hard },
});
const easy = (key: string): Found => ({ key, routineId: "pull", kind: "easy", reps: 12 });

const leftShoulder: Injury = {
  ...{ id: "i", area: "shoulder", side: "left", cleared: null, to: null },
  from: { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" },
};
const HURT: Body = { ...NO_BODY, injuries: [leftShoulder] };
const BAD_BACK: Body = { ...NO_BODY, injuries: [{ ...leftShoulder, area: "back", side: null }] };
const marked = (muscle: Muscle, kind: "sore" | "hurt"): Body => ({
  ...NO_BODY,
  marks: [{ id: "m", muscle, kind, from: leftShoulder.from, to: null }],
});

const under = () => true;
const over = () => false;
const offer = (
  e: RoutineExercise,
  { hard = false, body = NO_BODY, goal = under, others = [] as Routine[] } = {},
) => offerFor(still(e.catalogId ?? e.ownId!, hard), [routine([e]), ...others], body, TODAY, goal);
const swapOf = (o: Offer | null) => (o?.kind === "swap" ? o.to : null);

describe("the offer for an exercise that stands still", () => {
  it("gives a compound lift 120 seconds of rest first", () => {
    expect(offer(planned(ROW, { restSeconds: 90 }))).toEqual({ kind: "rest", seconds: 120 });
    expect(offer(planned(ROW, { restSeconds: 119 }))).toEqual({ kind: "rest", seconds: 120 });
  });

  it("gives another exercise with 60 seconds 90, and with 75 a set", () => {
    expect(offer(planned(RAISE, { restSeconds: 60 }))).toEqual({ kind: "rest", seconds: 90 });
    expect(offer(planned(RAISE, { restSeconds: 75 }))).toEqual({ kind: "sets", sets: 4 });
  });

  it("gives one more set, up to 5", () => {
    expect(offer(planned(ROW, { restSeconds: 120 }))).toEqual({ kind: "sets", sets: 4 });
    expect(offer(planned(ROW, { sets: 4 }))).toEqual({ kind: "sets", sets: 5 });
  });

  it("leaves the rest in a superset", () => {
    const e = planned(ROW, { restSeconds: 90, supersetGroup: 1 });
    expect(offer(e)).toEqual({ kind: "sets", sets: 4 });
  });

  it.each([
    ["5 sets", planned(ROW, { sets: 5 }), {}],
    ["the goal is reached", planned(ROW), { goal: over }],
    ["a workout was too hard", planned(ROW), { hard: true }],
  ])("swaps with %s, for one that is in no routine", (_, e, options) => {
    const first = swapOf(offer(e, options));
    expect(byId(first!)).toMatchObject({ pattern: "horizontal-pull" });
    expect(byId(first!)!.metrics).toEqual(expect.arrayContaining(["weight", "reps"]));
    expect(first).not.toBe(ROW);
    const second = swapOf(offer(e, { ...options, others: [routine([planned(first!)], "other")] }));
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
  });

  it("never swaps to what the left shoulder leaves out or makes lighter", () => {
    const e = planned(CURL, { sets: 5 });
    const isFree = (id: string) => stateToday(routineExercise(byId(id)!), HURT, TODAY) === null;
    const free = CATALOG.filter((each) => each.pattern === null && isFree(each.id));
    const others = [
      routine(
        free.map((each) => planned(each.id)),
        "other",
      ),
    ];
    // The incline curl is in no routine, but it is lighter with this shoulder
    expect(isFree("dumbbell-incline-curl")).toBe(false);
    expect(offer(e, { body: HURT, others })).toBeNull();
    expect(isFree(swapOf(offer(e, { body: HURT }))!)).toBe(true);
  });

  it("swaps for the same kind, reps for reps", () => {
    const to = swapOf(offer(planned(SQUAT, { sets: 5 })));
    expect(routineExercise(byId(to!)!)).toMatchObject({ stepKg: 0, timed: false });
  });

  it("still offers a squat with an injured left shoulder", () => {
    expect(offer(planned(SQUAT), { body: HURT })).toEqual({ kind: "sets", sets: 4 });
  });

  it.each([
    ["a pain", marked("triceps", "hurt")],
    ["an injury", HURT],
  ])("offers nothing for an exercise that is held back by %s", (_, body) => {
    expect(offer(planned(PUSH_UP, { restSeconds: 60 }), { body })).toBeNull();
    expect(offer(planned(PUSH_UP), { body })).toBeNull();
  });

  it("offers as usual while a muscle is only sore", () => {
    const sore = marked("chest", "sore");
    expect(offer(planned(PUSH_UP, { restSeconds: 60 }), { body: sore })).toEqual({
      kind: "rest",
      seconds: 120,
    });
  });

  it("offers nothing for an exercise that the body leaves out", () => {
    expect(offer(planned(RAISE, { restSeconds: 60 }), { body: HURT })).toBeNull();
  });

  it("offers nothing when nothing fits", () => {
    const rows = CATALOG.filter((each) => each.pattern === "horizontal-pull");
    const others = [
      routine(
        rows.map((each) => planned(each.id)),
        "other",
      ),
    ];
    expect(offer(planned(ROW, { sets: 5 }), { others })).toBeNull();
  });

  it("swaps no own exercise", () => {
    const own = planned(ROW, { catalogId: null, ownId: "own", sets: 5 });
    expect(offer(own)).toBeNull();
    // It counts as not compound
    expect(offer({ ...own, restSeconds: 90, sets: 3 })).toEqual({ kind: "sets", sets: 4 });
  });

  it("never changes a lift of a program", () => {
    expect(offer(planned(ROW, { restSeconds: 90, program: { kind: "t1" } }))).toBeNull();
  });
});

describe("the offer for an exercise that got easy", () => {
  const harder = (e: RoutineExercise, body = NO_BODY, more: RoutineExercise[] = []) =>
    offerFor(easy(e.catalogId!), [routine([e, ...more])], body, TODAY, under);

  it("is the harder step", () => {
    expect(harder(planned(PUSH_UP))).toEqual({ kind: "harder", to: DECLINE });
    expect(harder(planned(DECLINE))).toEqual({ kind: "harder", to: ARCHER });
  });

  it("is nothing for push-ups with an injured left shoulder, and a squat keeps its step", () => {
    expect(harder(planned(PUSH_UP), HURT)).toBeNull();
    expect(harder(planned(SQUAT), HURT)).toEqual({ kind: "harder", to: GOBLET });
  });

  it("is nothing when the body makes only the harder step lighter", () => {
    expect(harder(planned(GOBLET))).toEqual({ kind: "harder", to: "barbell-back-squat" });
    expect(harder(planned(GOBLET), BAD_BACK)).toBeNull();
  });

  it("is nothing when the harder step is a lift of a program", () => {
    const more = [planned(DECLINE, { program: { kind: "t2" } })];
    expect(harder(planned(PUSH_UP), NO_BODY, more)).toBeNull();
  });
});

describe("the change", () => {
  const up: Offer = { kind: "harder", to: DECLINE };
  const start = routine([planned(PUSH_UP), planned(CURL)]);
  const first = change(start, PUSH_UP, up);
  const second = change(first.routine, PUSH_UP, up);
  const third = change(second.routine, PUSH_UP, up);

  it("moves one set to the harder step, until the exercise is gone", () => {
    expect(setsOf(first.routine)).toEqual([
      [DECLINE, 1],
      [PUSH_UP, 2],
      [CURL, 3],
    ]);
    expect(setsOf(second.routine)).toEqual([
      [DECLINE, 2],
      [PUSH_UP, 1],
      [CURL, 3],
    ]);
    expect(setsOf(third.routine)).toEqual([
      [DECLINE, 3],
      [CURL, 3],
    ]);
    expect(exercisesOf(first.routine)[0]).toEqual(planned(DECLINE, { sets: 1 }));
  });

  it("is taken back to the routine from before", () => {
    expect(third.undo(third.routine)).toEqual(second.routine);
    expect(second.undo(second.routine)).toEqual(first.routine);
    expect(first.undo(first.routine)).toEqual(start);
  });

  it.each([1, 3])("comes before the superset and is taken back, with %i sets", (sets) => {
    for (const pair of [
      [planned(PUSH_UP, { sets, supersetGroup: 1 }), planned(CURL, { supersetGroup: 1 })],
      [planned(CURL, { supersetGroup: 1 }), planned(PUSH_UP, { sets, supersetGroup: 1 })],
    ]) {
      const before = routine([planned(ROW), ...pair]);
      const done = change(before, PUSH_UP, up);
      expect(exercisesOf(done.routine)[1]!.catalogId).toBe(DECLINE);
      // A partner that is left alone is in no superset
      const curl = exercisesOf(done.routine).find((e) => e.catalogId === CURL)!;
      expect(curl.supersetGroup).toBe(sets === 1 ? null : 1);
      expect(done.undo(done.routine)).toEqual(before);
    }
  });

  it("is taken back when a harder step is after the exercise", () => {
    const before = routine([planned(PUSH_UP, { sets: 1 }), planned(CURL), planned(DECLINE)]);
    const done = change(before, PUSH_UP, up);
    expect(done.undo(done.routine)).toEqual(before);
  });

  it("is taken back and keeps an exercise that was added later", () => {
    const later = withExercises(first.routine, [...exercisesOf(first.routine), planned(ROW)]);
    expect(first.undo(later)).toEqual(withExercises(start, [...exercisesOf(start), planned(ROW)]));
  });

  it("keeps a name that changed", () => {
    expect(first.undo({ ...first.routine, name: "Mine" })).toEqual({ ...start, name: "Mine" });
  });

  it("keeps a number of sets that changed", () => {
    const own = edit(first.routine, PUSH_UP, { sets: 5 });
    expect(setsOf(first.undo(own))).toEqual([
      [PUSH_UP, 5],
      [CURL, 3],
    ]);
    const harder = edit(first.routine, DECLINE, { sets: 4 });
    expect(setsOf(first.undo(harder))).toEqual([
      [DECLINE, 4],
      [PUSH_UP, 3],
      [CURL, 3],
    ]);
  });

  it("never puts an exercise into the routine twice", () => {
    const to = "dumbbell-bent-over-row";
    const both = routine([planned(ROW), planned(to)]);
    expect(change(both, ROW, { kind: "swap", to }).routine).toEqual(both);
    const program = routine([planned(PUSH_UP), planned(DECLINE, { program: { kind: "t2" } })]);
    expect(change(program, PUSH_UP, up).routine).toEqual(program);
  });

  it("brings no deleted exercise back", () => {
    expect(setsOf(first.undo(remove(first.routine, PUSH_UP)))).toEqual([[CURL, 3]]);
    expect(setsOf(first.undo(remove(first.routine, DECLINE)))).toEqual([
      [PUSH_UP, 3],
      [CURL, 3],
    ]);
    expect(setsOf(first.undo(remove(first.routine, CURL)))).toEqual([[PUSH_UP, 3]]);
  });

  it.each<[string, Offer]>([
    ["rest", { kind: "rest", seconds: 150 }],
    ["sets", { kind: "sets", sets: 4 }],
    ["swap", { kind: "swap", to: "dumbbell-bent-over-row" }],
  ])("of the %s is taken back", (_, o) => {
    const before = routine([
      planned(ROW, { supersetGroup: 1 }),
      planned(CURL, { supersetGroup: 1 }),
    ]);
    const done = change(before, ROW, o);
    expect(done.routine).not.toEqual(before);
    expect(done.undo(done.routine)).toEqual(before);
    expect(done.undo({ ...done.routine, name: "Mine" })).toEqual({ ...before, name: "Mine" });
    expect(done.undo(withExercises(done.routine, []))).toEqual(withExercises(before, []));
  });

  it("keeps a rest or sets that changed later", () => {
    const before = routine([planned(ROW, { restSeconds: 90 })]);
    const rest = change(before, ROW, { kind: "rest", seconds: 120 });
    const longer = edit(rest.routine, ROW, { restSeconds: 180 });
    expect(rest.undo(longer)).toEqual(longer);
    const more = change(before, ROW, { kind: "sets", sets: 4 });
    const edited = edit(more.routine, ROW, { sets: 2 });
    expect(more.undo(edited)).toEqual(edited);
  });

  it("of a swap keeps the sets, range, rest, superset and place", () => {
    const own = { sets: 4, repsMin: 5, repsMax: 7, restSeconds: 200, supersetGroup: 1 };
    const before = routine([planned(CURL, { supersetGroup: 1 }), planned(ROW, own)]);
    const to = "dumbbell-bent-over-row";
    const done = change(before, ROW, { kind: "swap", to });
    expect(exercisesOf(done.routine)[1]).toEqual(planned(to, own));
    expect(exercisesOf(done.routine)[1]!.stepKg).toBe(2);
    const edited = edit(done.routine, to, { restSeconds: 60 });
    expect(exercisesOf(done.undo(edited))[1]).toEqual(planned(ROW, { ...own, restSeconds: 60 }));
  });
});

describe("oneSetLess", () => {
  it("takes a set from every exercise with more than 2", () => {
    const list = [planned(ROW), planned(CURL), planned(RAISE, { sets: 2 })];
    expect(oneSetLess(list).map((e) => e.sets)).toEqual([2, 2, 2]);
    expect(list.map((e) => e.sets)).toEqual([3, 3, 2]);
  });

  it("leaves a lift of a program", () => {
    const list = [planned(ROW, { sets: 5, program: { kind: "t1" } })];
    expect(oneSetLess(list)).toEqual(list);
  });
});
