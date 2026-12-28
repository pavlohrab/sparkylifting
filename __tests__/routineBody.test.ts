import { byId } from "../src/catalog/types";
import { type ProgramStart, startState } from "../src/core/programs";
import {
  type ProgramLift,
  type Routine,
  type RoutineExercise,
  routineExercise,
} from "../src/core/routineTypes";
import { fromPreset, routineIdIn, toPreset } from "../src/sync/routineBody";
import {
  type WorkoutPreset,
  type WorkoutPresetCreatePayload,
  workoutPresetCreateRequestSchema,
  workoutPresetSchema,
} from "../src/sync/serverTypes";

const ID = "3b0c1f0e-6a55-4c8e-9f3e-0d8f5f2b7a11";
const MARK = `SparkyLifting ${ID}`;
const FROM = "2026-12-27T18:00:00.000Z";
const BENCH = "barbell-bench-press";
const SQUAT = "barbell-back-squat";
const MACHINE = "5f0c7a52-9f0e-4b53-8d1c-2f8f4f1f6c01";

const serverIdOf = (key: string) => `server-${key}`;
const exerciseOf = (serverId: string): RoutineExercise => {
  const exercise = byId(serverId.replace("server-", ""));
  if (!exercise) throw new Error(`No exercise ${serverId}`);
  return routineExercise(exercise);
};
const lift = (key: string, part: Partial<RoutineExercise> = {}): RoutineExercise => ({
  ...exerciseOf(serverIdOf(key)),
  ...part,
});
const routineOf = (...exercises: RoutineExercise[]): Routine => ({
  id: ID,
  name: "Monday",
  folder: null,
  sport: "lift",
  exercises,
});

/** Every body has to be one that the server takes. */
function send(
  exercises: RoutineExercise[],
  original: WorkoutPreset | null = null,
  starts: Record<string, ProgramStart> = {},
): WorkoutPresetCreatePayload {
  const body = toPreset({ routine: routineOf(...exercises), starts }, serverIdOf, original);
  expect(workoutPresetCreateRequestSchema.parse(body)).toEqual(body);
  return body;
}
const sendOne = (exercise: RoutineExercise, original: WorkoutPreset | null = null) => {
  const [first] = send([exercise], original).exercises ?? [];
  if (!first) throw new Error("No exercise was sent");
  return first;
};

type PresetExercise = WorkoutPreset["exercises"][number];
type PresetSet = PresetExercise["sets"][number];

const webSet = (set_number: number, part: Partial<PresetSet> = {}): PresetSet => ({
  id: 100 + set_number,
  set_number,
  set_type: "Working Set",
  reps: 10,
  weight: null,
  duration: null,
  distance: null,
  rest_time: 90,
  notes: null,
  ...part,
});
const webExercise = (key: string, part: Partial<PresetExercise> = {}): PresetExercise => ({
  id: 7,
  exercise_id: serverIdOf(key),
  exercise_name: key,
  superset_group: null,
  sets: [webSet(1), webSet(2), webSet(3)],
  ...part,
});
const presetOf = (exercises: PresetExercise[], part: Partial<WorkoutPreset> = {}) =>
  workoutPresetSchema.parse({
    id: 1,
    user_id: "ann",
    name: "Monday",
    description: null,
    is_public: false,
    workout_format: "standard",
    time_cap_seconds: null,
    exercises,
    ...part,
  });

/** What the server gives after it stored a body. */
const stored = (body: WorkoutPresetCreatePayload): WorkoutPreset =>
  workoutPresetSchema.parse({
    ...body,
    id: 1,
    user_id: "ann",
    exercises: (body.exercises ?? []).map((e, i) => ({
      ...e,
      id: i,
      sets: (e.sets ?? []).map((set, n) => ({ ...set, id: n })),
    })),
  });
const read = (preset: WorkoutPreset) => fromPreset(preset, exerciseOf, ID);
const readOne = (exercise: PresetExercise, part: Partial<WorkoutPreset> = {}) => {
  const { routine } = read(presetOf([exercise], part));
  if (routine.sport !== "lift" || !routine.exercises[0]) throw new Error("No exercise was read");
  return routine.exercises[0];
};

