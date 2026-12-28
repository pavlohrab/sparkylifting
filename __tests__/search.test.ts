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
  ["barbell bench press", "Barbell Bench Press"],
  ["ez bar curl", "EZ Bar Curl"],
  ["hanging leg raise", "Hanging Leg Raise"],
  ["traps", "Barbell Shrug"],
  ["trapezius", "Barbell Shrug"],
  ["flies", "Dumbbell Fly"],
  ["pressups", "Push-Up"],
])("%s finds %s first", (q, first) => {
  expect(names(q)[0]).toBe(first);
});

test("without a word the common ones come first, and equal ones by name", () => {
  const sorted = [...CATALOG].sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name));
  expect(names("")).toEqual(sorted.map(({ name }) => name));
});

// On Android each call takes about 0.15 ms, and the whole list took 3,252 of them.
test("names are never compared by the rules of a language", () => {
  jest.isolateModules(() => {
    const fresh: typeof import("../src/core/search") = require("../src/core/search");
    const compare = jest.spyOn(String.prototype, "localeCompare");
    fresh.prepareSearch();
    for (const q of ["", "b", "bench", "lat pulldwon"]) fresh.search({ ...NONE, q });
    fresh.search({ ...NONE, plane: "frontal" });
    const calls = compare.mock.calls.length;
    compare.mockRestore();
    expect(calls).toBe(0);
  });
});

test.each<[string, (exercise: (typeof CATALOG)[number]) => boolean]>([
  ["compound", ({ mechanic }) => mechanic === "compound"],
  ["isolation", ({ mechanic }) => mechanic === "isolation"],
  ["hinge", ({ pattern }) => pattern === "hinge"],
  [
    "dumbbell hinge",
    ({ pattern, equipment }) => pattern === "hinge" && equipment.includes("dumbbell"),
  ],
])("%s finds the exercises of that kind, though no name has it", (q, isKind) => {
  const found = find({ q });
  expect(found.length).toBeGreaterThan(5);
  expect(found.every(isKind)).toBe(true);
  expect(found).toHaveLength(CATALOG.filter(isKind).length);
});

// "tru" is the start of `trunk`, which only says what kind an exercise is
test("a few letters of a word don't stand for a kind of exercise", () => {
  expect(names("hip tru").filter((name) => !name.includes("Hip Thrust"))).toEqual([]);
});

test.each([
  ["compo", "compound"],
  ["compoun", "compound"],
  ["isola", "isolation"],
  ["isolatio", "isolation"],
])("%s finds what %s finds, while a person types", (half, whole) => {
  expect(names(half)).toEqual(names(whole));
});

test.each<[string, (exercise: (typeof CATALOG)[number]) => boolean]>([
  ["trunk rotation", ({ pattern }) => pattern === "trunk-rotation"],
  ["anti-rotation", ({ pattern }) => pattern === "anti-rotation"],
  ["compound", ({ mechanic }) => mechanic === "compound"],
])("%s finds all of that kind, though a name has it too", (q, isKind) => {
  const found = find({ q });
  expect(CATALOG.filter((exercise) => isKind(exercise) && !found.includes(exercise))).toEqual([]);
});

test("carries finds what carry finds, as the filter calls it", () => {
  expect(names("carry").length).toBeGreaterThan(0);
  expect(names("carries")).toEqual(names("carry"));
});

test("vertical pull finds every one, though pull is also in other names", () => {
  const found = find({ q: "vertical pull" });
  expect(found[0]?.pattern).toBe("vertical-pull");
  const kind = CATALOG.filter(({ pattern }) => pattern === "vertical-pull");
  expect(kind.filter((exercise) => !found.includes(exercise))).toEqual([]);
});

test("every exercise is first when its full name is typed", () => {
  const others = CATALOG.filter(({ name }) => names(name)[0] !== name);
  expect(others.map(({ name }) => name)).toEqual([]);
});

