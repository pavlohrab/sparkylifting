import { byId, CATALOG, MUSCLES } from "../src/catalog/types";
import type { CatalogExercise, Muscle } from "../src/catalog/types";
import { biomech } from "../src/core/biomech";
import { NO_BODY } from "../src/core/body";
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
const ids = (list: readonly CatalogExercise[]): string[] => list.map((each) => each.id);

/** The full list of each exercise, made once, because going through the catalog takes seconds. */
const lists = new Map<string, readonly CatalogExercise[]>();
const similarTo = (id: string): readonly CatalogExercise[] => {
  const list = lists.get(id) ?? Object.freeze(similar(id, NO_BODY));
  lists.set(id, list);
  return list;
};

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
  ["hamstrings", "glutes"],
  ["hamstrings", "quads"],
  ["adductors", "quads"],
  ["adductors", "hamstrings"],
  ["chest", "triceps", "front-delts"],
  ["chest", "front-delts", "side-delts", "triceps"],
  ["abs", "side-delts", "chest"],
  ["chest", "lats", "quads", "hamstrings", "side-delts", "biceps", "triceps", "calves", "abs"],
];
const everyRoutine = () =>
  CHOICES.flatMap((muscles) =>
    MINUTES.flatMap((minutes) =>
      KITS.map((kit) => ({
        muscles,
        minutes,
        kit,
        ...buildRoutine(muscles, minutes, kit, NO_BODY),
      })),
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

  test.each([
    ["dumbbell-farmers-walk", 2],
    ["kettlebell-overhead-carry", 4],
    ["sandbag-bear-hug-carry", 2.5],
    ["sled-push", 5],
    ["plate-pinch", 2.5],
    ["weighted-plank", 2.5],
  ])("counts %s in seconds and goes up by %p kg", (id, stepKg) => {
    expect(start(id)).toMatchObject({
      timed: true,
      repsMin: 30,
      repsMax: 60,
      restSeconds: 60,
      stepKg,
    });
  });

  test("every timed exercise with a weight has a step", () => {
    const steps = CATALOG.filter((each) => each.metrics.includes("weight"))
      .map((each) => routineExercise(each))
      .filter((each) => each.timed)
      .map((each) => [each.catalogId, each.stepKg]);
    expect(Object.fromEntries(steps)).toEqual({
      "backward-sled-drag": 5,
      "dumbbell-farmers-walk": 2,
      "dumbbell-single-arm-overhead-carry": 2,
      "dumbbell-suitcase-carry": 2,
      "forward-sled-drag": 5,
      "kettlebell-farmers-walk": 4,
      "kettlebell-overhead-carry": 4,
      "kettlebell-rack-carry": 4,
      "kettlebell-suitcase-carry": 4,
      "plate-pinch": 2.5,
      "sandbag-bear-hug-carry": 2.5,
      "sled-pull": 5,
      "sled-push": 5,
      "trap-bar-farmers-walk": 2.5,
      "weighted-plank": 2.5,
    });
  });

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
    const found = ids(similar("barbell-bench-press", NO_BODY));
    expect(found[0]).toBe("dumbbell-bench-press");
    expect(found).not.toContain("barbell-bench-press");
  });

  test("leaves room for other lifts when the family is large", () => {
    const found = ids(similar("barbell-bench-press", NO_BODY));
    expect(found).toHaveLength(12);
    expect(found).toContain("machine-chest-press");
    expect(found).toContain("push-up");
  });

  test("common lifts come first, and rare versions of the same exercise after them", () => {
    for (const { id } of CATALOG) {
      // The first one has a rule of its own
      const common = similarTo(id)
        .slice(1)
        .map(({ rank }) => rank > 0);
      expect(common).toEqual([...common].sort((a, b) => Number(b) - Number(a)));
    }
    const found = ids(similar("machine-chest-press", NO_BODY));
    expect(found.indexOf("barbell-bench-press")).toBeLessThan(
      found.indexOf("band-seated-chest-press"),
    );
  });

  test("among common lifts the same exercise on other equipment comes first", () => {
    expect(ids(similar("cable-lateral-raise", NO_BODY, 2))).toEqual([
      "dumbbell-lateral-raise",
      "machine-lateral-raise",
    ]);
  });

  test("the first one is free when the equipment is taken, if the movement has such a one", () => {
    const benches = ["bench", "adjustable-bench"];
    const taken = ({ equipment }: CatalogExercise) => {
      const main = equipment.filter((item) => !benches.includes(item));
      return main.length ? main : equipment;
    };
    const wrong = CATALOG.filter((each) => {
      const isFree = (other: CatalogExercise) =>
        !other.equipment.some((item) => taken(each).includes(item));
      const hasFree = CATALOG.some(
        (other) =>
          other !== each &&
          other.category === each.category &&
          other.pattern === each.pattern &&
          (each.pattern !== null || other.mechanic === each.mechanic) &&
          other.primary.some((muscle) => each.primary.includes(muscle)) &&
          isFree(other),
      );
      const [first] = similarTo(each.id);
      return hasFree && !(first && isFree(first) && first.pattern === each.pattern);
    });
    expect(ids(wrong)).toEqual([]);
  });

  test("nothing in the list is harder, unless there is nothing else", () => {
    const order = ["beginner", "intermediate", "expert"];
    const wrong = CATALOG.filter(({ id }) => {
      const most = order.indexOf(biomech(id).level ?? "intermediate");
      const harder = similarTo(id).filter((o) => order.indexOf(biomech(o.id).level ?? "") > most);
      return harder.length > 0 && harder.length < similarTo(id).length;
    });
    expect(ids(wrong)).toEqual([]);
    expect(ids(similar("seated-leg-curl", NO_BODY))).not.toContain("nordic-hamstring-curl");
    expect(ids(similar("lying-leg-curl", NO_BODY))).not.toContain("nordic-hamstring-curl");
  });

  test("a shorter list is the start of the longer one", () => {
    for (const { id } of CATALOG) {
      expect(ids(similar(id, NO_BODY, 3))).toEqual(ids(similarTo(id)).slice(0, 3));
    }
  });

  test("an exercise of one joint is not like a big lift that has no movement either", () => {
    const found = ids(similar("leg-extension", NO_BODY));
    expect(found).toContain("leg-press");
    expect(found).not.toContain("dumbbell-devil-press");
  });

  test("a lift of many joints is more like another one than like an exercise of one joint", () => {
    const found = ids(similar("hanging-knee-raise", NO_BODY));
    expect(found).toContain("lying-leg-raise");
    expect(found).not.toContain("crunch");
  });

  test("every result shares a main muscle and the category, once and never itself", () => {
    for (const each of CATALOG) {
      const found = similarTo(each.id);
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
    expect(ids(similar("barbell-bench-press", NO_BODY, 1))).toEqual(["dumbbell-bench-press"]);
    expect(similar("barbell-bench-press", NO_BODY, 5)).toHaveLength(5);
    expect(similar("no-such-exercise", NO_BODY)).toEqual([]);
  });
});

