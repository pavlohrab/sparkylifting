import { byId, CATALOG, MUSCLES } from "../src/catalog/types";
import type { CatalogExercise, Muscle } from "../src/catalog/types";
import { biomech } from "../src/core/biomech";
import { NO_BODY } from "../src/core/body";
import { fewest, suggest } from "../src/core/build";
import { familyOf } from "../src/core/variations";

const exercise = (id: string): CatalogExercise => {
  const found = byId(id);
  if (!found) throw new Error(`${id} is not in the catalog`);
  return found;
};
const ids = (list: CatalogExercise[]): string[] => list.map((each) => each.id);
const patterns = (list: CatalogExercise[]) => list.map((each) => each.pattern);

const KITS = ["gym", "dumbbells", "none"] as const;

const CHOICES: Muscle[][] = [
  ...MUSCLES.map((muscle) => [muscle]),
  ...MUSCLES.flatMap((one, at) => MUSCLES.slice(at + 1).map((other) => [one, other])),
  ...MUSCLES.slice(2).map((muscle, at) => [...MUSCLES.slice(at, at + 2), muscle]),
];
const everyFewest = () =>
  CHOICES.flatMap((muscles) =>
    KITS.map((kit) => ({ muscles, kit, ...fewest(muscles, kit, NO_BODY) })),
  );

const setsFor = (muscle: Muscle, list: { id: string; sets: number }[]): number =>
  list.reduce((sum, { id, sets }) => {
    const { primary, secondary } = exercise(id);
    return sum + (primary.includes(muscle) ? sets : secondary.includes(muscle) ? sets / 2 : 0);
  }, 0);

/** The rules that hold for every workout we choose. */
function expectGoTogether(lifts: CatalogExercise[]): void {
  const count = (pattern: RegExp) => patterns(lifts).filter((p) => p && pattern.test(p)).length;
  const deadlifts = ids(lifts).filter((id) => id.includes("deadlift"));
  expect(deadlifts.length).toBeLessThanOrEqual(1);
  if (ids(lifts).includes("barbell-back-squat")) {
    expect(deadlifts.filter((id) => !id.includes("romanian"))).toEqual([]);
  }
  expect(count(/^lunge$/)).toBeLessThanOrEqual(1);
  expect(count(/-push$/)).toBeLessThanOrEqual(3);
  expect(
    ids(lifts).filter((id) => /deadlift|swing|back-extension|good-morning/.test(id)).length,
  ).toBeLessThanOrEqual(2);
  expect(new Set(ids(lifts).map(familyOf)).size).toBe(lifts.length);
}
const NOT_CHOSEN = ["pull-up", "chin-up", "chest-dip", "triceps-dip", "bench-dip"];
const tooHard = (lifts: CatalogExercise[]) =>
  ids(lifts).filter((id) => NOT_CHOSEN.includes(id) || biomech(id).level === "expert");

describe("suggest", () => {
  const WATCHED: Muscle[] = ["chest", "side-delts", "lats", "upper-back", "biceps", "hamstrings"];
  const ROUTINES = [
    [],
    ["barbell-bench-press"],
    ["barbell-back-squat", "barbell-bench-press"],
    ["dumbbell-curl", "plank"],
    ["barbell-deadlift", "lat-pulldown", "dumbbell-shoulder-press"],
    ["barbell-bench-press", "machine-chest-press", "dumbbell-shoulder-press"],
    ["leg-press", "dumbbell-walking-lunge", "barbell-romanian-deadlift", "cable-seated-row"],
  ];
  const BIG = [
    "squat",
    "hinge",
    "lunge",
    "horizontal-push",
    "vertical-push",
    "horizontal-pull",
    "vertical-pull",
  ];

  test("gives as many compound lifts as asked for, and none that the routine has", () => {
    for (const routine of ROUTINES) {
      const lifts = suggest(routine, WATCHED, 4, NO_BODY);
      expect(lifts).toHaveLength(4);
      expect(lifts.filter(({ mechanic }) => mechanic !== "compound")).toEqual([]);
      expect(ids(lifts).filter((id) => routine.includes(id))).toEqual([]);
      expect(new Set(lifts).size).toBe(4);
    }
    expect(suggest([], WATCHED, 2, NO_BODY)).toHaveLength(2);
    expect(suggest([], WATCHED, 0, NO_BODY)).toEqual([]);
  });

  test("while a movement is missing, no movement comes twice", () => {
    for (const watched of [[], WATCHED, [...MUSCLES]]) {
      for (const routine of ROUTINES) {
        const had = new Set(routine.map((id) => exercise(id).pattern));
        const missing = BIG.filter((pattern) => !had.has(pattern as CatalogExercise["pattern"]));
        const first = patterns(suggest(routine, watched, missing.length, NO_BODY));
        expect([...first].sort()).toEqual([...missing].sort());
      }
    }
  });

  test("a movement that trains more new muscles comes first", () => {
    const routine = ["barbell-back-squat", "barbell-bench-press"];
    expect(ids(suggest(routine, WATCHED, 4, NO_BODY))).toEqual([
      "lat-pulldown",
      "cable-seated-row",
      "barbell-romanian-deadlift",
      "dumbbell-shoulder-press",
    ]);
    // The pulldown trains neither the chest nor the triceps
    expect(ids(suggest(["lat-pulldown"], WATCHED, 1, NO_BODY))).toEqual(["barbell-bench-press"]);
  });

  test("keeps the rules together with the routine", () => {
    for (const routine of ROUTINES) {
      expectGoTogether([...routine.map(exercise), ...suggest(routine, WATCHED, 4, NO_BODY)]);
    }
  });

  test("a pull-up can come, and nothing for an expert", () => {
    // The pulldowns are in the routine, so another vertical pull is one that hangs
    const everything = CATALOG.filter(({ id, rank }) => rank > 0 && !/pull-up|chin-up/.test(id));
    const vertical = everything.filter(({ pattern }) => pattern === "vertical-pull");
    expect(ids(suggest(ids(vertical), WATCHED, 20, NO_BODY))).toContain("pull-up");
    const lifts = ROUTINES.flatMap((routine) => suggest(routine, WATCHED, 20, NO_BODY));
    expect(ids(lifts).filter((id) => biomech(id).level === "expert")).toEqual([]);
  });

  test("passes over an exercise that isn't in the catalog", () => {
    expect(suggest(["own-1"], WATCHED, 4, NO_BODY)).toEqual(suggest([], WATCHED, 4, NO_BODY));
  });
});

