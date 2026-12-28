import { readPlanFile, workoutProgramFileSchema, writePlanFile } from "../src/core/planFile";
import { loadsArea } from "../src/core/poolParts";
import { routineExercise, type Routine } from "../src/core/routineTypes";
import type { Plan } from "../src/core/week";
import example from "../src/examples/back-to-water-polo.json";
import { byId } from "../src/catalog/types";

let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `id-${++mockIds}` }));

const text = JSON.stringify(example);
const lift = (id: string) => routineExercise(byId(id)!);

const file = (exercises: object[], presets: object[], more: object = {}) =>
  JSON.stringify({
    format: "sparkyfitness.workout-program",
    version: 1,
    exercises,
    presets,
    ...more,
  });
const ex = (key: string, sourceId: string, name = key) => ({
  key,
  name,
  source: "sparkylifting",
  sourceId,
});
const preset = (name: string, ...keys: string[]) => ({
  key: name,
  name,
  exercises: keys.map((exercise) => ({ exercise, sets: [{ setNumber: 1, reps: 5 }] })),
});

const ROUTINES: Routine[] = [
  {
    id: "a",
    name: "Gym",
    folder: null,
    sport: "lift",
    exercises: [
      {
        ...lift("cable-seated-row"),
        sets: 4,
        restSeconds: 90,
        repsMin: 6,
        repsMax: 10,
        supersetGroup: 1,
      },
      { ...lift("side-plank"), supersetGroup: 1, repsMin: 20, repsMax: 45 },
      { ...lift("dumbbell-floor-press"), repsMin: 5, repsMax: 5, stepKg: 4 },
    ],
  },
  {
    id: "b",
    name: "Pool",
    folder: null,
    sport: "polo",
    parts: [
      { part: "fly", repeats: 8, meters: 50, restSeconds: 45 },
      { part: "jump", repeats: 5, seconds: 20, reps: 5, restSeconds: 60 },
    ],
  },
];
const PLAN: Plan = {
  start: "2026-01-05",
  order: ["a", "b"],
  daysPerWeek: 2,
  mode: "fixed",
  weekday: { a: 1, b: 0 },
};

/** Without the ids, which are new every time. */
const bare = (routines: Routine[]) => routines.map(({ id: _, ...rest }) => rest);

