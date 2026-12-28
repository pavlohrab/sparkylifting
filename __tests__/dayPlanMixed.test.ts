import { byId, MUSCLES } from "../src/catalog/types";
import type { Muscle } from "../src/catalog/types";
import { NO_BODY } from "../src/core/body";
import type { Body, Injury, Mark, Moment } from "../src/core/body";
import type { BodyState } from "../src/core/bodyState";
import { dayPlan, leftOut, stateToday } from "../src/core/dayPlan";
import { routineExercise } from "../src/core/routineTypes";
import type { ExerciseMuscles, Routine, RoutineExercise } from "../src/core/routineTypes";
import type { DayItem, TargetSet } from "../src/core/targetTypes";

const TODAY = "2026-12-27";
/** `on(20)` is 20 December at noon. */
const on = (date: number): Moment => {
  const day = `2026-12-${date}`;
  return { day, at: `${day}T12:00:00.000Z` };
};

const body = (parts: Partial<Body>): Body => ({ ...NO_BODY, ...parts });
/** More than one body at once. */
const all = (...bodies: Body[]): Body =>
  body({
    marks: bodies.flatMap(({ marks }) => marks),
    injuries: bodies.flatMap(({ injuries }) => injuries),
    over: bodies.flatMap(({ over }) => over),
    tired: Object.assign({}, ...bodies.map(({ tired }) => tired)),
  });

const mark = (
  kind: Mark["kind"],
  muscle: Muscle,
  from: Moment,
  to: Moment | null = null,
): Mark => ({
  id: `${kind}-${muscle}-${from.day}`,
  muscle,
  kind,
  from,
  to,
});
const sore = (...muscles: Muscle[]) =>
  body({ marks: muscles.map((muscle) => mark("sore", muscle, on(27))) });
const hurts = (muscle: Muscle) => body({ marks: [mark("hurt", muscle, on(27))] });
const healed = (muscle: Muscle) => body({ over: [mark("hurt", muscle, on(20), on(26))] });
const tired = (...muscles: Muscle[]) =>
  body({ tired: Object.fromEntries(muscles.map((m) => [m, { daysLeft: 1, from: "Push" }])) });
const injured = (area: Injury["area"], side: Injury["side"] = null) =>
  body({ injuries: [{ id: area, area, side, cleared: null, from: on(20), to: null }] });
const LEFT = injured("shoulder", "left");

function lift(id: string, changes: Partial<RoutineExercise> = {}): RoutineExercise {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return { ...routineExercise(found), ...changes };
}
const own = (muscles: ExerciseMuscles | null): RoutineExercise =>
  routineExercise({ id: "own-1", name: "My move", muscles, equipment: [], metric: "weight" });
const keyOf = (e: RoutineExercise): string => e.catalogId ?? e.ownId ?? "";
/** The target is 3 × 10. */
const setsOf = (kg: number): TargetSet[] => Array(3).fill({ kg, reps: 10, seconds: null });

function planOf(e: RoutineExercise, today: Body, kg = 40, asPlanned: string[] = []) {
  const routine: Routine = { id: "r1", name: "Upper", folder: null, sport: "lift", exercises: [e] };
  const targets = { [keyOf(e)]: setsOf(kg) };
  const plan = dayPlan(routine, today, TODAY, targets, asPlanned);
  const [item] = plan.items;
  if (!item) throw new Error("No item");
  return { item, changes: plan.changes };
}

const bench = lift("barbell-bench-press");
const press = lift("barbell-overhead-press");
const squat = lift("barbell-back-squat");
const t1 = lift("barbell-bench-press", { program: { kind: "t1" } });
const PLANNED = { kind: "planned", muscle: null, why: "", because: null, sets: null, ask: null };