test("every exercise is found when its name is typed without spaces", () => {
  const lost = CATALOG.filter(
    (exercise) =>
      !find({ q: exercise.name.toLowerCase().replace(/[^a-z0-9]/g, "") }).includes(exercise),
  );
  expect(lost.map(({ name }) => name)).toEqual([]);
});

test.each<[string, Muscle[]]>([
  ["calf", ["calves"]],
  ["lats", ["lats"]],
  ["deltoid", ["front-delts", "side-delts", "rear-delts"]],
  ["trapezius", ["traps"]],
  ["stomach", ["abs"]],
])("%s finds every exercise for that muscle", (q, muscles) => {
  const found = find({ q });
  const main = CATALOG.filter(({ primary }) => muscles.some((muscle) => primary.includes(muscle)));
  expect(main.length).toBeGreaterThan(0);
  expect(main.filter((exercise) => !found.includes(exercise))).toEqual([]);
});

test("lats has only exercises for the lats on top", () => {
  const top = find({ q: "lats" }).slice(0, 10);
  expect(top).toHaveLength(10);
  expect(top.filter(({ primary }) => !primary.includes("lats"))).toEqual([]);
  expect(["Pull-Up", "Lat Pulldown"]).toContain(top[0]?.name);
});

test("arms starts with an exercise for the biceps or the triceps", () => {
  const primary = find({ q: "arms" })[0]?.primary ?? [];
  expect(primary.some((muscle) => muscle === "biceps" || muscle === "triceps")).toBe(true);
});

test("leg day finds the same as leg", () => {
  expect(names("leg day").length).toBeGreaterThan(0);
  expect(names("leg day")).toEqual(names("leg"));
  expect(names("leg da")).toEqual(names("leg"));
  expect(names("day")).toEqual([]);
});

test.each([
  ["skullcr", "skullcrusher"],
  ["hammi", "hammies"],
  ["flie", "flies"],
])("the unfinished %s finds the same as %s", (typed, whole) => {
  expect(names(typed).length).toBeGreaterThan(0);
  expect(names(typed)).toEqual(names(whole));
});

test.each([
  ["rwo", /\bRow\b/],
  ["dpi", /\bDip\b/],
  ["fyl", /\bFly\b/],
])("%s, with two letters swapped, finds %s", (q, name) => {
  expect(names(q)[0]).toMatch(name);
});

test("curk, with one wrong letter and the same start, finds a curl", () => {
  expect(names("curk")[0]).toMatch(/\bCurl\b/);
});

test("with is left out, so bench with dumbbell finds the same as bench dumbbell", () => {
  expect(names("bench dumbbell").length).toBeGreaterThan(0);
  expect(names("bench with dumbbell")).toEqual(names("bench dumbbell"));
});

// `mj` is `jm` of the JM Press swapped, and two letters are too few to guess
test.each(["food", "warm", "mj"])("%s is no typing mistake of another word", (q) => {
  expect(names(q)).toEqual([]);
});

test.each([
  ["snatch", "Barbell Snatch"],
  ["power clean", "Barbell Power Clean"],
  ["pullover", "Barbell Pullover"],
])("%s finds the plain %s before its variants", (q, first) => {
  expect(names(q)[0]).toBe(first);
});

test.each([
  ["dead", "Barbell Deadlift"],
  ["shou", "Dumbbell Shoulder Press"],
])("the unfinished word %s finds %s in the names first", (q, first) => {
  expect(names(q)[0]).toBe(first);
});

test.each([
  "Barbell Bench Press",
  "Dumbbell Incline Curl",
  "EZ Bar Curl",
  "Hanging Leg Raise",
  "bench press",
  "bent over row",
  "deadlift",
  "lat pulldown",
  "leg day",
  "pressups",
  "pullups",
  "skullcrusher",
  "squat",
])("once first, the exercise stays first while %s is typed", (q) => {
  const firsts = Array.from({ length: q.length }, (_, i) => names(q.slice(0, i + 1))[0]);
  const wanted = firsts[firsts.length - 1];
  expect(wanted).toBeDefined();
  expect(firsts.slice(firsts.indexOf(wanted)).filter((first) => first !== wanted)).toEqual([]);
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
  ["bodyweight", "decline-crunch"],
  ["station", "decline-crunch"],
  ["bodyweight", "bench-dip"],
])("the equipment %s has %s", (group, id) => {
  expect(find({ equipment: [group] })).toContain(byId(id));
});

