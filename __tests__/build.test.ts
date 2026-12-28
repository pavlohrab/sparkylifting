import { byId, CATALOG, MUSCLES } from "../src/catalog/types";
import type { CatalogExercise, Muscle } from "../src/catalog/types";
import { buildRoutine } from "../src/core/build";
import { routineExercise } from "../src/core/routineTypes";
import type { OwnExercise, RoutineExercise } from "../src/core/routineTypes";
import { routineMinutes, shorten } from "../src/core/shorten";
import { similar } from "../src/core/similar";
import { familyOf } from "../src/core/variations";

const exercise = (id: string): CatalogExercise => {
  const found = byId(id);
  if (!found) throw new Error(`${id} is not in the catalog`);
  return found;
};
const start = (id: string): RoutineExercise => routineExercise(exercise(id));
const ids = (list: CatalogExercise[]): string[] => list.map((each) => each.id);

const own = (change: Partial<OwnExercise>): OwnExercise => ({
  id: "own-1",
  name: "My exercise",
  muscles: { main: ["abs"], helping: [] },
  equipment: [],
  metric: "reps",
  ...change,
});

const MINUTES = [30, 45, 60] as const;
const KITS = ["gym", "dumbbells", "none"] as const;
const CHOICES: Muscle[][] = [
  ...MUSCLES.map((muscle) => [muscle]),
  ["chest", "triceps"],
  ["triceps", "chest"],
  ["lats", "upper-back", "biceps"],
  ["quads", "glutes", "hamstrings"],
  ["abs", "side-delts", "chest"],
  ["chest", "lats", "quads", "hamstrings", "side-delts", "biceps", "triceps", "calves", "abs"],
];
const everyRoutine = () =>
  CHOICES.flatMap((muscles) =>
    MINUTES.flatMap((minutes) =>
      KITS.map((kit) => ({ muscles, minutes, kit, ...buildRoutine(muscles, minutes, kit) })),
    ),
  );

describe("routineExercise", () => {
  test("starts a big lift with 3 sets of 8 to 12 and 2 minutes of rest", () => {
    expect(start("barbell-bench-press")).toEqual({
      catalogId: "barbell-bench-press",
      ownId: null,
      name: exercise("barbell-bench-press").name,
      muscles: { main: ["chest"], helping: ["front-delts", "triceps"] },
      sets: 3,
      restSeconds: 120,
      timed: false,
      repsMin: 8,
      repsMax: 12,
      stepKg: 2.5,
      supersetGroup: null,
      program: null,
    });
  });

  test("counts a plank in seconds", () => {
    expect(start("plank")).toMatchObject({
      catalogId: "plank",
      ownId: null,
      sets: 3,
      restSeconds: 60,
      timed: true,
      repsMin: 30,
      repsMax: 60,
      stepKg: 0,
    });
  });

  test.each(["dumbbell-farmers-walk", "kettlebell-overhead-carry", "sandbag-bear-hug-carry"])(
    "counts %s in seconds",
    (id) => {
      expect(start(id)).toMatchObject({
        timed: true,
        repsMin: 30,
        repsMax: 60,
        restSeconds: 60,
        stepKg: 0,
      });
    },
  );

  test("rests 75 seconds after an exercise of one joint", () => {
    expect(start("leg-extension").restSeconds).toBe(75);
  });

  test.each([
    ["dumbbell-bench-press", 2],
    ["dumbbell-lateral-raise", 2],
    ["kettlebell-swing", 4],
    ["leg-press", 5],
    ["machine-chest-press", 5],
    ["machine-lateral-raise", 2.5],
    ["leg-extension", 2.5],
    ["cable-seated-row", 2.5],
    ["ez-bar-curl", 2.5],
    ["push-up", 0],
  ])("%s goes up by %p kg", (id, stepKg) => {
    expect(start(id).stepKg).toBe(stepKg);
  });

  test("an own exercise with a duration is timed", () => {
    expect(routineExercise(own({ metric: "duration" }))).toMatchObject({
      catalogId: null,
      ownId: "own-1",
      name: "My exercise",
      timed: true,
      repsMin: 30,
      repsMax: 60,
      restSeconds: 60,
      stepKg: 0,
    });
  });

  test("an own exercise with a weight has the step of its equipment", () => {
    const made = routineExercise(own({ metric: "weight", equipment: ["dumbbell"], muscles: null }));
    expect(made).toMatchObject({ timed: false, restSeconds: 75, stepKg: 2, muscles: null });
    expect(routineExercise(own({ metric: "reps", equipment: ["dumbbell"] })).stepKg).toBe(0);
  });

  test("changing a routine leaves the catalog as it is", () => {
    start("barbell-bench-press").muscles?.main.push("neck");
    expect(exercise("barbell-bench-press").primary).toEqual(["chest"]);
  });
});

