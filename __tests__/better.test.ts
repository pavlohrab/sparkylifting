import { byId, type Muscle } from "../src/catalog/types";
import { rowsNow, type StageNow } from "../src/core/allowed";
import { betterToday, clashes, hardDaysInARow } from "../src/core/better";
import { type Body, type InjuryArea, NO_BODY } from "../src/core/body";
import { READY, readyRoutine } from "../src/core/poolReady";
import { PARTS } from "../src/core/poolParts";
import type { PoolPartId } from "../src/core/poolTypes";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import type { Swimmer } from "../src/core/swimNow";
import type { Plan } from "../src/core/week";

const TODAY = "2026-03-02";
const from = { day: TODAY, at: "2026-03-02T08:00:00.000Z" };

const lift = (id: string, ...exercises: string[]): Routine => ({
  id,
  name: id,
  folder: null,
  sport: "lift",
  exercises: exercises.map((each) => routineExercise(byId(each)!)),
});
const PUSH = lift("Push", "barbell-bench-press", "barbell-incline-bench-press");
const CHEST = lift("Chest day", "dumbbell-bench-press");
const PULL = lift("Pull", "lat-pulldown", "cable-seated-row");
const LEGS = lift("Legs", "leg-press", "leg-extension");

const pool = (id: string, ...parts: PoolPartId[]): Routine => ({
  id,
  name: id,
  folder: null,
  sport: "swim",
  parts: parts.map((part) => ({ ...PARTS[part].usual })),
});
const short = (id: string, ...parts: PoolPartId[]): Routine => {
  const routine = pool(id, ...parts);
  if (routine.sport === "lift") throw new Error("a swim");
  return { ...routine, parts: routine.parts.map((part) => ({ ...part, repeats: 2 })) };
};

const tired = (...muscles: Muscle[]): Body["tired"] =>
  Object.fromEntries(muscles.map((muscle) => [muscle, { daysLeft: 1, from: "Push" }]));
const hurting = (...muscles: Muscle[]): Body["marks"] =>
  muscles.map((muscle) => ({ id: muscle, muscle, kind: "hurt", from, to: null }));
const injury = (area: InjuryArea): Body["injuries"] => [
  { id: "i", area, side: "left", cleared: null, from, to: null },
];
const swimmer = (body: Partial<Body> = {}, comeback: StageNow | null = null): Swimmer => {
  const whole = { ...NO_BODY, ...body };
  return {
    body: whole,
    comeback,
    rows: rowsNow(comeback, [], whole),
    level: 400,
    pace: 120,
    poolMeters: 25,
  };
};
const better = (next: Routine, plan: Routine[], state: Swimmer, unreadable = 0) =>
  betterToday(next, plan, state, TODAY, unreadable)?.name ?? null;

describe("a routine that fits better", () => {
  const chestTired = swimmer({ tired: tired("chest") });

  test("Push with a tired chest gives Pull, and with nothing tired nothing", () => {
    expect(clashes(PUSH, chestTired, TODAY)).toEqual(["chest"]);
    expect(better(PUSH, [PUSH, PULL, LEGS], chestTired)).toBe("Pull");
    expect(better(PUSH, [PUSH, PULL, LEGS], swimmer())).toBeNull();
  });

  test("a routine that clashes as much is never offered", () => {
    expect(better(PUSH, [PUSH, CHEST], chestTired)).toBeNull();
  });

  test("a muscle that is sore and not rested still counts", () => {
    const both = swimmer({
      tired: tired("chest"),
      marks: [{ id: "s", muscle: "chest", kind: "sore", from, to: null }],
    });
    expect(clashes(PUSH, both, TODAY)).toEqual(["chest"]);
  });

  test("an injured shoulder makes a press clash and legs not, and a hurting one only makes it lighter", () => {
    const state = swimmer({ injuries: injury("shoulder") });
    const press = lift("Press", "barbell-bench-press", "dumbbell-shoulder-press");
    expect(clashes(press, state, TODAY)).not.toEqual([]);
    expect(clashes(LEGS, state, TODAY)).toEqual([]);
    expect(clashes(press, swimmer({ marks: hurting("front-delts") }), TODAY)).toEqual([]);
  });

  test.each([
    ["a hurting", swimmer({ marks: hurting("front-delts"), tired: tired("quads", "lats") })],
    ["an injured", swimmer({ injuries: injury("shoulder"), tired: tired("quads", "lats") })],
  ])("with %s shoulder, what loads it is never offered, also with fewer clashes", (_, state) => {
    const next = lift("Back and legs", "lat-pulldown", "leg-press");
    const press = lift("Press", "dumbbell-shoulder-press");
    expect(clashes(next, state, TODAY)).toHaveLength(2);
    expect(clashes(press, state, TODAY).length).toBeLessThan(2);
    expect(better(next, [next, press], state)).toBeNull();
  });

  test("what a pain only makes lighter is not offered either", () => {
    const state = swimmer({ marks: hurting("front-delts"), tired: tired("quads", "glutes") });
    const bench = lift("Bench", "barbell-bench-press");
    expect(clashes(bench, state, TODAY)).toEqual([]);
    expect(better(LEGS, [LEGS, bench], state)).toBeNull();
  });

  test("a muscle that only gets a little work is not needed", () => {
    const state = swimmer({ tired: tired("quads") });
    const mostlyChest = lift("Mostly chest", "barbell-bench-press", "leg-press");
    if (mostlyChest.sport !== "lift") throw new Error("a lift");
    mostlyChest.exercises[0] = { ...mostlyChest.exercises[0]!, sets: 8 };
    mostlyChest.exercises[1] = { ...mostlyChest.exercises[1]!, sets: 1 };
    expect(clashes(mostlyChest, state, TODAY)).toEqual([]);
  });

  test("an exercise with unknown muscles never makes a routine fit better", () => {
    const own = lift("Own", "leg-press");
    if (own.sport !== "lift") throw new Error("a lift");
    own.exercises[0] = { ...own.exercises[0]!, catalogId: null, ownId: "o", muscles: null };
    expect(better(PUSH, [PUSH, own], chestTired)).toBeNull();
    expect(better(PUSH, [PUSH, lift("Empty")], chestTired)).toBeNull();
  });

  test("nothing is offered while a mark or an injury can't be read", () => {
    expect(better(PUSH, [PUSH, PULL], chestTired, 1)).toBeNull();
  });
});

