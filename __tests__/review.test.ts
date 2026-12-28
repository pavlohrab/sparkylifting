import { byId } from "../src/catalog/types";
import { findOne, wentDown } from "../src/core/review";
import type { Found, Said } from "../src/core/review";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine, RoutineExercise } from "../src/core/routineTypes";
import type { LoggedSet } from "../src/core/targetTypes";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../src/core/workoutTypes";

const TODAY = "2026-12-27";
const ROW = "barbell-bent-over-row";
const PUSH_UP = "push-up";
const SQUAT = "barbell-back-squat";
const LEG_PRESS = "leg-press";
const PULLDOWN = "lat-pulldown";
const PAIN = { after: 1, bar: [] };

const sets = (kg: number, ...reps: number[]): DoneSet[] =>
  reps.map((count) => ({
    ...{ kg, reps: count, seconds: null, warmup: false, meters: null, setType: null },
    ...{ restSeconds: null, rir: null, rpe: null, startedAt: null, completedAt: null },
  }));
const inSeconds = (...seconds: number[]): DoneSet[] =>
  sets(0, ...seconds).map((set) => ({ ...set, reps: null, seconds: set.reps }));

const done = (key: string, did: DoneSet[], parts: Partial<DoneExercise> = {}): DoneExercise => {
  const asked = did.map(({ kg, reps, seconds }) => ({ kg, reps, seconds }));
  return {
    ...{ entryId: "entry", key, name: key, supersetGroup: null, pain: null, state: null },
    ...{ program: false, planned: 3, asked, full: asked, sets: did },
    ...parts,
  };
};

const workout = (
  date: string,
  routineId: string,
  exercises: DoneExercise[],
  parts: Partial<WorkoutRecord> = {},
): WorkoutRecord => ({
  ...{ id: `${date}-${routineId}`, date, name: routineId, sport: "lift", routineId },
  startedAt: `${date}T17:00:00.000Z`,
  finishedAt: `${date}T18:00:00.000Z`,
  ...{ feel: null, pain: false, exercises },
  ...parts,
});

const planned = (id: string, parts: Partial<RoutineExercise> = {}): RoutineExercise => ({
  ...routineExercise(byId(id)!),
  ...parts,
});

const WEEKS = ["2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23"];
/** A workout each week with only this exercise, the last one on 23 December. */
const weekly = (key: string, ...all: DoneSet[][]): WorkoutRecord[] =>
  all.map((did, index) => workout(WEEKS.slice(-all.length)[index]!, "pull", [done(key, did)]));

const STILL = weekly(
  ROW,
  sets(50, 10, 9, 8),
  sets(50, 10, 9, 7),
  sets(50, 10, 8, 8),
  sets(50, 10, 9, 8),
);

/** The row with one of its workouts changed. */
const withOne = (
  index: number,
  exercise: Partial<DoneExercise>,
  parts: Partial<WorkoutRecord> = {},
): WorkoutRecord[] =>
  STILL.map((w, at) =>
    at === index ? { ...w, exercises: [{ ...w.exercises[0]!, ...exercise }], ...parts } : w,
  );
const withLast = (did: DoneSet[]) => [
  ...STILL.slice(0, 3),
  workout(WEEKS[3]!, "pull", [done(ROW, did)]),
];
const hardOn = (...indexes: number[]): WorkoutRecord[] =>
  STILL.map((w, at) => (indexes.includes(at) ? { ...w, feel: "hard" } : w));

const find = (
  all: WorkoutRecord[],
  e: RoutineExercise = planned(ROW),
  { said = {}, today = TODAY }: { said?: Said; today?: string } = {},
): Found | null => findOne(all, e, "pull", said, today, today);
const kind = (...args: Parameters<typeof find>) => find(...args)?.kind ?? null;
const said = (all: LoggedSet[]) => all.map(({ kg, reps }) => [kg, reps]);