describe("a routine that is new on the server", () => {
  it("sends bench press with its range, rest and step", () => {
    const set = { set_type: "normal", reps: 8, rest_time: 120, weight: null };
    expect(send([lift(BENCH)])).toEqual({
      name: "Monday",
      description: MARK,
      is_public: false,
      workout_format: "standard",
      time_cap_seconds: null,
      exercises: [
        {
          exercise_id: "server-barbell-bench-press",
          sort_order: 0,
          superset_group: null,
          progression_mode: "double_progression",
          rep_range_min: 8,
          rep_goal: 12,
          increment_type: "weight",
          increment_value: 2.5,
          sets: [
            { ...set, set_number: 1 },
            { ...set, set_number: 2 },
            { ...set, set_number: 3 },
          ],
        },
      ],
    });
  });

  it("sends one number of reps as a goal for each set", () => {
    const sent = sendOne(lift(BENCH, { repsMin: 5, repsMax: 5 }));
    expect(sent).toMatchObject({ progression_mode: "fixed", rep_range_min: null, rep_goal: 5 });
    expect(sent.sets?.map(({ reps }) => reps)).toEqual([5, 5, 5]);
  });

  it("sends no increment without a weight step", () => {
    expect(sendOne(lift("push-up", { stepKg: 0 }))).toMatchObject({
      increment_type: null,
      increment_value: null,
    });
  });

  it("sends a plank in seconds", () => {
    const sent = sendOne(lift("plank"));
    expect(sent).toMatchObject({ progression_mode: "manual", rep_range_min: null, rep_goal: 60 });
    expect(sent.sets?.[0]).toEqual({
      set_number: 1,
      set_type: "normal",
      duration: 30,
      reps: null,
      rest_time: 60,
      weight: null,
    });
    expect(readOne(stored(send([lift("plank")])).exercises[0]!)).toMatchObject({
      timed: true,
      repsMin: 30,
      repsMax: 60,
    });
  });

  it.each<[ProgramLift, string]>([
    [{ kind: "t1" }, "GZCLP heavy lift"],
    [{ kind: "t2" }, "GZCLP medium lift"],
    [{ kind: "t3" }, "GZCLP small lift"],
    [{ kind: "w531", back: "fsl" }, "5/3/1 with First Set Last"],
    [{ kind: "w531", back: "bbb" }, "5/3/1 with Boring But Big"],
  ])("says in the notes of the first set what %j is", (program, name) => {
    const e = lift(BENCH, { program, repsMin: 3, repsMax: 3 });
    const start = { start: { ...startState(program, 100), kg: 85 }, from: FROM };
    const [sent] = send([e], null, { [BENCH]: start }).exercises ?? [];
    expect(sent).toMatchObject({ progression_mode: "manual", rep_range_min: null, rep_goal: 3 });
    expect(sent?.sets?.map(({ reps, notes }) => [reps, notes])).toEqual([
      [3, `${name}, starts at 85 kg since 2026-12-27T18:00:00.000Z`],
      [3, undefined],
      [3, undefined],
    ]);
    expect(sendOne(e).sets?.[0]?.notes).toBe(name);
  });

  it("throws for the pool", () => {
    const routine: Routine = { id: ID, name: "Pool", folder: null, sport: "swim", parts: [] };
    expect(() => toPreset({ routine, starts: {} }, serverIdOf, null)).toThrow();
  });
});

