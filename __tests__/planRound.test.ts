/** "Copy my plan" and the same text back give the same plan, on the same phone. */
import { CATALOG } from "../src/catalog/types";
import { readPlanFile, writePlanFile } from "../src/core/planFile";
import { PARTS } from "../src/core/poolParts";
import type { Intensity, PoolPart } from "../src/core/poolTypes";
import { routineExercise, type OwnExercise, type Routine } from "../src/core/routineTypes";
import type { Plan } from "../src/core/week";

let mockIds = 0;
jest.mock("../src/newUuid", () => ({ newUuid: () => `id-${++mockIds}` }));

const OWN: OwnExercise = {
  id: "mine",
  name: "Zorb pushing",
  muscles: { main: ["lats"], helping: [] },
  equipment: [],
  metric: "reps",
};

let seed = 1;
const random = (below: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % below;
};
const pick = <T>(list: readonly T[]) => list[random(list.length)]!;
const maybe = () => random(3) === 0;

function lifts(): Routine & { sport: "lift" } {
  const chosen = new Set([...Array(1 + random(5))].map(() => pick(CATALOG)));
  const exercises = [...chosen, ...(maybe() ? [OWN] : [])].map((exercise) => {
    const start = routineExercise(exercise);
    const repsMin = 1 + random(start.timed ? 300 : 30);
    return {
      ...start,
      sets: 1 + random(20),
      restSeconds: random(400),
      repsMin,
      repsMax: repsMin + random(3) * 5,
      stepKg: start.stepKg && pick([0, 1, 2.5, 10]),
      program: maybe() ? { kind: pick(["t1", "w531"] as const), back: "bbb" as const } : null,
    };
  });
  if (exercises.length > 1 && maybe()) {
    exercises[0] = { ...exercises[0]!, supersetGroup: 1 };
    exercises[1] = { ...exercises[1]!, supersetGroup: 1 };
  }
  return { id: "", name: "Gym", folder: null, sport: "lift", exercises };
}

function pool(): Routine {
  const parts = [...Array(1 + random(5))].map((): PoolPart => {
    const { usual } = pick(Object.values(PARTS));
    return {
      ...usual,
      repeats: 1 + random(20),
      ...(usual.meters && { meters: 25 * (1 + random(16)) }),
      ...(usual.seconds && { seconds: 5 + random(300) }),
      ...(usual.reps && { reps: 1 + random(30) }),
      restSeconds: random(200),
      ...(maybe() && { intensity: pick([50, 60, 70, 80, 90, 100] as Intensity[]) }),
      ...(maybe() && { step: true as const }),
    };
  });
  const polo = parts.some(({ part }) => PARTS[part].sport === "polo");
  return {
    id: "",
    name: "Pool",
    folder: null,
    sport: polo || maybe() ? "polo" : "swim",
    parts,
    ...(maybe() && { place: pick(["alone", "team"] as const) }),
    ...(maybe() && { waits: "egg" as const }),
    ...(maybe() && { source: "A study" }),
  };
}

function made(): { routines: Routine[]; plan: Plan } {
  const routines = [...Array(1 + random(4))].map((_, i) => ({
    ...(maybe() ? pool() : lifts()),
    id: `r${i}`,
    name: `Routine ${i}`,
    folder: maybe() ? "Winter" : null,
  }));
  const order = routines.map(({ id }) => id).sort(() => random(3) - 1);
  const mode = maybe() ? "fixed" : "in-order";
  if (mode === "in-order" && maybe()) order.push(order[0]!);
  const weekday: Plan["weekday"] = {};
  if (mode === "fixed") order.forEach((id, i) => (weekday[id] = (i + 1) % 7));
  return {
    routines,
    plan: { start: "2026-01-05", order, daysPerWeek: 1 + random(7), mode, weekday },
  };
}

/** A routine without its id, which is new after an import. */
const bare = (routine: Routine) => ({ ...routine, id: "" });

test("200 made-up plans come back the same", () => {
  for (let round = 0; round < 200; round++) {
    const { routines, plan } = made();
    const read = readPlanFile(JSON.stringify(writePlanFile(routines, plan)), [OWN]);
    expect(read.problems).toEqual([]);
    const of = (id: string) => bare(read.routines.find((one) => one.id === id)!);
    const sessions = read.plan!.sessions;
    expect(sessions.map(({ routineId }) => of(routineId))).toEqual(
      plan.order.map((id) => bare(routines.find((one) => one.id === id)!)),
    );
    expect(sessions.map(({ weekday }) => weekday)).toEqual(
      plan.order.map((id) => plan.weekday[id] ?? null),
    );
    expect(read.plan).toMatchObject({
      mode: plan.mode,
      daysPerWeek: plan.daysPerWeek,
      keepsFolders: true,
    });
  }
});

test("a text copied before has no days a week, and reads as it did", () => {
  for (let round = 0; round < 50; round++) {
    const { routines, plan } = made();
    const file = writePlanFile(routines, plan);
    delete file.plan!.daysPerWeek;
    file.presets.forEach((preset) => delete preset.folder);
    const read = readPlanFile(JSON.stringify(file), [OWN]);
    expect(read.problems).toEqual([]);
    expect(read.plan!.daysPerWeek).toBeUndefined();
    expect(read.plan!.keepsFolders).toBeUndefined();
    expect(read.plan!.sessions).toHaveLength(plan.order.length);
  }
});

test("an own exercise of another phone is named and left out", () => {
  const gym: Routine = {
    id: "a",
    name: "Gym",
    folder: null,
    sport: "lift",
    exercises: [routineExercise(OWN), routineExercise(CATALOG[0]!)],
  };
  const plan: Plan = {
    start: "2026-01-05",
    order: ["a"],
    daysPerWeek: 3,
    mode: "in-order",
    weekday: {},
  };
  const read = readPlanFile(JSON.stringify(writePlanFile([gym], plan)));
  expect(read.notes.join(" ")).toContain("Zorb pushing");
});

test("a field of ours that an AI chat fills in wrong is left out, and the plan is read", () => {
  const gym: Routine = {
    id: "a",
    name: "Gym",
    folder: null,
    sport: "lift",
    exercises: [routineExercise(CATALOG[0]!)],
  };
  const plan: Plan = {
    start: "2026-01-05",
    order: ["a"],
    daysPerWeek: 3,
    mode: "in-order",
    weekday: {},
  };
  for (const days of [0, 8, 2.5, "3 days"]) {
    const file = JSON.parse(JSON.stringify(writePlanFile([gym], plan)));
    file.plan.daysPerWeek = days;
    Object.assign(file.presets[0], { sport: "gym", place: "home", folder: 1 });
    Object.assign(file.presets[0].exercises[0], { program: "5x5", stepKg: "2.5" });
    file.presets[0].exercises[0].sets[0].step = 1;
    const read = readPlanFile(JSON.stringify(file));
    expect(read.problems).toEqual([]);
    expect(read.plan!.daysPerWeek).toBeUndefined();
    expect(read.routines).toHaveLength(1);
  }
});