describe("buildRoutine", () => {
  test("without equipment it uses none, and names the muscles it had to leave out", () => {
    const { exercises, noExercise } = buildRoutine(
      ["chest", "biceps", "quads"],
      45,
      "none",
      NO_BODY,
    );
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
    const { exercises, noTime, noExercise } = buildRoutine(muscles, 30, "gym", NO_BODY);
    expect(noTime).toContain("biceps");
    expect(noExercise).toEqual([]);
    expect(exercises.some((each) => each.primary.includes("biceps"))).toBe(false);
    expect(buildRoutine(muscles, 60, "gym", NO_BODY).noTime).toEqual([]);
  });

  test("has at most one deadlift, and the Romanian one with a back squat", () => {
    for (const { exercises } of everyRoutine()) {
      const deadlifts = ids(exercises).filter((id) => id.includes("deadlift"));
      expect(deadlifts.length).toBeLessThanOrEqual(1);
      if (ids(exercises).includes("barbell-back-squat")) {
        expect(deadlifts.filter((id) => !id.includes("romanian"))).toEqual([]);
      }
    }
    expect(ids(buildRoutine(["hamstrings"], 45, "gym", NO_BODY).exercises)).toContain(
      "barbell-deadlift",
    );
    expect(ids(buildRoutine(["hamstrings", "quads"], 45, "gym", NO_BODY).exercises)).toEqual(
      expect.arrayContaining(["barbell-romanian-deadlift", "barbell-back-squat"]),
    );
  });

  test("a hinge is no exercise for the quads", () => {
    for (const minutes of MINUTES) {
      const { exercises } = buildRoutine(["quads"], minutes, "gym", NO_BODY);
      expect(exercises.filter(({ pattern }) => pattern === "hinge")).toEqual([]);
    }
    expect(ids(buildRoutine(["quads"], 45, "gym", NO_BODY).exercises)).toEqual([
      "barbell-back-squat",
      "leg-press",
      "dumbbell-bulgarian-split-squat",
      "leg-extension",
    ]);
  });

  test("has nothing that only an expert can do", () => {
    expect(biomech("nordic-hamstring-curl").level).toBe("expert");
    const used = everyRoutine().flatMap(({ exercises }) => ids(exercises));
    expect(used.filter((id) => biomech(id).level === "expert")).toEqual([]);
    expect(buildRoutine(["hamstrings"], 45, "none", NO_BODY)).toEqual({
      exercises: [],
      noTime: [],
      noExercise: ["hamstrings"],
    });
  });

  test("has at most one lunge and three presses", () => {
    for (const { exercises } of everyRoutine()) {
      const patterns = exercises.map(({ pattern }) => pattern);
      expect(patterns.filter((each) => each === "lunge").length).toBeLessThanOrEqual(1);
      expect(patterns.filter((each) => each?.endsWith("-push")).length).toBeLessThanOrEqual(3);
    }
  });

  test("one muscle gets four exercises when there is time", () => {
    expect(buildRoutine(["chest"], 60, "gym", NO_BODY).exercises).toHaveLength(4);
  });

  test("a muscle that the lift of another one trains waits for the second round", () => {
    expect(ids(buildRoutine(["quads", "glutes", "chest"], 30, "gym", NO_BODY).exercises)).toEqual([
      "barbell-bench-press",
      "barbell-back-squat",
      "leg-extension",
    ]);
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
    expect(ids(buildRoutine(["abs", "side-delts", "chest"], 30, "gym", NO_BODY).exercises)).toEqual(
      ["barbell-bench-press", "dumbbell-shoulder-press", "plank"],
    );
    const { exercises } = buildRoutine(["calves", "abs", "quads"], 45, "gym", NO_BODY);
    expect(exercises[0]?.id).toBe("barbell-back-squat");
    expect(exercises.at(-1)?.primary).toContain("abs");
  });

  test("chooses no pull-up, chin-up or dip, and for the triceps no other dip or push-up", () => {
    const hard = ["pull-up", "chin-up", "chest-dip", "triceps-dip", "bench-dip"];
    const used = everyRoutine().flatMap(({ exercises }) => ids(exercises));
    expect(used.filter((id) => hard.includes(id) || familyOf(id)?.endsWith("dip"))).toEqual([]);
    const forTriceps = everyRoutine()
      .filter(({ muscles }) => muscles.includes("triceps"))
      .flatMap(({ exercises }) => exercises.filter(({ primary }) => primary.includes("triceps")));
    expect(new Set(ids(forTriceps))).toEqual(
      new Set([
        "barbell-close-grip-bench-press",
        "cable-triceps-pushdown",
        "cable-overhead-triceps-extension",
        "dumbbell-overhead-triceps-extension",
      ]),
    );
    expect(ids(buildRoutine(["lats"], 45, "gym", NO_BODY).exercises)).toContain("lat-pulldown");
  });

  test("has at most two exercises that bend at the hip for the back of the body", () => {
    const BENDS = /deadlift|swing|back-extension|good-morning/;
    const backs: Muscle[][] = [
      ["hamstrings", "lower-back"],
      ["glutes", "hamstrings", "lower-back"],
      ["lower-back", "hamstrings", "glutes"],
    ];
    const routines = [
      ...everyRoutine(),
      ...backs.flatMap((muscles) => KITS.map((kit) => buildRoutine(muscles, 60, kit, NO_BODY))),
    ];
    const bending = routines.map(({ exercises }) => ids(exercises).filter((id) => BENDS.test(id)));
    expect(bending.filter((found) => found.length > 2)).toEqual([]);
  });

  test("legs get another lift before an exercise for the trunk", () => {
    const { exercises } = buildRoutine(["quads", "glutes", "hamstrings"], 60, "gym", NO_BODY);
    expect(ids(exercises)).not.toContain("superman");
  });

  test("the time is never over", () => {
    for (const { exercises, minutes } of everyRoutine()) {
      expect(routineMinutes(exercises.map(routineExercise))).toBeLessThanOrEqual(minutes);
    }
  });

  test("with enough muscles the time is nearly full", () => {
    for (const minutes of MINUTES) {
      const { exercises } = buildRoutine(
        ["chest", "lats", "quads", "biceps"],
        minutes,
        "gym",
        NO_BODY,
      );
      const left = minutes - routineMinutes(exercises.map(routineExercise));
      expect(left).toBeLessThan(routineMinutes([start("barbell-bench-press")]));
    }
  });

  test("no muscles give an empty routine", () => {
    expect(buildRoutine([], 45, "gym", NO_BODY)).toEqual({
      exercises: [],
      noTime: [],
      noExercise: [],
    });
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
    expect(shorten(routine, 60, NO_BODY)).toEqual(routine);
    expect(shorten(routine, 30, NO_BODY)).toEqual(routine.slice(0, 3));
  });

  test("keeps the first two exercises and their rest, and at least 2 sets", () => {
    const short = shorten(routine, 5, NO_BODY);
    expect(short).toEqual(routine.slice(0, 2).map((each) => ({ ...each, sets: 2 })));
  });

  test("takes sets from the last exercise first, and no more than needed", () => {
    expect(shorten(routine, 16, NO_BODY).map((each) => each.sets)).toEqual([3, 2]);
  });

  test("never adds a set, and keeps the three main sets of 5/3/1", () => {
    const main: RoutineExercise = {
      ...start("barbell-back-squat"),
      program: { kind: "w531" },
    };
    const single: RoutineExercise = { ...start("barbell-bench-press"), sets: 1 };
    expect(shorten([main, single], 5, NO_BODY).map((each) => each.sets)).toEqual([3, 1]);
  });

  const change = (id: string, values: Partial<RoutineExercise>): RoutineExercise => ({
    ...start(id),
    ...values,
  });

  test("a superset that lost its partner is none any more", () => {
    const pair = [
      ...routine.slice(0, 2),
      change("cable-seated-row", { supersetGroup: 1 }),
      change("dumbbell-curl", { supersetGroup: 1 }),
    ];
    expect(shorten(pair, 60, NO_BODY)).toEqual(pair);
    const short = shorten(pair, 30, NO_BODY);
    expect(short).toHaveLength(3);
    expect(short[2]?.supersetGroup).toBeNull();
  });

  test("a superset loses one set from each", () => {
    const pair = routine.slice(0, 2).map((each) => ({ ...each, supersetGroup: 1 }));
    expect(shorten(pair, 17, NO_BODY).map((each) => each.sets)).toEqual([2, 2]);
    expect(shorten(pair, 17, NO_BODY).map((each) => each.supersetGroup)).toEqual([1, 1]);
  });

  test("the lifts of a program stay with all their sets, wherever they are", () => {
    const main = change("barbell-back-squat", { sets: 5, program: { kind: "t1" } });
    const last = change("cable-seated-row", { program: { kind: "t3" } });
    const mixed = [main, start("barbell-bench-press"), start("dumbbell-curl"), last];
    const short = shorten(mixed, 5, NO_BODY);
    expect(short).toEqual([main, { ...start("barbell-bench-press"), sets: 2 }, last]);
    // Nothing more may go, so the caller has to compare
    expect(routineMinutes(short)).toBeGreaterThan(5);
  });

  test("a superset with a lift of a program keeps its sets", () => {
    const pair = [
      change("barbell-back-squat", { supersetGroup: 1, program: { kind: "t2" } }),
      change("pull-up", { supersetGroup: 1 }),
    ];
    expect(shorten(pair, 5, NO_BODY)).toEqual(pair);
  });

  test("leaves the routine as it was", () => {
    const before = structuredClone(routine);
    shorten(routine, 5, NO_BODY);
    expect(routine).toEqual(before);
  });
});