describe("similar", () => {
  test("starts with the same lift on other equipment, without the lift itself", () => {
    const found = ids(similar("barbell-bench-press"));
    expect(found[0]).toBe("dumbbell-bench-press");
    expect(found).not.toContain("barbell-bench-press");
  });

  test("leaves room for other lifts when the family is large", () => {
    const found = ids(similar("barbell-bench-press"));
    expect(found).toHaveLength(12);
    expect(found).toContain("machine-chest-press");
    expect(found).toContain("push-up");
  });

  test("the family comes first, then the others", () => {
    for (const { id } of CATALOG) {
      const inFamily = similar(id).map((other) => familyOf(other.id) === familyOf(id));
      expect(inFamily).toEqual([...inFamily].sort((a, b) => Number(b) - Number(a)));
    }
  });

  test("an exercise of one joint is not like a big lift that has no movement either", () => {
    const found = ids(similar("leg-extension"));
    expect(found).toContain("leg-press");
    expect(found).not.toContain("dumbbell-devil-press");
  });

  test("every result shares a main muscle and the category, once and never itself", () => {
    for (const each of CATALOG) {
      const found = similar(each.id);
      expect(found).not.toContain(each);
      expect(new Set(found).size).toBe(found.length);
      expect(
        found.filter(
          (other) =>
            other.category !== each.category ||
            !other.primary.some((muscle) => each.primary.includes(muscle)),
        ),
      ).toEqual([]);
    }
  });

  test("gives as many as asked for, and none for an unknown exercise", () => {
    expect(ids(similar("barbell-bench-press", 1))).toEqual(["dumbbell-bench-press"]);
    expect(similar("barbell-bench-press", 5)).toHaveLength(5);
    expect(similar("no-such-exercise")).toEqual([]);
  });
});