/** Every field of the schema has a value here, and most are ones that we never make. */
const filled = (key: string, part: Partial<PresetExercise> = {}): PresetExercise =>
  webExercise(key, {
    image_url: "/bench.webp",
    equipment_brand: "Ironworks",
    ramp_increment: 5,
    failures_allowed: 2,
    deload_percent: 15,
    amrap_bonus_reps: 3,
    amrap_bonus_multiplier: 1.5,
    rep_step: 2,
    machine_id: MACHINE,
    superset_group: 4,
    progression_mode: "step_load",
    rep_goal: 10,
    increment_type: "reps",
    increment_value: 2,
    rep_range_min: 6,
    sets: [
      webSet(1, { set_type: "Warm-up", reps: 15, weight: 20, rest_time: 30, notes: "Easy" }),
      webSet(2, { weight: 60, rest_time: 90, notes: "Slow down", duration: 40, distance: 0.1 }),
      webSet(3, { weight: 65, reps: 8, rest_time: 120, notes: "Pause" }),
      webSet(4, { weight: 70, reps: 6, rest_time: 180, set_type: "Failure" }),
      webSet(5, { set_type: "Drop Set", reps: 20, weight: 40, rest_time: 0, notes: "Drop" }),
    ],
    ...part,
  });

/** The fields of a request, without the ids and names that only an answer has. */
const asRequest = ({ id: _id, exercise_name: _name, sets, ...e }: PresetExercise, at: number) => ({
  ...e,
  sort_order: at,
  sets: sets.map(({ id: _setId, ...set }) => set),
});