describe("an exercise that stands still", () => {
  // Every null below differs from this row in one thing, so it can't be null for another reason
  beforeEach(() => expect(kind(STILL)).toBe("still"));

  it("gives the best sets that the last 3 workouts didn't go past", () => {
    const found = find(STILL);
    expect(found).toMatchObject({ key: ROW, routineId: "pull", kind: "still", hard: false });
    expect(found?.kind === "still" && said(found.best)).toEqual([
      [50, 10],
      [50, 9],
      [50, 8],
    ]);
  });

  it("needs one workout before the last 3", () => {
    expect(kind(STILL.slice(0, 3))).toBeNull();
  });

  it.each([
    ["more reps", sets(50, 10, 10, 8)],
    ["more weight", sets(52.5, 7, 6, 6)],
    ["more weight in one set", [...sets(50, 10, 9), ...sets(52.5, 6)]],
  ])("is over with %s", (_, did) => {
    expect(kind(withLast(did))).toBeNull();
  });

  it("starts again after a lower weight and after another number of sets", () => {
    expect(kind(withOne(0, { sets: sets(52.5, 10, 9, 8) }))).toBeNull();
    expect(kind(withOne(0, { sets: sets(50, 10, 9, 8, 7) }))).toBeNull();
  });

  const lighter = [{ kg: 45, reps: 10, seconds: null }];
  it.each<[string, Partial<DoneExercise>, Partial<WorkoutRecord>]>([
    ["unfinished", { sets: sets(50, 10, 9) }, {}],
    ["on a sore muscle", { state: "sore" }, {}],
    ["on a tired muscle", { state: "tired" }, {}],
    ["made lighter", { asked: lighter }, {}],
    ["with a pain in the exercise", { pain: PAIN }, {}],
    ["with a pain somewhere", {}, { pain: true }],
    ["on a muscle that hurts", { state: "hurt" }, {}],
    ["held back by an injury", { state: "injury" }, {}],
    ["the first time back", { state: "back" }, {}],
    ["with a weight that nobody noted", { sets: sets(0, 10, 9, 8) }, {}],
  ])("doesn't count a workout %s", (_, exercise, parts) => {
    for (const index of [0, 1, 2, 3]) expect(kind(withOne(index, exercise, parts))).toBeNull();
  });

  it("doesn't count a workout with a pain in another exercise", () => {
    const hurt = done(PULLDOWN, sets(55, 10), { pain: PAIN });
    const all = STILL.map((w, at) => (at === 1 ? { ...w, exercises: [...w.exercises, hurt] } : w));
    expect(kind(all)).toBeNull();
  });

  it.each([
    ["2026-11-18", null],
    ["2026-11-19", "still"],
  ])("with the first workout on %s, and the next on 9 December, is %s", (date, expected) => {
    expect(kind([{ ...STILL[0]!, date }, ...STILL.slice(1)])).toBe(expected);
  });

  it("needs a workout in the last 14 days", () => {
    expect(kind(STILL, planned(ROW), { today: "2027-01-06" })).toBe("still");
    expect(kind(STILL, planned(ROW), { today: "2027-01-07" })).toBeNull();
  });

  it("is silent when the last two were too hard, and says when one of the 3 was", () => {
    expect(find(hardOn(2, 3))).toBeNull();
    expect(find(hardOn(3))).toMatchObject({ kind: "still", hard: true });
    expect(find(hardOn(0))).toMatchObject({ kind: "still", hard: false });
  });

  it("counts from the day after the last answer", () => {
    expect(kind(STILL, planned(ROW), { said: { [ROW]: "2026-12-01" } })).toBe("still");
    expect(kind(STILL, planned(ROW), { said: { [ROW]: WEEKS[1]! } })).toBeNull();
  });

  it("looks at no workout after `until`", () => {
    expect(findOne(STILL, planned(ROW), "pull", {}, "2026-12-22", TODAY)).toBeNull();
  });

  it("counts each routine for itself", () => {
    const other = STILL.map((w) => ({ ...w, id: `${w.id}-2`, routineId: "upper" }));
    const better = workout("2026-12-24", "upper", [done(ROW, sets(60, 10, 9, 8))]);
    expect(kind([...STILL, better])).toBe("still");
    expect(kind([...STILL.slice(1), ...other.slice(0, 1)])).toBeNull();
    expect(findOne(other, planned(ROW), "upper", {}, TODAY, TODAY)?.routineId).toBe("upper");
  });

  it("is silent in GZCLP", () => {
    expect(kind(STILL, planned(ROW, { program: { kind: "t1" } }))).toBeNull();
  });

  it("is silent when the exercise hurt the last time", () => {
    const hurt = workout("2026-12-26", "pull", [done(ROW, sets(50, 10), { pain: PAIN })]);
    expect(kind([...STILL, hurt])).toBeNull();
    expect(kind([...STILL, { ...hurt, routineId: "upper" }])).toBeNull();
  });
});