describe("buildRoutine", () => {
  test("without equipment it uses none, and names the muscles it had to leave out", () => {
    const { exercises, noExercise } = buildRoutine(["chest", "biceps", "quads"], 45, "none");
    expect(exercises.length).toBeGreaterThan(0);
    expect(exercises.filter((each) => each.equipment.length > 0)).toEqual([]);
    expect(noExercise).toEqual(["biceps"]);
  });

  test("with dumbbells it uses nothing but dumbbells and a bench", () => {
    const allowed = ["dumbbell", "bench", "adjustable-bench"];
    const used = everyRoutine()
      .filter(({ kit }) => kit === "dumbbells")
      .flatMap(({ exercises }) => exercises.flatMap((each) => each.equipment));
    expect(used).toContain("dumbbell");
    expect(used.filter((item) => !allowed.includes(item))).toEqual([]);
  });

  test("names the muscles that don't fit in the time", () => {
    const muscles: Muscle[] = ["chest", "lats", "quads", "hamstrings", "calves", "biceps"];
    const { exercises, noTime, noExercise } = buildRoutine(muscles, 30, "gym");
    expect(noTime).toContain("biceps");
    expect(noExercise).toEqual([]);
    expect(exercises.some((each) => each.primary.includes("biceps"))).toBe(false);
    expect(buildRoutine(muscles, 60, "gym").noTime).toEqual([]);
  });

  test("a muscle is trained, out of time or without an exercise, and only one of them", () => {
    for (const { muscles, exercises, noTime, noExercise } of everyRoutine()) {
      const trained = muscles.filter((m) => exercises.some((each) => each.primary.includes(m)));
      expect([...trained, ...noTime, ...noExercise].sort()).toEqual([...muscles].sort());
    }
  });

  test("no two exercises are of the same family", () => {
    for (const { exercises } of everyRoutine()) {
      const families = exercises.map((each) => familyOf(each.id));
      expect(new Set(families).size).toBe(families.length);
    }
  });

  test("big lifts come first, then exercises of one joint, then the trunk", () => {
    expect(ids(buildRoutine(["abs", "side-delts", "chest"], 30, "gym").exercises)).toEqual([
      "barbell-bench-press",
      "dumbbell-shoulder-press",
      "plank",
    ]);
    const { exercises } = buildRoutine(["calves", "abs", "quads"], 45, "gym");
    expect(exercises[0]?.id).toBe("barbell-back-squat");
    expect(exercises.at(-1)?.primary).toContain("abs");
  });

  test("a muscle that helped in a movement gets another movement next", () => {
    const { exercises } = buildRoutine(["chest", "triceps"], 45, "gym");
    expect(ids(exercises)).toContain("triceps-dip");
    expect(ids(exercises)).not.toContain("chest-dip");
  });

  test("legs get another lift before an exercise for the trunk", () => {
    const { exercises } = buildRoutine(["quads", "glutes", "hamstrings"], 60, "gym");
    expect(ids(exercises)).not.toContain("superman");
  });

  test("the time is never over", () => {
    for (const { exercises, minutes } of everyRoutine()) {
      expect(routineMinutes(exercises.map(routineExercise))).toBeLessThanOrEqual(minutes);
    }
  });

  test("with enough muscles the time is nearly full", () => {
    for (const minutes of MINUTES) {
      const { exercises } = buildRoutine(["chest", "lats", "quads", "biceps"], minutes, "gym");
      const left = minutes - routineMinutes(exercises.map(routineExercise));
      expect(left).toBeLessThan(routineMinutes([start("barbell-bench-press")]));
    }
  });

  test("no muscles give an empty routine", () => {
    expect(buildRoutine([], 45, "gym")).toEqual({ exercises: [], noTime: [], noExercise: [] });
  });
});

describe("shorten", () => {
  const routine = [
    "barbell-back-squat",
    "barbell-bench-press",
    "cable-seated-row",
    "dumbbell-curl",
    "plank",
  ].map(start);

  test("counts 40 seconds and the rest for a set, and a minute for each exercise", () => {
    expect(routineMinutes([start("barbell-bench-press")])).toBe(9);
    expect(routineMinutes([])).toBe(0);
  });

  test("drops exercises from the end until the rest fits", () => {
    expect(shorten(routine, 60)).toEqual(routine);
    expect(shorten(routine, 30)).toEqual(routine.slice(0, 3));
  });

  test("keeps the first two exercises and their rest, and at least 2 sets", () => {
    const short = shorten(routine, 5);
    expect(short).toEqual(routine.slice(0, 2).map((each) => ({ ...each, sets: 2 })));
  });

  test("takes sets from the last exercise first, and no more than needed", () => {
    expect(shorten(routine, 16).map((each) => each.sets)).toEqual([3, 2]);
  });

  test("never adds a set, and keeps the three main sets of 5/3/1", () => {
    const main: RoutineExercise = {
      ...start("barbell-back-squat"),
      program: { kind: "w531" },
    };
    const single: RoutineExercise = { ...start("barbell-bench-press"), sets: 1 };
    expect(shorten([main, single], 5).map((each) => each.sets)).toEqual([3, 1]);
  });

  test("leaves the routine as it was", () => {
    const before = structuredClone(routine);
    shorten(routine, 5);
    expect(routine).toEqual(before);
  });
});
