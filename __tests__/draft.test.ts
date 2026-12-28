import { byId } from "../src/catalog/types";
import { addExercises, moveExercise, removeExercise, toggleSuperset } from "../src/core/draft";
import { routineExercise } from "../src/core/routineTypes";
import type { RoutineExercise } from "../src/core/routineTypes";

const named = (name: string, supersetGroup: number | null = null): RoutineExercise => ({
  ...routineExercise(byId("barbell-bench-press")!),
  name,
  supersetGroup,
});

const list = [named("A"), named("B", 1), named("C", 1), named("D")];

const names = (exercises: RoutineExercise[]) => exercises.map((exercise) => exercise.name);
const groups = (exercises: RoutineExercise[]) =>
  exercises.map((exercise) => exercise.supersetGroup);

const own: RoutineExercise = {
  ...routineExercise({
    id: "6f1c1d5e-2b7a-4c39-9a54-0d8e7f3b2a10",
    name: "Plate raise",
    muscles: null,
    equipment: ["weight-plate"],
    metric: "weight",
  }),
};

describe("moveExercise", () => {
  it.each([1, 2])("moves the superset down as a pair from index %i", (index) => {
    const moved = moveExercise(list, index, 1);
    expect(names(moved)).toEqual(["A", "D", "B", "C"]);
    expect(groups(moved)).toEqual([null, null, 1, 1]);
  });

  it("moves an exercise up over the whole superset", () => {
    expect(names(moveExercise(list, 3, -1))).toEqual(["A", "D", "B", "C"]);
  });

  it("moves an exercise down over the whole superset", () => {
    expect(names(moveExercise(list, 0, 1))).toEqual(["B", "C", "A", "D"]);
  });

  it("changes nothing at either end", () => {
    expect(moveExercise(list, 0, -1)).toEqual(list);
    expect(moveExercise(list, 3, 1)).toEqual(list);
  });
});

describe("removeExercise", () => {
  it("leaves the partner of a removed exercise alone", () => {
    const left = removeExercise(list, 1);
    expect(names(left)).toEqual(["A", "C", "D"]);
    expect(groups(left)).toEqual([null, null, null]);
  });
});

describe("toggleSuperset", () => {
  it("changes nothing when the next exercise already has a partner", () => {
    expect(toggleSuperset(list, 0)).toEqual(list);
  });

  it.each([1, 2])("takes a superset apart from index %i", (index) => {
    expect(groups(toggleSuperset(list, index))).toEqual([null, null, null, null]);
  });

  it("joins with the next exercise under a number that is not used", () => {
    const five = [named("A", 1), named("B", 1), named("C"), named("D"), named("E")];
    expect(groups(toggleSuperset(five, 2))).toEqual([1, 1, 2, 2, null]);
  });

  it("changes nothing on the last exercise", () => {
    expect(toggleSuperset(list, 3)).toEqual(list);
  });
});

describe("addExercises", () => {
  it("adds at the end, in the order given", () => {
    const added = addExercises(list, [routineExercise(byId("plank")!), own]);
    expect(names(added)).toEqual(["A", "B", "C", "D", "Plank", "Plate raise"]);
    expect(added[4]).toMatchObject({ repsMin: 30, repsMax: 60, timed: true });
  });

  it("moves an own exercise like the others", () => {
    const added = addExercises(list, [own]);
    expect(added[4]?.catalogId).toBeNull();
    expect(names(moveExercise(added, 4, -1))).toEqual(["A", "B", "C", "Plate raise", "D"]);
  });

  it("does not join what is added to a superset of the list", () => {
    const added = addExercises(list, [named("E", 1), named("F", 1)]);
    expect(groups(added)).toEqual([null, 1, 1, null, null, null]);
  });
});

describe("an imported list", () => {
  it.each([
    ["a group of one", [named("A", 7), named("B"), named("C")]],
    ["a pair that does not stand together", [named("A", 7), named("B"), named("C", 7)]],
  ])("loses %s", (_, imported) => {
    expect(groups(moveExercise(imported, 0, -1))).toEqual([null, null, null]);
    expect(groups(removeExercise(imported, 1))).toEqual([null, null]);
    expect(groups(addExercises(imported, []))).toEqual([null, null, null]);
    expect(groups(toggleSuperset(imported, 2))).toEqual([null, null, null]);
  });

  it("keeps the first two of a group of three as a pair", () => {
    const three = [named("A", 7), named("B", 7), named("C", 7)];
    expect(groups(addExercises(three, []))).toEqual([7, 7, null]);
    expect(groups(moveExercise(three, 2, -1))).toEqual([null, 7, 7]);
    expect(groups(removeExercise(three, 0))).toEqual([null, null]);
  });
});

it.each([-1, 4, 1.5])("changes nothing at index %d", (index) => {
  expect(removeExercise(list, index)).toEqual(list);
  expect(moveExercise(list, index, 1)).toEqual(list);
  expect(moveExercise(list, index, -1)).toEqual(list);
  expect(toggleSuperset(list, index)).toEqual(list);
});

it("never changes the list it gets", () => {
  const before = structuredClone(list);
  for (let index = 0; index < list.length; index++) {
    removeExercise(list, index);
    moveExercise(list, index, 1);
    moveExercise(list, index, -1);
    toggleSuperset(list, index);
  }
  addExercises(list, [own]);
  expect(list).toEqual(before);
});

/** The same numbers from 0 to 1 on every run (mulberry32). */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every group stands on exactly two neighbors. */
function expectPairs(exercises: RoutineExercise[]) {
  const all = groups(exercises);
  for (const group of new Set(all.filter((found) => found !== null))) {
    const first = all.indexOf(group);
    expect(all.filter((found) => found === group)).toHaveLength(2);
    expect(all[first + 1]).toBe(group);
  }
}

it("keeps every exercise and every pair through 5,000 random edits", () => {
  const random = seeded(20261228);
  const below = (count: number) => Math.floor(random() * count);
  let made = 0;
  const fresh = (group: number | null = null) => named(`e${made++}`, group);
  let current: RoutineExercise[] = [];

  for (let edit = 0; edit < 5000; edit++) {
    // Now and then a list as an import could bring it, with any groups
    if (edit % 250 === 0) {
      current = Array.from({ length: below(8) }, () => fresh(random() < 0.5 ? below(4) : null));
    }
    const before = structuredClone(current);
    const index = below(current.length + 2) - 1;
    const kind = current.length > 12 ? 1 : below(4);
    const added = kind === 0 ? Array.from({ length: below(3) }, () => fresh()) : [];
    const next =
      kind === 0
        ? addExercises(current, added)
        : kind === 1
          ? removeExercise(current, index)
          : kind === 2
            ? moveExercise(current, index, random() < 0.5 ? -1 : 1)
            : toggleSuperset(current, index);

    expect(current).toEqual(before);
    if (kind !== 0 && !current[index]) {
      expect(next).toEqual(before);
    } else {
      const removed = kind === 1 ? [current[index]!.name] : [];
      const expected = names([...current, ...added]).filter((name) => !removed.includes(name));
      expect(names(next).sort()).toEqual(expected.sort());
      expectPairs(next);
    }
    current = next;
  }
});

it("moves the right one of an object that is in the list twice", () => {
  const twice = named("A");
  const list = [twice, named("B"), twice];
  expect(moveExercise(list, 2, -1)).toEqual([twice, twice, list[1]]);
});