it("takes less help on an assisted machine as better", () => {
  const e = planned("assisted-pull-up");
  const help = (last: number) =>
    weekly("assisted-pull-up", ...[25, 25, 25, last].map((kg) => sets(kg, 8, 8, 8)));
  expect(kind(help(25), e)).toBe("still");
  expect(kind(help(20), e)).toBeNull();
});

it("compares the seconds of a timed exercise", () => {
  const plank = (last: number) =>
    weekly("plank", ...[40, 40, 40, last].map((seconds) => inSeconds(seconds, 40, 40)));
  expect(kind(plank(40), planned("plank"))).toBe("still");
  expect(kind(plank(45), planned("plank"))).toBeNull();
});

describe("a bodyweight exercise that got easy", () => {
  const range = { repsMin: 8, repsMax: 20 };
  const e = planned(PUSH_UP, range);
  const TOP = sets(0, 20, 20, 20);
  const twice = weekly(PUSH_UP, TOP, TOP);
  beforeEach(() =>
    expect(find(twice, e)).toEqual({ key: PUSH_UP, routineId: "pull", kind: "easy", reps: 20 }),
  );

  it("needs two workouts with every set at the top", () => {
    expect(kind(twice.slice(1), e)).toBeNull();
    expect(kind(weekly(PUSH_UP, sets(0, 20, 20, 19), TOP), e)).toBeNull();
  });

  it("is only for reps, so a timed exercise at the top of its range twice is silent", () => {
    const top = inSeconds(60, 60, 60);
    expect(kind(weekly("plank", top, top), planned("plank"))).toBeNull();
    // A plank has no harder step, and this one has
    const timed = { ...range, timed: true };
    const held = inSeconds(20, 20, 20);
    expect(kind(weekly(PUSH_UP, held, held), planned(PUSH_UP, timed))).toBeNull();
  });

  it("is silent when the second one was too hard", () => {
    expect(kind([twice[0]!, { ...twice[1]!, feel: "hard" }], e)).toBeNull();
  });

  it("is silent after a pain", () => {
    const [first, second] = twice as [WorkoutRecord, WorkoutRecord];
    const hurt = { ...second, exercises: [done(PUSH_UP, TOP, { pain: PAIN })] };
    const held = { ...second, exercises: [done(PUSH_UP, TOP, { state: "injury" })] };
    const later = {
      ...hurt,
      id: "later",
      date: "2026-12-26",
      startedAt: "2026-12-26T17:00:00.000Z",
    };
    expect(kind([first, hurt], e)).toBeNull();
    expect(kind([first, held], e)).toBeNull();
    expect(kind([first, { ...second, pain: true }], e)).toBeNull();
    expect(kind([...twice, later], e)).toBeNull();
  });

  it.each(["injury", "back"] as const)("is silent when the last time was with %s", (state) => {
    const held = done(PUSH_UP, TOP, { state });
    expect(kind([...twice, workout("2026-12-26", "upper", [held])], e)).toBeNull();
  });

  describe("and then something hurt", () => {
    const on = (day: number, exercise: Partial<DoneExercise>, parts: Partial<WorkoutRecord> = {}) =>
      workout(`2026-12-${day}`, "pull", [done(PUSH_UP, TOP, exercise)], parts);
    const row = done(ROW, sets(50, 10), { pain: PAIN });

    it.each<[string, WorkoutRecord]>([
      ["no exercise was named", on(24, {}, { pain: true })],
      ["it was another exercise", { ...on(24, {}), exercises: [...on(24, {}).exercises, row] }],
    ])("is silent when %s", (_, hurt) => {
      expect(kind([...twice, hurt], e)).toBeNull();
    });

    it("counts only the workouts after the pain", () => {
      const hurt = on(24, { pain: PAIN });
      const lighter = on(25, { asked: [{ kg: 0, reps: 17, seconds: null }] });
      expect(kind([...twice, hurt, lighter], e)).toBeNull();
      expect(kind([...twice, hurt, on(25, {})], e)).toBeNull();
      expect(kind([...twice, hurt, on(25, {}), on(26, {})], e)).toBe("easy");
    });
  });

  it("says nothing at the last step of a ladder, and it doesn't stand still there", () => {
    const last = "single-arm-push-up";
    expect(kind(weekly(last, TOP, TOP, TOP, TOP), planned(last, range))).toBeNull();
    const below = sets(0, 19, 19, 19);
    expect(kind(weekly(last, below, below, below, below), planned(last, range))).toBe("still");
  });
});