describe("an edit", () => {
  /** What the phone has after it read the preset. */
  const onPhone = (preset: WorkoutPreset) => {
    const { routine } = read(preset);
    if (routine.sport !== "lift") throw new Error("Not a lift routine");
    return routine.exercises;
  };

  it("keeps every field of the web when another exercise changes", () => {
    const original = presetOf([filled(BENCH), filled(SQUAT)], {
      description: "Coach plan",
      is_public: true,
      workout_format: "for_time",
      time_cap_seconds: 900,
    });
    const [bench, squat] = onPhone(original);
    const body = send([bench!, { ...squat!, sets: squat!.sets + 1 }], original);
    expect(body).toMatchObject({
      is_public: true,
      workout_format: "for_time",
      time_cap_seconds: 900,
      description: `Coach plan\n${MARK}`,
    });
    expect(body.exercises?.[0]).toEqual(asRequest(filled(BENCH), 0));
    const { sets, ...rest } = asRequest(filled(SQUAT), 1);
    const [warmup, first, second, last, drop] = sets;
    expect(body.exercises?.[1]).toEqual({
      ...rest,
      // A total of 10 for 10, 8 and 6 reps, and 6 more
      rep_goal: 13,
      sets: [warmup, first, second, last, { ...last, set_number: 5 }, { ...drop, set_number: 6 }],
    });
  });

  it("changes nothing when nothing was edited, also a second time", () => {
    const original = presetOf([filled(BENCH)], { description: "Coach plan" });
    const once = send(onPhone(original), original);
    expect(once.exercises).toEqual([asRequest(filled(BENCH), 0)]);
    const again = stored(once);
    expect(send(onPhone(again), again)).toEqual(once);
  });

  it("keeps a preset that says no reps, and a missing rest until it changes", () => {
    const e = webExercise(BENCH, {
      progression_mode: "manual",
      sets: [webSet(1, { reps: null, rest_time: null }), webSet(2, { reps: 15 })],
    });
    const original = presetOf([e]);
    const [bench] = onPhone(original);
    const sent = sendOne(bench!, original);
    expect(sent.progression_mode).toBe("manual");
    expect(sent.sets?.map(({ reps, rest_time }) => [reps, rest_time])).toEqual([
      [null, null],
      [15, 90],
    ]);
    const rested = sendOne({ ...bench!, restSeconds: 150 }, original);
    expect(rested.sets?.map(({ rest_time }) => rest_time)).toEqual([150, 150]);
    expect(sendOne({ ...bench!, repsMin: 10 }, original)).toMatchObject({
      progression_mode: "double_progression",
      rep_range_min: 10,
      rep_goal: 12,
    });
  });

  const heavier = () =>
    webExercise(BENCH, {
      progression_mode: "double_progression",
      rep_range_min: 8,
      rep_goal: 12,
      increment_type: "weight",
      increment_value: 2.5,
      machine_id: MACHINE,
      deload_percent: 15,
      sets: [
        webSet(1, { set_type: "Warm-up", weight: 20 }),
        webSet(2, { weight: 60, reps: 10 }),
        webSet(3, { weight: 65, reps: 9 }),
        webSet(4, { weight: 70, reps: 8 }),
      ],
    });

  it("copies the last set for a fourth one", () => {
    const original = presetOf([heavier()]);
    const sent = sendOne(lift(BENCH, { sets: 4, restSeconds: 90 }), original);
    expect(sent).toMatchObject({ machine_id: MACHINE, deload_percent: 15 });
    expect(sent.sets?.map((s) => [s.set_number, s.set_type, s.weight, s.reps])).toEqual([
      [1, "Warm-up", 20, 10],
      [2, "Working Set", 60, 10],
      [3, "Working Set", 65, 9],
      [4, "Working Set", 70, 8],
      [5, "Working Set", 70, 8],
    ]);
  });

  it("takes sets from the end", () => {
    const original = presetOf([filled(BENCH)]);
    const [bench] = onPhone(original);
    const { sets } = sendOne({ ...bench!, sets: 1 }, original);
    expect(sets?.map((s) => [s.set_number, s.set_type, s.weight])).toEqual([
      [1, "Warm-up", 20],
      [2, "Working Set", 60],
      [3, "Drop Set", 40],
    ]);
  });

  it("changes the reps that are outside a new range, and the rest of each set", () => {
    const e = lift(BENCH, { repsMin: 9, repsMax: 11, restSeconds: 150 });
    const sent = sendOne(e, presetOf([heavier()]));
    expect(sent).toMatchObject({ rep_range_min: 9, rep_goal: 11 });
    expect(sent.sets?.map((s) => [s.weight, s.reps, s.rest_time])).toEqual([
      [20, 10, 90],
      [60, 10, 150],
      [65, 9, 150],
      [70, 9, 150],
    ]);
  });

  it("changes a goal and keeps how the web counts it", () => {
    const original = presetOf([filled(BENCH)]);
    const [bench] = onPhone(original);
    const e = { ...bench!, repsMin: 8, repsMax: 8 };
    expect(sendOne(e, original)).toMatchObject({ progression_mode: "step_load", rep_goal: 24 });
    expect(sendOne({ ...e, repsMax: 12 }, original)).toMatchObject({
      progression_mode: "double_progression",
      rep_range_min: 8,
      rep_goal: 12,
    });
  });

  it("changes the seconds of a plank", () => {
    const original = stored(send([lift("plank")]));
    const e = lift("plank", { repsMin: 20 });
    expect(sendOne(e, original).sets?.map(({ duration }) => duration)).toEqual([20, 20, 20]);
    expect(onPhone(stored(send([e], original)))).toEqual([e]);
  });

  it("never sends an unknown weight as 0", () => {
    const original = presetOf([webExercise(BENCH, { sets: [] })]);
    expect(sendOne(lift(BENCH, { sets: 2 }), original).sets?.map(({ weight }) => weight)).toEqual([
      null,
      null,
    ]);
  });

  it("keeps an exercise without normal sets as it is, until its sets change", () => {
    for (const sets of [[], [webSet(1, { set_type: "Warm-up" })]]) {
      const e = webExercise(BENCH, { progression_mode: "fixed", sets });
      const original = presetOf([e]);
      const [bench] = onPhone(original);
      const sent = sendOne(bench!, original);
      expect(sent.progression_mode).toBe("fixed");
      expect(sent.sets).toEqual(asRequest(e, 0).sets);
      expect(sendOne({ ...bench!, sets: 4 }, original).sets).toHaveLength(sets.length + 4);
      const again = stored(send([{ ...bench!, sets: 4 }], original));
      expect(onPhone(again)).toEqual([{ ...bench!, sets: 4 }]);
      expect(sendOne({ ...bench!, restSeconds: 200 }, original).sets?.at(-1)?.rest_time).toBe(200);
    }
  });

  it("keeps the seconds of each set that are in a new range", () => {
    const seconds = [30, 40, 50].map((duration, i) => webSet(i + 1, { reps: null, duration }));
    const original = presetOf([
      webExercise("plank", { progression_mode: "manual", rep_goal: 60, sets: seconds }),
    ]);
    const [plank] = onPhone(original);
    const sent = (part: Partial<RoutineExercise>) =>
      sendOne({ ...plank!, ...part }, original).sets?.map(({ duration }) => duration);
    expect(sent({ repsMax: 90 })).toEqual([30, 40, 50]);
    expect(sent({ repsMin: 20 })).toEqual([20, 40, 50]);
    expect(sent({ repsMin: 45 })).toEqual([45, 45, 50]);
  });

  it("never lets the server read the reps of an increment as kg", () => {
    const original = presetOf([filled(BENCH)]);
    const [bench] = onPhone(original);
    expect(sendOne({ ...bench!, repsMin: 8, repsMax: 12 }, original)).toMatchObject({
      progression_mode: "double_progression",
      increment_type: "weight",
      increment_value: 2.5,
    });
  });

  it("puts our mark on the last line once", () => {
    const describe1 = (description: string | null) =>
      send([lift(BENCH)], presetOf([], { description })).description;
    expect(describe1("Coach plan")).toBe(`Coach plan\n${MARK}`);
    expect(describe1(`Coach plan\n${MARK}`)).toBe(`Coach plan\n${MARK}`);
    expect(describe1(`Coach plan\n${MARK}\nWeek 2`)).toBe(`Coach plan\nWeek 2\n${MARK}`);
    expect(describe1("SparkyLifting rocks")).toBe(`SparkyLifting rocks\n${MARK}`);
    expect(describe1(null)).toBe(MARK);
  });

  it("keeps the values of each exercise in a new order, also of one that is there twice", () => {
    const original = presetOf([
      filled(BENCH, { equipment_brand: "First" }),
      filled(SQUAT, { equipment_brand: "Squat" }),
      filled(BENCH, { equipment_brand: "Second" }),
    ]);
    const [bench, squat, again] = onPhone(original);
    const sent = send([squat!, bench!, again!], original).exercises;
    expect(sent?.map((e) => [e.sort_order, e.exercise_id, e.equipment_brand])).toEqual([
      [0, "server-barbell-back-squat", "Squat"],
      [1, "server-barbell-bench-press", "First"],
      [2, "server-barbell-bench-press", "Second"],
    ]);
  });

  it("keeps other notes before our sentence, and gives them back without the program", () => {
    const e = lift(BENCH, { program: { kind: "t1" }, repsMin: 3, repsMax: 3, sets: 1 });
    const start = { start: { ...startState({ kind: "t1" }, 100), kg: 85 }, from: FROM };
    const original = presetOf([webExercise(BENCH, { sets: [webSet(1, { notes: "Pause" })] })]);
    const sentence = `GZCLP heavy lift, starts at 85 kg since ${FROM}`;
    const body = send([{ ...e, sets: 2 }], original, { [BENCH]: start });
    const notes = (sent: WorkoutPresetCreatePayload) =>
      sent.exercises?.[0]?.sets?.map((set) => set.notes);
    expect(notes(body)).toEqual([`Pause ${sentence}`, "Pause"]);
    const again = stored(body);
    // A start that the phone doesn't know stays
    expect(notes(send([{ ...e, sets: 2 }], again))).toEqual([`Pause ${sentence}`, "Pause"]);
    const without = send([{ ...e, sets: 2, program: null }], again);
    expect(notes(without)).toEqual(["Pause", "Pause"]);
    expect(without.exercises?.[0]?.progression_mode).toBe("fixed");
  });
});

