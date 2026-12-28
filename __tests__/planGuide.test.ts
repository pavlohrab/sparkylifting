import type { Body } from "../src/core/body";
import { NO_BODY } from "../src/core/body";
import { readPlanFile } from "../src/core/planFile";
import { aboutMe, lastSetsOf, planGuide, type PlanGuideInput } from "../src/core/planGuide";
import { PARTS } from "../src/core/poolParts";
import type { WorkoutRecord } from "../src/core/workoutTypes";

jest.mock("../src/newUuid", () => ({ newUuid: () => "id" }));

const from = { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" };
const shoulder = (side: "left" | "right") => ({
  id: side,
  area: "shoulder" as const,
  side,
  cleared: null,
  from,
  to: null,
});
const me = (body: Partial<Body>): PlanGuideInput => ({
  routines: ["Gym A"],
  lastSets: [{ catalogId: "cable-seated-row", kg: 40, reps: 10 }],
  level: 100,
  body: { ...NO_BODY, ...body },
  mayThrow: false,
  goal: "",
  days: "",
  leaveOut: "",
});

test("About me names the injury and what hurts, and says that you may not throw yet", () => {
  const text = aboutMe(
    me({
      injuries: [shoulder("left")],
      marks: [{ id: "m", muscle: "quads", kind: "hurt", from, to: null }],
    }),
  );
  expect(text).toContain("Injury: left shoulder.");
  expect(text).toContain("Hurts now: knee.");
  expect(text).toContain("I may not throw yet.");
  expect(text).toContain("Routines now: Gym A.");
  expect(text).toContain("Last sets: cable-seated-row 40 kg × 10.");
  expect(text).toContain("I can swim 100 m without stopping.");
  expect(text).not.toContain("2026");
});

test("About me names both sides", () => {
  const text = aboutMe(me({ injuries: [shoulder("left"), shoulder("right")] }));
  expect(text).toContain("Injury: left and right shoulder.");
});

test("the instructions hold your text and every pool part once", () => {
  const lines = planGuide("I changed this.").split("\n");
  expect(lines).toContain("I changed this.");
  for (const id of Object.keys(PARTS)) {
    expect(lines.filter((line) => line.startsWith(`pool:${id} (`))).toHaveLength(1);
  }
});

test("the example in the instructions can be imported", () => {
  const lines = planGuide("").split("\n");
  const read = readPlanFile(lines[lines.indexOf("Example") + 1]!);
  expect([read.problems, read.notes]).toEqual([[], []]);
  expect(read.plan?.sessions).toHaveLength(2);
});

test("the last sets are the first working set of the newest workout", () => {
  const set = (kg: number, reps: number, warmup = false) => ({ kg, reps, warmup });
  const workout = (date: string, sets: object[]) =>
    ({
      id: date,
      date,
      finishedAt: `${date}T10:00:00.000Z`,
      exercises: [{ key: "cable-seated-row", sets }],
    }) as unknown as WorkoutRecord;
  const all = [
    workout("2026-12-20", [set(20, 5, true), set(45, 8), set(47, 6)]),
    workout("2026-12-10", [set(30, 12)]),
  ];
  expect(lastSetsOf(all)).toEqual([{ catalogId: "cable-seated-row", kg: 45, reps: 8 }]);
});

// A step of 0 makes the whole file fail, so an AI has to know what to write for no weight
test("the instructions say what to do when no weight is added", () => {
  expect(planGuide("")).toContain('Leave "incrementValue" out when no weight is added.');
});