describe("a sore or tired main muscle", () => {
  it.each([
    ["sore", sore("chest"), "Your chest is sore, so we don’t add weight today."],
    ["tired", tired("chest"), "Your chest may not be rested yet, so we don’t add weight today."],
  ])("holds the weight when the chest is %s", (state, today, why) => {
    const { item, changes } = planOf(bench, today);
    expect(item).toEqual({
      key: "barbell-bench-press",
      kind: "hold",
      muscle: "chest",
      why,
      because: null,
      sets: null,
      ask: null,
    });
    expect(changes).toEqual([{ key: item.key, name: bench.name, kind: "hold", why }]);
    expect(stateToday(bench, today, TODAY)).toBe(state);
    expect(leftOut(bench, today)).toBe(false);
  });

  it("says are for a name in the plural", () => {
    expect(planOf(press, sore("front-delts")).item.why).toBe(
      "Your shoulders are sore, so we don’t add weight today.",
    );
    expect(planOf(lift("crunch"), sore("abs")).item.why).toBe(
      "Your abs are sore, so we don’t add reps today.",
    );
    expect(planOf(press, tired("front-delts")).item.why).toBe(
      "Your shoulders may not be rested yet, so we don’t add weight today.",
    );
  });

  it.each([
    ["push-up", "chest", "Your chest is sore, so we don’t add reps today."],
    ["plank", "abs", "Your abs are sore, so we don’t add time today."],
    ["assisted-pull-up", "lats", "Your back is sore, so we don’t take away help today."],
  ] as const)("says what stays the same for %s", (id, muscle, why) => {
    expect(planOf(lift(id), sore(muscle)).item).toMatchObject({ kind: "hold", why });
  });

  it.each([
    ["sore", sore("triceps", "front-delts")],
    ["tired", tired("triceps", "front-delts")],
  ])("changes nothing for a muscle that only helps and is %s", (_state, today) => {
    const { item, changes } = planOf(bench, today);
    expect(item).toMatchObject(PLANNED);
    expect(changes).toEqual([]);
    expect(stateToday(bench, today, TODAY)).toBeNull();
  });

  it("names the first main muscle of the exercise, and a sore one before a tired one", () => {
    const e = own({ main: ["chest", "quads"], helping: [] });
    expect(planOf(e, sore("quads", "chest")).item.muscle).toBe("chest");
    expect(planOf(e, tired("quads", "chest")).item.muscle).toBe("chest");
    const { item } = planOf(e, all(tired("chest"), sore("quads")));
    expect(item).toMatchObject({
      muscle: "quads",
      why: "Your legs are sore, so we don’t add weight today.",
    });
  });

  it("counts soreness on the day of the mark and on the day after", () => {
    const from = (date: number) => body({ marks: [mark("sore", "chest", on(date))] });
    expect(planOf(bench, from(26)).item.kind).toBe("hold");
    expect(planOf(bench, from(25)).item.kind).toBe("planned");
    expect(stateToday(bench, from(25), TODAY)).toBeNull();
    expect(planOf(bench, all(from(25), tired("chest"))).item.why).toContain("rested");
  });

  it("can't tell for an own exercise without muscles", () => {
    expect(planOf(own(null), sore(...MUSCLES)).item).toMatchObject(PLANNED);
    expect(stateToday(own(null), sore(...MUSCLES), TODAY)).toBeNull();
  });

  it("still says what to do when the bar turns the arm of a bad shoulder", () => {
    expect(planOf(squat, all(LEFT, sore("quads"))).item).toMatchObject({
      kind: "hold",
      why: "If the bar hurts your arm, take the leg press. Your legs are sore, so we don’t add weight today.",
    });
  });
});

describe("an exercise of a program", () => {
  it.each([
    ["sore", sore("chest")],
    ["tired", tired("chest")],
  ])("stays as planned when the chest is %s", (state, today) => {
    for (const kind of ["t1", "t2", "t3", "w531"] as const) {
      const { item, changes } = planOf(
        lift("barbell-bench-press", { program: { kind } }),
        today,
        85,
      );
      expect(item).toMatchObject(PLANNED);
      expect(changes).toEqual([]);
    }
    expect(stateToday(t1, today, TODAY)).toBe(state);
  });

  it("gets lighter with a left shoulder injury, also when the chest is sore", () => {
    const { item } = planOf(t1, all(LEFT, sore("chest")), 85);
    expect(item).toMatchObject({ kind: "light", sets: setsOf(75) });
  });

  it("gets lighter when the chest hurts, and the first time back", () => {
    expect(planOf(t1, hurts("chest"), 85).item).toMatchObject({ kind: "light", sets: setsOf(75) });
    expect(planOf(t1, all(healed("chest"), tired("chest")), 85).item.kind).toBe("light");
  });

  it("still says that the bar turns the arm of a bad shoulder", () => {
    const e = lift("barbell-back-squat", { program: { kind: "t1" } });
    expect(planOf(e, all(LEFT, sore("quads"))).item).toEqual(planOf(e, LEFT).item);
  });
});