describe("there and back", () => {
  const back = (exercises: RoutineExercise[], starts: Record<string, ProgramStart> = {}) =>
    read(stored(send(exercises, null, starts)));

  it.each<[string, RoutineExercise]>([
    ["a range", lift(BENCH, { sets: 4, restSeconds: 100, stepKg: 1.25 })],
    ["one number", lift(BENCH, { repsMin: 5, repsMax: 5 })],
    ["no weight", lift("push-up", { stepKg: 0 })],
    ["a range without a step", lift(BENCH, { stepKg: 0 })],
    ["seconds", lift("plank", { repsMin: 40, repsMax: 40 })],
  ])("gives the same exercise for %s", (_, exercise) => {
    expect(back([exercise])).toEqual({ routine: routineOf(exercise), starts: {} });
  });

  it.each<ProgramLift>([
    { kind: "t1" },
    { kind: "t2" },
    { kind: "t3" },
    { kind: "w531", back: "fsl" },
    { kind: "w531", back: "bbb" },
  ])("gives the same lift and start for %j", (program) => {
    const e = lift(BENCH, { program, repsMin: 5, repsMax: 5 });
    const starts = { [BENCH]: { start: { ...startState(program, 100), kg: 85 }, from: FROM } };
    expect(back([e], starts)).toEqual({ routine: routineOf(e), starts });
    expect(back([e])).toEqual({ routine: routineOf(e), starts: {} });
  });

  it("keeps a superset together", () => {
    const pair = [lift(BENCH, { supersetGroup: 1 }), lift(SQUAT, { supersetGroup: 1 })];
    expect(back([...pair, lift("plank")]).routine).toEqual(routineOf(...pair, lift("plank")));
  });
});