describe("a pool routine", () => {
  const polo = readyRoutine(
    READY.find(({ name }) => name === "Water polo fitness")!,
    400,
    "polo",
    "",
  );
  const stage1: StageNow = {
    area: "shoulder",
    side: "left",
    stage: 1,
    throwStep: 0,
    goodThrowDays: 0,
    slowly: false,
  };

  test("Water polo fitness in stage 1 of a comeback counts as a short easy swim", () => {
    const everything = tired("lats", "chest", "quads", "glutes", "side-delts", "triceps");
    const state = swimmer({ injuries: injury("shoulder"), tired: everything }, stage1);
    expect(clashes(polo, state, TODAY)).toEqual([]);
    expect(clashes(polo, swimmer({ tired: everything }), TODAY)).not.toEqual([]);
  });

  test("with an injury and no comeback, nothing left of the main part is a clash", () => {
    const state = swimmer({ injuries: injury("shoulder") });
    const sprints = pool("Sprints", "easy", "sprint", "easy");
    expect(clashes(sprints, state, TODAY)).toContain("front-delts");
    expect(
      better(PUSH, [PUSH, sprints], { ...state, body: { ...state.body, tired: tired("chest") } }),
    ).toBeNull();
  });

  test("a pain counts also where there is an injury", () => {
    const sprint = pool("Sprint", "sprint");
    const injuries = injury("knee").map((each) => ({ ...each, cleared: "yes" as const }));
    const state = swimmer(
      { marks: hurting("quads"), injuries },
      { ...stage1, area: "knee", stage: 5 },
    );
    expect(clashes(sprint, state, TODAY)).toContain("quads");
    const tiredChest = { ...state, body: { ...state.body, tired: tired("chest") } };
    expect(better(PUSH, [PUSH, sprint], tiredChest)).toBeNull();
  });

  test("a ready-made swim that waits for the shoulder is never offered", () => {
    const speed = readyRoutine(
      READY.find(({ waits }) => waits)!,
      400,
      "speed",
      "",
    );
    const state = swimmer({ injuries: injury("shoulder"), tired: tired("quads") }, stage1);
    expect(better(LEGS, [LEGS, speed], state)).toBeNull();
  });

  test("a short swim without hard parts never clashes with a tired muscle", () => {
    const easy = short("Easy", "easy", "catchup");
    expect(clashes(easy, swimmer({ tired: tired("lats") }), TODAY)).toEqual([]);
    const hard = short("Hard", "easy", "sprint");
    expect(clashes(hard, swimmer({ tired: tired("lats") }), TODAY)).toContain("lats");
  });

  test("a short swim clashes with a pain that leaves nothing of it", () => {
    const easy = short("Easy", "easy", "catchup");
    const state = swimmer({ marks: hurting("front-delts", "quads") });
    expect(clashes(easy, state, TODAY)).not.toEqual([]);
    expect(
      better(PUSH, [PUSH, easy], { ...state, body: { ...state.body, tired: tired("chest") } }),
    ).toBeNull();
  });
});

describe("two hard days in a row", () => {
  const fixed = (weekday: Record<string, number>): Plan => ({
    start: TODAY,
    order: Object.keys(weekday),
    daysPerWeek: 2,
    mode: "fixed",
    weekday,
  });

  test("Push on Monday and a chest day on Tuesday are named, and a day apart not", () => {
    const routines = [PUSH, CHEST];
    expect(hardDaysInARow(fixed({ Push: 1, "Chest day": 2 }), routines)).toMatchObject([
      { first: 1, second: 2, names: ["Push", "Chest day"], muscles: ["chest", "front-delts"] },
    ]);
    expect(hardDaysInARow(fixed({ Push: 1, "Chest day": 3 }), routines)).toEqual([]);
    expect(hardDaysInARow(fixed({ Push: 6, "Chest day": 0 }), routines)).toHaveLength(1);
    const inOrder: Plan = { ...fixed({ Push: 1, "Chest day": 2 }), mode: "in-order" };
    expect(hardDaysInARow(inOrder, routines)).toEqual([]);
  });

  test("the shoulders alone are enough", () => {
    const raises = lift("Raises", "dumbbell-lateral-raise");
    const more = lift("More raises", "dumbbell-lateral-raise");
    expect(hardDaysInARow(fixed({ Raises: 1, "More raises": 2 }), [raises, more])).toHaveLength(1);
  });

  test("a short easy swim is no hard day", () => {
    const easy = short("Easy", "easy", "catchup");
    const hard = short("Hard", "easy", "sprint");
    expect(hardDaysInARow(fixed({ Easy: 1, Hard: 2 }), [easy, hard])).toEqual([]);
  });
});