describe("several lifts that went down", () => {
  const routine = (id: string, ...exercises: RoutineExercise[]): Routine => ({
    ...{ id, name: id, folder: null, sport: "lift" },
    exercises,
  });
  const LEGS = routine("legs", planned(SQUAT), planned(LEG_PRESS));
  const PULL = routine("pull", planned(PULLDOWN));
  const squat = [done(SQUAT, sets(80, 8, 8, 7)), done(SQUAT, sets(80, 7, 6, 5))] as const;
  const press = [
    done(LEG_PRESS, sets(140, 12, 12, 11)),
    done(LEG_PRESS, sets(140, 11, 10, 9)),
  ] as const;
  const pulldown = [
    done(PULLDOWN, sets(55, 10, 10, 9)),
    done(PULLDOWN, sets(55, 9, 8, 8)),
  ] as const;

  const legs = [
    workout("2026-12-14", "legs", [squat[0], press[0]]),
    workout("2026-12-21", "legs", [squat[1], press[1]], { feel: "hard" }),
  ];
  const pullBefore = workout("2026-12-16", "pull", [pulldown[0]]);
  const pullAfter = workout("2026-12-23", "pull", [pulldown[1]], { feel: "hard" });
  const all = [...legs, pullBefore, pullAfter];
  const down = (workouts: WorkoutRecord[], answers: Said = {}, today = TODAY) =>
    wentDown(workouts, [LEGS, PULL], answers, today, today);

  beforeEach(() => expect(down(all)).not.toBeNull());

  it("finds 3 lifts in 2 workouts, with the sets before and after", () => {
    const found = down(all)!;
    expect(found.workouts).toBe(2);
    expect(found.lifts.map(({ key }) => key)).toEqual([SQUAT, LEG_PRESS, PULLDOWN]);
    expect(said(found.lifts[0]!.before).map(([, reps]) => reps)).toEqual([8, 8, 7]);
    expect(said(found.lifts[0]!.after).map(([, reps]) => reps)).toEqual([7, 6, 5]);
  });

  it("is silent with 2 lifts, and with 3 in one workout", () => {
    expect(down(legs)).toBeNull();
    const one = [
      workout("2026-12-14", "legs", [squat[0], press[0], pulldown[0]]),
      workout("2026-12-21", "legs", [squat[1], press[1], pulldown[1]], { feel: "hard" }),
    ];
    const three = routine("legs", planned(SQUAT), planned(LEG_PRESS), planned(PULLDOWN));
    expect(wentDown(one, [three], {}, TODAY, TODAY)).toBeNull();
  });

  it("counts a lift only when it was too hard for the first time", () => {
    expect(down([...legs, pullBefore, { ...pullAfter, feel: "ok" }])).toBeNull();
    expect(down([...legs, { ...pullBefore, feel: "hard" }, pullAfter])).toBeNull();
  });

  it("counts a lift only with as many sets", () => {
    const four = workout("2026-12-16", "pull", [done(PULLDOWN, sets(55, 10, 10, 9, 9))]);
    expect(down([...legs, four, pullAfter])).toBeNull();
  });

  it.each<[string, Partial<DoneExercise>, Partial<WorkoutRecord>]>([
    ["a pain in the exercise", { pain: PAIN }, {}],
    ["a pain somewhere", {}, { pain: true }],
    ["an injury", { state: "injury" }, {}],
  ])("doesn't count a workout with %s", (_, exercise, parts) => {
    const hurt = { ...pullAfter, exercises: [{ ...pulldown[1], ...exercise }], ...parts };
    expect(down([...legs, pullBefore, hurt])).toBeNull();
  });

  it("is silent after an answer, after 14 days and in a program", () => {
    expect(down(all, { lighter: "2026-12-16" })).toBeNull();
    expect(down(all, {}, "2027-01-05")).toBeNull();
    const program = routine("pull", planned(PULLDOWN, { program: { kind: "t3" } }));
    expect(wentDown(all, [LEGS, program], {}, TODAY, TODAY)).toBeNull();
  });

  it("names a lift once when two routines have it", () => {
    const twin = { ...pullBefore, id: "a", routineId: "upper" };
    const twinAfter = { ...pullAfter, id: "b", routineId: "upper" };
    const upper = routine("upper", planned(PULLDOWN));
    const found = wentDown([...all, twin, twinAfter], [LEGS, PULL, upper], {}, TODAY, TODAY);
    expect(found?.lifts).toHaveLength(3);
  });
});