describe("a preset from the web", () => {
  it("gets our range and step when it has none", () => {
    const sets = [webSet(1, { reps: null, rest_time: null }), webSet(2), webSet(3), webSet(4)];
    expect(readOne(webExercise(BENCH, { sets }))).toEqual(lift(BENCH, { sets: 4 }));
  });

  it("reads the reps of the first set without a goal", () => {
    expect(readOne(webExercise(BENCH))).toEqual(
      lift(BENCH, { repsMin: 10, repsMax: 10, restSeconds: 90 }),
    );
  });

  it("counts from 8 to 12 when a range has no numbers", () => {
    const range = { progression_mode: "double_progression" } as const;
    expect(readOne(webExercise(BENCH, range))).toMatchObject({ repsMin: 8, repsMax: 12 });
    // SparkyFitness starts one below the top then
    expect(readOne(webExercise(BENCH, { ...range, rep_goal: 6 }))).toMatchObject({
      repsMin: 5,
      repsMax: 6,
    });
  });

  it("leaves out a goal below the seconds", () => {
    const sets = [webSet(1, { reps: null, duration: 45 })];
    expect(readOne(webExercise("plank", { sets, rep_goal: 10 }))).toMatchObject({
      timed: true,
      repsMin: 45,
      repsMax: 45,
      sets: 1,
    });
  });

  it("keeps our step when the web adds reps, also with our mark", () => {
    const e = webExercise(BENCH, { increment_type: "reps", increment_value: 1 });
    expect(readOne(e, { description: MARK }).stepKg).toBe(2.5);
  });
});

describe("an exercise without weight", () => {
  // SparkyFitness stores a missing increment as 5 kg
  const e = webExercise("push-up", { increment_type: "weight", increment_value: 5 });

  it("gets no weight from the server's own 5 kg, and sends it back as it was", () => {
    const pushUp = readOne(e, { description: MARK });
    expect(pushUp.stepKg).toBe(0);
    expect(sendOne(pushUp, presetOf([e]))).toMatchObject({
      increment_type: "weight",
      increment_value: 5,
    });
  });

  it("gets another step that somebody chose", () => {
    expect(readOne({ ...e, increment_value: 2.5 }).stepKg).toBe(2.5);
  });
});