test("other has what no other group takes, so every exercise is in a group", () => {
  const rest = new Set(
    find({
      equipment: [
        "barbell",
        "dumbbell",
        "cable",
        "machine",
        "kettlebell",
        "band",
        "bodyweight",
        "station",
      ],
    }),
  );
  const left = CATALOG.filter((exercise) => !rest.has(exercise));
  expect(left.length).toBeGreaterThan(0);
  const ids = (list: typeof left) => list.map(({ id }) => id).sort();
  expect(ids(find({ equipment: ["other"] }))).toEqual(ids(left));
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

test("a joint filter lists first the exercises that lead with that movement", () => {
  const found = find({ joints: ["Shoulder flexion"] });
  const at = (id: string) => found.indexOf(byId(id)!);
  expect(at("barbell-front-raise")).toBeGreaterThanOrEqual(0);
  expect(at("push-up")).toBeGreaterThan(at("barbell-front-raise"));
  expect(at("barbell-bench-press")).toBeGreaterThan(at("dumbbell-front-raise"));
  expect(find({ joints: ["Shoulder horizontal adduction"] })).toContain(byId("push-up"));
});

test("the body rules run only for a body filter, and once for each exercise", () => {
  jest.isolateModules(() => {
    const rules = jest.requireActual("../src/core/biomech");
    const counted = jest.fn(rules.biomech);
    jest.doMock("../src/core/biomech", () => ({ ...rules, biomech: counted }));
    const fresh: typeof import("../src/core/search") = require("../src/core/search");
    fresh.prepareSearch();
    fresh.search({ ...NONE, q: "bench" });
    expect(counted).not.toHaveBeenCalled();
    fresh.search({ ...NONE, plane: "frontal" });
    fresh.search({ ...NONE, plane: "sagittal", force: "pull" });
    expect(counted).toHaveBeenCalledTimes(CATALOG.length);
    jest.dontMock("../src/core/biomech");
  });
});

test("the movement, mechanic and side filters narrow the list", () => {
  const both = find({ patterns: ["squat"], mechanic: "compound", sides: "both" });
  const one = find({ patterns: ["squat"], mechanic: "compound", sides: "one" });
  const isolation = find({ mechanic: "isolation" });
  expect(both).toContain(byId("barbell-back-squat"));
  expect(one.length).toBeGreaterThan(0);
  expect(one.every((exercise) => exercise.laterality !== "bilateral")).toBe(true);
  expect([...both, ...one].every((exercise) => exercise.pattern === "squat")).toBe(true);
  expect(isolation).toContain(byId("leg-extension"));
  expect(isolation.every((exercise) => exercise.mechanic === "isolation")).toBe(true);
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

/** CPU time of this process, so other programs on the computer don't count. */
function cpuMs(work: () => void): number {
  const before = process.cpuUsage();
  work();
  const { user, system } = process.cpuUsage(before);
  return (user + system) / 1000;
}

test("95 of 100 queries take less than 100 ms of CPU time", () => {
  const LIMIT_MS = 100;
  const RUNS = 3;
  let found = 0;
  const times = mixedQueries(200).map((filters) =>
    median(
      Array.from({ length: RUNS }, () =>
        cpuMs(() => {
          found += find(filters).length;
        }),
      ),
    ),
  );
  expect(found).toBeGreaterThan(0);
  expect(times.filter((ms) => ms <= LIMIT_MS).length).toBeGreaterThanOrEqual(190);
}, 120_000);