describe("readPlanFile", () => {
  it("reads the example", () => {
    const { problems, notes, routines, plan } = readPlanFile(text);
    expect(problems).toEqual([]);
    expect(notes).toEqual([]);
    expect(routines.map((r) => r.sport)).toEqual(["lift", "swim", "lift", "polo"]);
    expect(new Set(routines.map((r) => r.id)).size).toBe(4);
    expect(plan?.mode).toBe("fixed");
    expect(plan?.sessions).toEqual(
      routines.map((r, i) => ({ routineId: r.id, weekday: [1, 2, 4, 6][i] })),
    );
    expect(plan?.name).toBe(example.plan.name);
    expect(plan?.note).toBe(example.plan.description);
  });

  it("ignores text and code fences around the JSON", () => {
    const wrapped = `Here is your plan:\n\`\`\`json\n${text}\n\`\`\`\nHave fun.`;
    expect(readPlanFile(wrapped).routines).toHaveLength(4);
  });

  it.each([
    ["half a file", text.slice(0, text.length / 2), /Copy everything from the first \{/],
    ["no JSON", "hello", /Copy everything from the first \{/],
    ["another format", '{"format":"other","version":1}', /not a plan file/],
    ["another version", '{"format":"sparkyfitness.workout-program","version":2}', /version 1/],
    ["a very long text", " ".repeat(2_000_000) + text, /too long/],
    ["10,000 routines", file([], Array(10_000).fill(preset("x"))), /shorter/],
    ["no routine", file([], []), /has no routine/],
    ["a number as a name", file([], [{ key: "a", name: 7, exercises: [] }]), /presets\.0\.name/],
    [
      "a shared key",
      file([ex("r", "cable-seated-row"), ex("r", "side-plank")], [preset("x", "r")]),
      /exercises\.1\.key/,
    ],
  ])("says what to do about %s", (_, input, message) => {
    const read = readPlanFile(input);
    expect(read.problems).toEqual([expect.stringMatching(message)]);
    expect(read.routines).toEqual([]);
    expect(read.plan).toBeNull();
  });

  it.each([
    ["reps", -1],
    ["reps", 1e12],
    ["duration", "60"],
    ["distance", 1e9],
    ["restTime", -30],
  ])("refuses %s of %s", (field, value) => {
    const sets = [{ setNumber: 1, [field]: value }];
    const input = file(
      [ex("r", "cable-seated-row")],
      [{ key: "a", name: "A", exercises: [{ exercise: "r", sets }] }],
    );
    expect(readPlanFile(input).problems).toEqual([expect.stringContaining(field)]);
  });

  it("knows a part of a water polo visit by its id", () => {
    const input = file([ex("e", "pool:egg:polo", "Moon Press")], [preset("A", "e")]);
    const { notes, routines } = readPlanFile(input);
    expect(notes).toEqual([]);
    expect(routines).toMatchObject([{ sport: "polo", parts: [{ part: "egg" }] }]);
  });

  it("finds an unknown id by the name, and leaves out what it can’t find", () => {
    const input = file(
      [ex("r", "no-such-id", "Cable Seated Row"), ex("u", "pool:constructor", "Moon Press")],
      [preset("A", "r", "u", "__proto__")],
    );
    const { problems, notes, routines } = readPlanFile(input);
    expect(problems).toEqual([]);
    expect(notes).toEqual([
      "We don’t know “Moon Press”, so we leave it out.",
      "“A” lacks an exercise, so ask for the file again.",
    ]);
    expect(routines).toEqual([
      expect.objectContaining({
        exercises: [expect.objectContaining({ catalogId: "cable-seated-row", ownId: null })],
      }),
    ]);
  });

  it("knows an exercise by another name", () => {
    const input = file([ex("g", "goblet-squat", "Goblet Squat")], [preset("A", "g")]);
    expect(readPlanFile(input).routines).toEqual([
      expect.objectContaining({
        exercises: [expect.objectContaining({ catalogId: "dumbbell-goblet-squat" })],
      }),
    ]);
  });

  it("puts the sets of an exercise that is in a routine twice together, not of a pool part", () => {
    const sets = Array.from({ length: 30 }, (_, at) => ({ setNumber: at + 1, reps: 5 }));
    const long = { exercise: "r", sets };
    const input = file(
      [ex("r", "cable-seated-row"), ex("e", "pool:easy")],
      [
        preset("A", "r", "r", "r"),
        preset("B", "e", "e"),
        { key: "C", name: "C", exercises: [long, long] },
      ],
    );
    const { notes, routines } = readPlanFile(input);
    expect(notes).toEqual([
      "“A” has Cable Seated Row more than once, so we add up its sets, up to 20.",
      "“C” has Cable Seated Row more than once, so we add up its sets, up to 20.",
    ]);
    expect(routines).toMatchObject([
      { exercises: [{ catalogId: "cable-seated-row", sets: 3 }] },
      { parts: [{ part: "easy" }, { part: "easy" }] },
      // No more than a person can set
      { exercises: [{ sets: 20 }] },
    ]);
  });

  it("leaves no partner of a superset alone when it joins two", () => {
    const input = file(
      [ex("r", "cable-seated-row"), ex("p", "side-plank")],
      [
        {
          key: "A",
          name: "A",
          exercises: [
            { exercise: "r", sets: [] },
            { exercise: "p", sets: [], supersetGroup: 1 },
            { exercise: "r", sets: [], supersetGroup: 1 },
          ],
        },
      ],
    );
    expect(readPlanFile(input).routines).toMatchObject([
      { exercises: [{ supersetGroup: null }, { supersetGroup: null }] },
    ]);
  });

  it("says when a routine uses an exercise that the file doesn’t list", () => {
    const input = file([ex("r", "cable-seated-row")], [preset("A", "r", "ghost")]);
    expect(readPlanFile(input).notes).toEqual([
      "“A” lacks an exercise, so ask for the file again.",
    ]);
  });

  it("asks for km when a distance is in meters", () => {
    const sets = [{ setNumber: 1, distance: 50 }];
    const input = file(
      [ex("f", "pool:easy")],
      [{ key: "a", name: "A", exercises: [{ exercise: "f", sets }] }],
    );
    expect(readPlanFile(input).problems).toEqual(["Ask for distances in km, so 25 m is 0.025."]);
  });

  it("stops at a routine without any known exercise", () => {
    const read = readPlanFile(file([ex("u", "nope", "Moon Press")], [preset("A", "u")]));
    expect(read.problems).toEqual(["We know no exercise in “A”, so ask for other names."]);
  });

  it("makes two routines from gym and pool, both on the same day", () => {
    const input = file(
      [ex("r", "cable-seated-row"), ex("e", "pool:egg")],
      [preset("Mixed", "r", "e")],
      {
        plan: { name: "P", scheduleType: "weekly", sessions: [{ dayOfWeek: 3, preset: "Mixed" }] },
      },
    );
    const { notes, routines, plan } = readPlanFile(input);
    expect(notes).toEqual(["“Mixed” has gym and pool exercises, so it is now two routines."]);
    expect(routines.map((r) => [r.name, r.sport])).toEqual([
      ["Mixed", "lift"],
      ["Mixed", "polo"],
    ]);
    expect(plan?.sessions).toEqual(routines.map((r) => ({ routineId: r.id, weekday: 3 })));
  });

  it("says that weights and days without a routine are left out", () => {
    const sets = [{ setNumber: 1, reps: 5, weight: 40 }];
    const input = file(
      [ex("r", "cable-seated-row")],
      [{ key: "a", name: "A", exercises: [{ exercise: "r", sets }] }],
      {
        plan: {
          name: "P",
          scheduleType: "sequential",
          sessions: [
            { sessionIndex: 2, preset: "a" },
            { sessionIndex: 1, exercise: "r" },
          ],
        },
      },
    );
    const { notes, plan } = readPlanFile(input);
    expect(notes).toEqual([
      "Weights in the file are left out, so enter yours at your first set.",
      "Some days have no routine here, so add them yourself.",
    ]);
    expect(plan?.mode).toBe("in-order");
    expect(plan?.sessions).toEqual([{ routineId: expect.any(String), weekday: null }]);
  });
});

describe("writePlanFile", () => {
  it("writes a valid file that reads back the same", () => {
    const written = writePlanFile(ROUTINES, PLAN);
    expect(workoutProgramFileSchema.parse(written)).toEqual(written);
    const read = readPlanFile(JSON.stringify(written));
    expect(read.problems).toEqual([]);
    expect(read.notes).toEqual([]);
    expect(bare(read.routines)).toEqual(bare(ROUTINES));
    expect(read.plan?.sessions.map((s) => s.weekday)).toEqual([1, 0]);
  });

  it("keeps what a ready-made swim waits for, and its study", () => {
    const swim = {
      ...{ id: "b", name: "Speed", folder: null, sport: "polo" as const },
      parts: [{ part: "sprint" as const, repeats: 10, meters: 15, restSeconds: 40 }],
      ...{ waits: "sprint" as const, source: "A study." },
    };
    const written = writePlanFile([swim], PLAN);
    expect(workoutProgramFileSchema.parse(written)).toEqual(written);
    const [read] = readPlanFile(JSON.stringify(written)).routines;
    expect(read).toMatchObject({ waits: "sprint", source: "A study." });
  });

  it("leaves out a part to wait for that it doesn’t know", () => {
    const presets = [{ ...preset("A", "a"), waits: "toString" }];
    const read = readPlanFile(file([ex("a", "pool:sprint")], presets));
    expect(read.problems).toEqual([]);
    expect(read.routines).toHaveLength(1);
    expect(read.routines[0]).not.toHaveProperty("waits");
  });

  it("reads back a hold of 20 minutes", () => {
    const hold = { ...lift("side-plank"), repsMin: 1200, repsMax: 1200 };
    const routine: Routine = { id: "a", name: "A", folder: null, sport: "lift", exercises: [hold] };
    expect(readPlanFile(JSON.stringify(writePlanFile([routine], PLAN))).problems).toEqual([]);
  });

  it("writes a plan in order", () => {
    const written = writePlanFile(ROUTINES, { ...PLAN, mode: "in-order", order: ["b", "a", "b"] });
    expect(written.presets.map((p) => p.name)).toEqual(["Pool", "Gym"]);
    const read = readPlanFile(JSON.stringify(written));
    expect(read.plan?.mode).toBe("in-order");
    const [pool, gym] = read.routines.map((r) => r.id);
    expect(read.plan?.sessions.map((s) => s.routineId)).toEqual([pool, gym, pool]);
  });

  it("writes the whole dose, also what loads an injured shoulder", () => {
    expect(loadsArea("fly", "shoulder")).toBe(true);
    const written = writePlanFile(ROUTINES, PLAN);
    expect(written.exercises.map((e) => e.sourceId)).toContain("pool:fly");
    const fly = written.presets[1]!.exercises[0]!.sets;
    expect(fly).toHaveLength(8);
    expect(fly[0]!).toEqual({ setNumber: 1, distance: 0.05, restTime: 45 });
    expect(written.presets[0]!.exercises[0]!.sets).toHaveLength(4);
    expect(written.presets[0]!.exercises[2]!.incrementValue).toBe(4);
  });
});
