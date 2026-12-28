/** A pain ends by itself, and it only makes things lighter. */
import { byId, type Muscle } from "../src/catalog/types";
import { type Body, type Injury, type Mark, NO_BODY } from "../src/core/body";
import { dayPlan, leftOut } from "../src/core/dayPlan";
import { endedMarks } from "../src/core/painEnd";
import { routineExercise } from "../src/core/routineTypes";
import type { Training } from "../src/core/trained";

const at = (day: string, hour = 10) => ({ day, at: `${day}T${hour}:00:00.000Z` });
const hurt = (muscle: Muscle, day = "2026-12-01", id = `m-${muscle}-${day}`): Mark => ({
  ...{ id, muscle, kind: "hurt" as const, from: at(day), to: null },
});
const BENCH = "barbell-bench-press";
const muscles = new Map([
  [BENCH, { main: ["chest" as Muscle], helping: ["front-delts" as Muscle] }],
]);
const work = (day: string, over: Partial<Training> = {}, pain = false): Training => ({
  ...{ date: day, startedAt: at(day).at, finishedAt: at(day, 11).at, name: "Upper" },
  ...{ sport: "lift", feel: "ok", pain: false, ...over },
  exercises: [
    {
      ...{ key: BENCH, planned: 1, left: 0, sets: [{ warmup: false }] },
      pain: pain ? { after: 1, bar: [] } : null,
    },
  ],
});
const ends = (marks: Mark[], workouts: Training[], today: string, said = {}) =>
  endedMarks(marks, workouts, muscles, said, today).map((mark) => [mark.id, mark.to!.day]);

describe("endedMarks", () => {
  const chest = hurt("chest", "2026-12-01", "c");

  it("ends a mark after two later days that trained it without a pain", () => {
    expect(ends([chest], [work("2026-12-03")], "2026-12-05")).toEqual([]);
    const two = [work("2026-12-03"), work("2026-12-05")];
    expect(ends([chest], two, "2026-12-05")).toEqual([["c", "2026-12-05"]]);
  });

  it("counts a day once, and not the day of the pain", () => {
    const same = [work("2026-12-01"), work("2026-12-03"), work("2026-12-03")];
    expect(ends([chest], same, "2026-12-04")).toEqual([]);
  });

  it("counts a helping muscle, and not a muscle that wasn't trained", () => {
    const two = [work("2026-12-03"), work("2026-12-05")];
    expect(ends([hurt("front-delts", "2026-12-01", "s")], two, "2026-12-06")).toHaveLength(1);
    expect(ends([hurt("quads")], two, "2026-12-06")).toEqual([]);
  });

  it("starts again after a day with a pain, also one in another exercise or place", () => {
    const hurtAgain = [work("2026-12-03"), work("2026-12-05", {}, true), work("2026-12-07")];
    expect(ends([chest], hurtAgain, "2026-12-08")).toEqual([]);
    const elsewhere = [work("2026-12-03"), work("2026-12-05", { pain: true })];
    expect(ends([chest], elsewhere, "2026-12-08")).toEqual([]);
  });

  it("doesn't count a workout that nobody was asked about", () => {
    const silent = [work("2026-12-03", { unasked: true }), work("2026-12-05", { unasked: true })];
    expect(ends([hurt("chest")], silent, "2026-12-10")).toEqual([]);
  });

  it("starts again after the pain was said again", () => {
    const two = [work("2026-12-03"), work("2026-12-05")];
    expect(ends([chest], two, "2026-12-08", { chest: "2026-12-04" })).toEqual([]);
  });

  it("ends a mark three weeks after the pain, also without any workout", () => {
    expect(ends([chest], [], "2026-12-21")).toEqual([]);
    expect(ends([chest], [], "2026-12-22")).toEqual([["c", "2026-12-22"]]);
  });

  it("waits with a day after today, as after a change of time zone", () => {
    const two = [work("2026-12-03"), work("2026-12-05")];
    expect(ends([chest], two, "2026-12-04")).toEqual([]);
  });

  it("is open again when a good workout is deleted, or gets a pain later", () => {
    const first = work("2026-12-03");
    expect(ends([chest], [first, work("2026-12-05")], "2026-12-06")).toHaveLength(1);
    expect(ends([chest], [first], "2026-12-06")).toEqual([]);
    expect(ends([chest], [first, work("2026-12-05", {}, true)], "2026-12-06")).toEqual([]);
  });

  it("ends the older of two marks of one muscle, and never a soreness", () => {
    const newer = hurt("chest", "2026-12-10", "n");
    expect(ends([chest, newer], [], "2026-12-11")).toEqual([["c", "2026-12-10"]]);
    expect(ends([{ ...chest, kind: "sore" }], [], "2027-02-01")).toEqual([]);
  });
});

describe("a pain in the day plan", () => {
  const routine = {
    ...{ id: "r", name: "Upper", folder: null, sport: "lift" as const },
    exercises: [routineExercise(byId(BENCH)!)],
  };
  const full = { [BENCH]: [{ kg: 60, reps: 8, seconds: null }] };
  const planOf = (body: Body) => dayPlan(routine, body, "2026-12-27", full, []);
  const shoulder: Injury = {
    ...{ id: "i", area: "shoulder", side: "left", cleared: null },
    ...{ from: at("2026-12-01"), to: null },
  };

  it("makes the exercise lighter and never leaves it out", () => {
    const body = { ...NO_BODY, marks: [hurt("chest")] };
    const [item] = planOf(body).items;
    expect(item).toMatchObject({ kind: "light", muscle: "chest" });
    expect(item!.sets![0]!.kg).toBeLessThan(60);
    expect(item!.why).toBe("Your chest hurts, so do 52.5 kg today. Stop if it hurts.");
    expect(leftOut(routine.exercises[0]!, body)).toBe(false);
  });

  it("leaves it out all the same when an injury loads it", () => {
    const press = routineExercise(byId("barbell-overhead-press")!);
    for (const marks of [[], [hurt("front-delts")], [hurt("chest"), hurt("triceps")]]) {
      expect(leftOut(press, { ...NO_BODY, marks, injuries: [shoulder] })).toBe(true);
    }
  });
});