describe("what the numbers of the web mean", () => {
  const planned = (reps: number | null) => [1, 2, 3].map((n) => webSet(n, { reps }));

  it.each(["rep_goal", "step_load", null] as const)("reads the goal of %s as a total", (mode) => {
    const e = { progression_mode: mode, rep_goal: 24 };
    const eight = { repsMin: 8, repsMax: 8 };
    expect(readOne(webExercise(BENCH, { ...e, sets: planned(8) }))).toMatchObject(eight);
    const original = webExercise(BENCH, { ...e, sets: planned(null) });
    const bench = readOne(original);
    expect(bench).toMatchObject(eight);
    expect(sendOne({ ...bench, sets: 4 }, presetOf([original])).rep_goal).toBe(32);
    expect(sendOne({ ...bench, repsMin: 10, repsMax: 10 }, presetOf([original]))).toMatchObject({
      progression_mode: mode,
      rep_goal: 30,
    });
  });

  it.each([
    { mode: "rep_goal", goal: 24, reps: [8, 8, 8], more: 32, fewer: 16 },
    { mode: "step_load", goal: 24, reps: [8, 8, 8], more: 32, fewer: 16 },
    { mode: null, goal: 24, reps: [8, 8, 8], more: 32, fewer: 16 },
    { mode: "rep_goal", goal: 25, reps: [8, 8, 8], more: 33, fewer: 17 },
    { mode: "rep_goal", goal: 30, reps: [12, 10, 8], more: 38, fewer: 22 },
  ] as const)("changes a total of $goal for $reps only with the sets", (row) => {
    const sets = row.reps.map((reps, i) => webSet(i + 1, { reps }));
    const e = webExercise(BENCH, { progression_mode: row.mode, rep_goal: row.goal, sets });
    const bench = readOne(e);
    const sent = (part: Partial<RoutineExercise>) => {
      const {
        progression_mode,
        rep_goal,
        sets: all,
      } = sendOne({ ...bench, ...part }, presetOf([e]));
      return { mode: progression_mode, goal: rep_goal, reps: all?.map(({ reps }) => reps) };
    };
    const { mode, goal, reps } = row;
    expect(sent({})).toEqual({ mode, goal, reps });
    expect(sent({ restSeconds: 150 })).toEqual({ mode, goal, reps });
    expect(sent({ sets: 4 })).toEqual({ mode, goal: row.more, reps: [...reps, reps[2]] });
    expect(sent({ sets: 2 })).toEqual({ mode, goal: row.fewer, reps: reps.slice(0, 2) });
  });

  it("reads the reps of a set before a goal that manual doesn't use", () => {
    const e = webExercise(BENCH, { progression_mode: "manual", rep_goal: 24, sets: planned(8) });
    expect(readOne(e)).toMatchObject({ repsMin: 8, repsMax: 8 });
  });

  it("never reads the reps that step-load adds as kg", () => {
    const e = { progression_mode: "step_load", increment_type: "weight" } as const;
    const original = webExercise(BENCH, { ...e, increment_value: 1 });
    const bench = readOne(original);
    expect(bench.stepKg).toBe(2.5);
    expect(sendOne(bench, presetOf([original]))).toMatchObject({ ...e, increment_value: 1 });
  });

  it("reads the increment of double progression as kg with any type", () => {
    const e = { progression_mode: "double_progression", increment_type: "reps" } as const;
    const original = webExercise(BENCH, { ...e, increment_value: 4 });
    const bench = readOne(original);
    expect(bench.stepKg).toBe(4);
    expect(sendOne(bench, presetOf([original]))).toMatchObject({ ...e, increment_value: 4 });
    expect(sendOne({ ...bench, stepKg: 5 }, presetOf([original]))).toMatchObject({
      increment_type: "weight",
      increment_value: 5,
    });
  });

  it("reads 5 kg for a push-up that has a weight", () => {
    const step = { increment_type: "weight", increment_value: 5 } as const;
    const e = webExercise("push-up", { ...step, sets: [webSet(1, { weight: 10 })] });
    expect(readOne(e).stepKg).toBe(5);
    expect(sendOne(readOne(e), presetOf([e]))).toMatchObject(step);
  });
});

describe("routineIdIn", () => {
  it("gives the id behind our mark", () => {
    expect(routineIdIn(MARK)).toBe(ID);
    expect(routineIdIn(`Coach plan\r\n${MARK}\r\n`)).toBe(ID);
  });

  it("gives null without an id", () => {
    expect(routineIdIn("SparkyLifting")).toBeNull();
    expect(routineIdIn(`Copied from ${MARK}`)).toBeNull();
    expect(routineIdIn(null)).toBeNull();
  });
});
