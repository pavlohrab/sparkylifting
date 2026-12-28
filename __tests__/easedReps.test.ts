/** An exercise without a weight that loads what hurts gets fewer reps, not only the words. */
import { byId } from "../src/catalog/types";
import { type Body, type Mark, NO_BODY } from "../src/core/body";
import { capped } from "../src/core/capped";
import { dayPlan } from "../src/core/dayPlan";
import type { LiftDay } from "../src/core/painCap";
import { type Routine, routineExercise } from "../src/core/routineTypes";
import { nextTarget } from "../src/core/targets";
import type { TargetSet } from "../src/core/targetTypes";

const at = (day: string) => `${day}T10:00:00.000Z`;
const PAIN: Mark = {
  ...{ id: "m", muscle: "side-delts", kind: "hurt" as const, to: null },
  from: { day: "2026-12-10", at: at("2026-12-10") },
};
const HURTS: Body = { ...NO_BODY, marks: [PAIN] };
/** The pain is over, so this is the first time back. */
const BACK: Body = {
  ...NO_BODY,
  over: [{ ...PAIN, to: { day: "2026-12-20", at: at("2026-12-20") } }],
};
const set = (reps: number | null, seconds: number | null = null): TargetSet => ({
  ...{ kg: 0, reps, seconds },
});
const day = (date: string, sets: TargetSet[]): LiftDay => ({
  state: null,
  ...{ key: "push-up", pain: null, program: false, planned: sets.length, asked: sets },
  ...{ full: sets, date, at: at(date), good: true, hard: false },
  sets: sets.map((each) => ({ ...each, warmup: false })),
});

function shown(id: string, body: Body, full: TargetSet[], history: LiftDay[], asPlanned = false) {
  const e = routineExercise(byId(id)!);
  const routine: Routine = { id: "r", name: "Upper", folder: null, sport: "lift", exercises: [e] };
  const item = dayPlan(routine, body, "2026-12-21", { [id]: full }, []).items[0]!;
  const last = history.at(-1)?.sets ?? [];
  const target = nextTarget(
    { sets: full, last, why: "", from: "rule" },
    null,
    asPlanned ? null : item,
  );
  return capped(target, e, history, item, "2026-12-21", asPlanned);
}
const reps = (view: ReturnType<typeof shown>) => view.sets.map((each) => each.reps);

describe("reps after a pain, without a weight", () => {
  const full = [set(12), set(12)];
  const before = day("2026-12-08", [set(12), set(10)]);

  it("asks for a quarter less than before the pain, and the text says so", () => {
    const view = shown("push-up", HURTS, full, [before]);
    expect(reps(view)).toEqual([7, 7]);
    expect(view.why).toBe("This also works your shoulders. Do fewer reps, and stop if it hurts.");
    expect(view.full).toEqual(full);
  });

  it("does not go down again with each workout", () => {
    const after = day("2026-12-12", [set(7), set(7)]);
    expect(reps(shown("push-up", HURTS, full, [before, after]))).toEqual([7, 7]);
  });

  it("is never more than the person did last time", () => {
    const after = day("2026-12-12", [set(5), set(4)]);
    expect(reps(shown("push-up", HURTS, full, [before, after]))).toEqual([5, 4]);
  });

  it("goes below three reps, and at least one stays", () => {
    const three = day("2026-12-08", [set(3)]);
    expect(reps(shown("push-up", HURTS, [set(3)], [three]))).toEqual([2]);
    const one = day("2026-12-08", [set(1)]);
    expect(reps(shown("push-up", HURTS, [set(1)], [one]))).toEqual([1]);
  });

  it("lowers the plan when it was never done", () => {
    expect(reps(shown("push-up", HURTS, full, []))).toEqual([9, 9]);
  });

  it("holds a plank shorter", () => {
    const planks = day("2026-12-08", [set(null, 40)]);
    const view = shown(
      "plank",
      { ...NO_BODY, marks: [{ ...PAIN, muscle: "abs" }] },
      [set(null, 40)],
      [planks],
    );
    expect(view.sets.map((each) => each.seconds)).toEqual([30]);
  });

  it("is still lower the first time back", () => {
    const after = day("2026-12-12", [set(7), set(7)]);
    expect(reps(shown("push-up", BACK, full, [before, after]))).toEqual([7, 7]);
  });

  it("sets nothing aside for an injury or for do as planned", () => {
    expect(reps(shown("push-up", HURTS, full, [before], true))).toEqual([12, 12]);
  });
});
