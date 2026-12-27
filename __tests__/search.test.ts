import { CATALOG, byId } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { biomech } from "../src/core/biomech";
import { search } from "../src/core/search";
import type { EquipmentGroup, Filters } from "../src/core/search";

const NONE: Filters = {
  q: "",
  muscles: [],
  without: [],
  includeHelping: false,
  joints: [],
  plane: null,
  force: null,
  position: null,
  equipment: [],
  patterns: [],
  mechanic: null,
  sides: null,
};

const find = (filters: Partial<Filters>) => search({ ...NONE, ...filters });
const names = (q: string) => find({ q }).map((exercise) => exercise.name);

test.each([
  ["bench", "Barbell Bench Press"],
  ["db bench", "Dumbbell Bench Press"],
  ["rdl", "Barbell Romanian Deadlift"],
  ["lat pulldwon", "Lat Pulldown"],
  ["pec deck", "Pec Deck Fly"],
  ["pullup", "Pull-Up"],
  ["pull ups", "Pull-Up"],
  ["pull-up", "Pull-Up"],
  ["press ups", "Push-Up"],
  ["dead lift", "Barbell Deadlift"],
  ["tricpes", "Cable Triceps Pushdown"],
  ["ohp", "Barbell Overhead Press"],
  ["chest dumbbell", "Dumbbell Bench Press"],
])("%s finds %s first", (q, first) => {
  expect(names(q)[0]).toBe(first);
});

test("words in another order find the same first result", () => {
  expect(names("press bench dumbbell")[0]).toBe("Dumbbell Bench Press");
});

test("a word that fits nothing gives nothing", () => {
  expect(names("bench").length).toBeGreaterThan(0);
  expect(names("zzzz")).toEqual([]);
});

test("a word that every object has is only a word", () => {
  expect(names("bench").length).toBeGreaterThan(0);
  expect(names("constructor")).toEqual([]);
});

test("a muscle name finds every exercise where it is the main muscle", () => {
  const found = find({ q: "calves" });
  const main = CATALOG.filter((exercise) => exercise.primary.includes("calves"));
  expect(main.filter((exercise) => !found.includes(exercise))).toEqual([]);
});

test("only spaces give every exercise, the most common first", () => {
  const all = find({ q: "   " });
  expect(all).toHaveLength(CATALOG.length);
  expect(all[0]?.rank).toBe(Math.max(...CATALOG.map((exercise) => exercise.rank)));
});

test("a muscle filter leaves out the exercises where the muscle only helps", () => {
  const main = find({ muscles: ["triceps"] });
  expect(main.length).toBeGreaterThan(0);
  expect(main.every((exercise) => exercise.primary.includes("triceps"))).toBe(true);
});

test("with helping muscles, the exercises where the muscle helps come too", () => {
  const found = find({ muscles: ["triceps"], includeHelping: true });
  expect(found).toContain(byId("barbell-bench-press"));
});

test("chest without triceps never loads the triceps", () => {
  const found = find({ muscles: ["chest"], without: ["triceps"] });
  const loads = (muscles: Muscle[]) => muscles.includes("triceps");
  expect(found.length).toBeGreaterThan(0);
  expect(found.some((exercise) => loads(exercise.primary) || loads(exercise.secondary))).toBe(
    false,
  );
});

test.each<[EquipmentGroup, string]>([
  ["barbell", "barbell-curl"],
  ["barbell", "ez-bar-curl"],
  ["machine", "leg-press"],
  ["bodyweight", "push-up"],
  ["station", "pull-up"],
])("the equipment %s has %s", (group, id) => {
  expect(find({ equipment: [group] })).toContain(byId(id));
});

test("a station exercise needs nothing that you load", () => {
  const found = find({ equipment: ["station"] });
  expect(found).toContain(byId("pull-up"));
  expect(found).not.toContain(byId("barbell-bench-press"));
  expect(found).not.toContain(byId("push-up"));
});

test("the joint, plane, force and position filters follow the body rules", () => {
  const found = find({
    joints: ["Elbow flexion"],
    plane: "sagittal",
    force: "pull",
    position: "Standing",
  });
  expect(found.length).toBeGreaterThan(0);
  for (const { id } of found) {
    const body = biomech(id);
    expect(body.joints).toContain("Elbow flexion");
    expect([body.plane, body.force, body.position]).toEqual(["sagittal", "pull", "Standing"]);
  }
});

test("the movement, mechanic and side filters narrow the list", () => {
  const both = find({ patterns: ["squat"], mechanic: "compound", sides: "both" });
  const one = find({ patterns: ["squat"], mechanic: "compound", sides: "one" });
  expect(both).toContain(byId("barbell-back-squat"));
  expect(one.length).toBeGreaterThan(0);
  expect(one.every((exercise) => exercise.laterality !== "bilateral")).toBe(true);
  expect([...both, ...one].every((exercise) => exercise.pattern === "squat")).toBe(true);
});

/** Names, parts of names, typing mistakes, filters and a word that fits nothing. */
function mixedQueries(count: number): Partial<Filters>[] {
  const kinds: ((name: string) => Partial<Filters>)[] = [
    (name) => ({ q: name }),
    (name) => ({ q: name.slice(0, 4) }),
    // Two neighbouring letters swapped, so the second pass runs
    (name) => ({ q: name.slice(0, 1) + name.charAt(2) + name.charAt(1) + name.slice(3) }),
    (name) => ({ q: name.split(" ").reverse().join(" "), equipment: ["dumbbell"] }),
    () => ({ q: "qwertz uiop asdfg" }),
  ];
  return Array.from({ length: count }, (_, i) => {
    const { name } = CATALOG[(i * 37) % CATALOG.length]!;
    return kinds[i % kinds.length]!(name);
  });
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;

test("95 of 100 queries finish within 100 ms", () => {
  const LIMIT_MS = 100;
  const RUNS = 3;
  let found = 0;
  const times = mixedQueries(200).map((filters) =>
    median(
      Array.from({ length: RUNS }, () => {
        const start = performance.now();
        found += find(filters).length;
        return performance.now() - start;
      }),
    ),
  );
  expect(found).toBeGreaterThan(0);
  expect(times.filter((ms) => ms <= LIMIT_MS).length).toBeGreaterThanOrEqual(190);
}, 120_000);