describe("fewest", () => {
  test("every muscle gets at least 2 sets, and a helping muscle counts as half", () => {
    for (const { muscles, exercises, noExercise } of everyFewest()) {
      const short = muscles.filter((muscle) => setsFor(muscle, exercises) < 2);
      expect(short.sort()).toEqual([...noExercise].sort());
    }
  });

  test("no exercise has fewer than 2 sets, and `sets` is all of them", () => {
    for (const { exercises, sets } of everyFewest()) {
      expect(exercises.filter((each) => each.sets < 2)).toEqual([]);
      expect(sets).toBe(exercises.reduce((sum, each) => sum + each.sets, 0));
    }
  });

  test("chest, side delts and triceps take 4 sets", () => {
    const { exercises, sets, noExercise } = fewest(
      ["chest", "side-delts", "triceps"],
      "gym",
      NO_BODY,
    );
    expect(sets).toBe(4);
    expect(noExercise).toEqual([]);
    expect(exercises).toHaveLength(2);
  });

  test("a second set of an exercise comes before another exercise that helps as much", () => {
    const { exercises } = fewest(["abs", "obliques", "hip-flexors"], "gym", NO_BODY);
    expect(exercises).toEqual([{ id: "dead-bug", sets: 4 }]);
  });

  test("no exercise can go, and no set, without a muscle getting too little", () => {
    for (const { muscles, exercises, noExercise } of everyFewest()) {
      const wanted = muscles.filter((muscle) => !noExercise.includes(muscle));
      const enough = (list: typeof exercises) =>
        wanted.every((muscle) => setsFor(muscle, list) >= 2);
      for (const each of exercises) {
        const others = exercises.filter((other) => other !== each);
        expect(enough(others)).toBe(false);
        if (each.sets > 2)
          expect(enough([...others, { ...each, sets: each.sets - 1 }])).toBe(false);
      }
    }
  });

  test("keeps the rules of a built routine", () => {
    for (const { exercises } of everyFewest()) {
      const lifts = exercises.map(({ id }) => exercise(id));
      expectGoTogether(lifts);
      expect(tooHard(lifts)).toEqual([]);
    }
  });

  test("uses only the equipment, and names the muscles that have no exercise", () => {
    const bare = fewest(["chest", "biceps"], "none", NO_BODY);
    expect(bare.exercises).toEqual([{ id: "push-up", sets: 2 }]);
    expect(bare.noExercise).toEqual(["biceps"]);
    const allowed = ["dumbbell", "bench", "adjustable-bench"];
    const used = everyFewest()
      .filter(({ kit }) => kit === "dumbbells")
      .flatMap(({ exercises }) => exercises.flatMap(({ id }) => exercise(id).equipment));
    expect(used.filter((item) => !allowed.includes(item))).toEqual([]);
  });

  test("no muscles give nothing to do", () => {
    expect(fewest([], "gym", NO_BODY)).toEqual({ exercises: [], noExercise: [], sets: 0 });
  });
});