describe("as planned", () => {
  it.each<[string, RoutineExercise, Body, BodyState]>([
    ["left shoulder injury, overhead press", press, LEFT, "injury"],
    ["left shoulder injury, bench press", bench, LEFT, "injury"],
    ["chest hurts, bench press", bench, hurts("chest"), "hurt"],
    ["chest healed, bench press", bench, healed("chest"), "back"],
    ["chest sore, bench press", bench, sore("chest"), "sore"],
    ["chest tired, bench press", bench, tired("chest"), "tired"],
  ])("%s", (_name, e, today, state) => {
    expect(planOf(e, today).item.kind).not.toBe("planned");
    const { item, changes } = planOf(e, today, 40, [keyOf(e)]);
    expect(item).toEqual({ ...PLANNED, key: keyOf(e) });
    expect(changes).toEqual([]);
    expect(stateToday(e, today, TODAY)).toBe(state);
  });

  it("still says that the bar turns the arm, and what we can't check", () => {
    const today = all(LEFT, sore("quads"));
    expect(planOf(squat, today, 40, [keyOf(squat)]).item).toMatchObject({
      kind: "planned",
      why: "The bar turns your arm back. If that hurts, take a goblet squat or the leg press.",
    });
    expect(planOf(own(null), LEFT, 40, ["own-1"]).item.why).toBe(
      "We don’t know which muscles this uses. Check if it loads your left shoulder.",
    );
  });

  it("counts only for the exercises that you chose, own ones too", () => {
    const e = own({ main: ["chest"], helping: [] });
    expect(planOf(e, sore("chest"), 40, ["own-1"]).item.kind).toBe("planned");
    expect(planOf(e, sore("chest"), 40, ["barbell-bench-press"]).item.kind).toBe("hold");
  });
});

describe("the strongest wins", () => {
  // From strong to weak, all of them on the chest
  const STATES: [Exclude<BodyState, null>, Body, DayItem["kind"]][] = [
    ["injury", injured("chest"), "out"],
    ["hurt", hurts("chest"), "light"],
    ["back", healed("chest"), "light"],
    ["sore", sore("chest"), "hold"],
    ["tired", tired("chest"), "hold"],
  ];
  const PAIRS = STATES.flatMap(([strong, a, kind], i) =>
    STATES.slice(i + 1).map(([weak, b]) => [strong, weak, all(a, b), kind] as const),
  );

  it.each(PAIRS)("%s before %s", (strong, _weak, today, kind) => {
    const { item } = planOf(bench, today);
    expect(stateToday(bench, today, TODAY)).toBe(strong);
    expect(item.kind).toBe(kind);
    expect(leftOut(bench, today)).toBe(kind === "out");
    expect(item.why).not.toContain("%");
  });

  it("makes it lighter once with a left shoulder injury and a sore chest", () => {
    const { item, changes } = planOf(bench, all(LEFT, sore("chest")));
    expect(item).toMatchObject({ kind: "light", sets: setsOf(35) });
    expect(item.why).toBe(
      "This also works your left shoulder, so do 35 kg today. Stop if it hurts.",
    );
    expect(changes).toHaveLength(1);
  });

  it("makes it lighter once when the front delts have healed and the chest is sore", () => {
    const today = all(sore("chest"), healed("front-delts"));
    expect(planOf(bench, today).item).toMatchObject({ kind: "light", sets: setsOf(35) });
    expect(stateToday(bench, today, TODAY)).toBe("back");
  });

  it("names the pain when the injury only makes it lighter too", () => {
    const today = all(LEFT, hurts("chest"));
    expect(planOf(bench, today).item).toMatchObject({
      kind: "light",
      why: "Your chest hurts, so do 35 kg today. Stop if it hurts.",
    });
    expect(stateToday(bench, today, TODAY)).toBe("hurt");
  });
});
