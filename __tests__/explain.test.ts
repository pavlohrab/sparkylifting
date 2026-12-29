import { explain } from "../src/core/explain";
import type { LoggedSet, TargetSet } from "../src/core/targetTypes";

const done = (kg: number, ...reps: number[]): LoggedSet[] =>
  reps.map((count) => ({ kg, reps: count, seconds: null, warmup: false }));
const sets = (kg: number, ...reps: number[]): TargetSet[] =>
  reps.map((count) => ({ kg, reps: count, seconds: null }));

const why = (
  last: LoggedSet[],
  next: TargetSet[],
  more: Partial<Parameters<typeof explain>[0]> = {},
) =>
  explain({
    ...{
      last,
      next,
      range: [8, 12],
      planned: 3,
      hold: null,
      assisted: false,
      tooHard: false,
      weighted: true,
    },
    ...more,
  });

const FORTY = "Last time you did 40 kg for 12, 12, 12 reps.";
const UNEVEN = "Last time you did 40 kg for 10, 9, 9 reps.";

describe("explain", () => {
  it("says no 0 kg for a set without a weight", () => {
    const last = [...done(0, 8), ...done(20, 8)];
    const { text } = why(last, [...sets(0, 8), ...sets(20, 8, 8)]);
    expect(text).toContain("Last time you did 8 reps, 20 kg × 8.");
    expect(text).not.toMatch(/\b0 kg/);
  });

  it("names the step up when every set is at the top", () => {
    expect(why(done(40, 12, 12, 12), sets(42.5, 8, 8, 8))).toEqual({
      kind: "up",
      text: `${FORTY} You reached 12 on every set, so try 42.5 kg for 8 reps.`,
    });
  });

  it("asks for one more rep", () => {
    expect(why(done(40, 10, 9, 9), sets(40, 11, 10, 10))).toEqual({
      kind: "rep",
      text: `${UNEVEN} Try one more rep on every set.`,
    });
  });

  it("blames nobody for a set that was removed", () => {
    const hold = { sets: sets(40, 10, 10, 10), reason: "unfinished" as const };
    const { text } = why(done(40, 10, 10), hold.sets, { hold, removed: 1 });
    expect(text).toBe("Last time you did 40 kg for 10, 10 reps. Your target stays 40 kg × 10.");
  });

  it("keeps the target when a set is missing", () => {
    const hold = { sets: sets(40, 10, 10, 10), reason: "unfinished" as const };
    expect(why(done(40, 10, 10), hold.sets, { hold })).toEqual({
      kind: "same",
      text: "Last time you did 40 kg for 10, 10 reps. You did 2 of 3 sets, so the target stays the same.",
    });
  });

  it("offers a harder version without a weight", () => {
    expect(why(done(0, 12, 12, 12), sets(0, 12, 12, 12))).toEqual({
      kind: "harder",
      text: "Last time you did 12, 12, 12 reps. You reached 12 reps on every set, so you can try a harder version.",
    });
  });

  it("asks for more seconds in a plank", () => {
    const held = (seconds: number): LoggedSet[] =>
      [1, 2, 3].map(() => ({ kg: 0, reps: null, seconds, warmup: false }));
    expect(why(held(30), held(35), { range: [30, 60] })).toEqual({
      kind: "rep",
      text: "Last time you did 30, 30, 30 seconds. Try 5 more seconds on every set.",
    });
  });

  it("leaves out warm-ups", () => {
    const warmup = { kg: 20, reps: 5, seconds: null, warmup: true };
    expect(why([warmup, ...done(40, 10, 9, 9)], sets(40, 11, 10, 10)).text).toBe(
      `${UNEVEN} Try one more rep on every set.`,
    );
  });

  it("repeats sets with different weights", () => {
    const last = [...done(40, 10), ...done(42.5, 8, 8)];
    const next = [...sets(40, 10), ...sets(42.5, 8, 8)];
    expect(why(last, next)).toEqual({
      kind: "same",
      text: "Last time you did 40 kg × 10, 42.5 kg × 8, 42.5 kg × 8. The weights were different, so do the same again.",
    });
  });

  it("names two too hard days when the weight went down", () => {
    expect(why(done(40, 10, 9, 9), sets(35, 10, 9, 9), { tooHard: true })).toEqual({
      kind: "same",
      text: `${UNEVEN} It was too hard two times in a row, so use 35 kg.`,
    });
  });

  it("says that the help goes down on an assisted machine", () => {
    expect(why(done(30, 12, 12, 12), sets(25, 8, 8, 8), { assisted: true })).toEqual({
      kind: "up",
      text: "Last time you did 30 kg for 12, 12, 12 reps. You reached 12 on every set, so try 25 kg of help for 8 reps.",
    });
  });

  it("repeats the sets after a too hard day", () => {
    expect(why(done(40, 10, 9, 9), sets(40, 10, 9, 9), { tooHard: true })).toEqual({
      kind: "same",
      text: `${UNEVEN} It felt too hard, so do the same again.`,
    });
  });

  it("asks to pick a weight the first time with one", () => {
    expect(why([], sets(0, 8, 8, 8)).text).toBe(
      "This is your first time, so pick a weight that leaves you about two more reps.",
    );
    expect(why([], sets(0, 8, 8, 8), { weighted: false }).text).toBe(
      "This is your first time, so stop when you have about two more reps left.",
    );
  });

  const plank = (...seconds: number[]) =>
    seconds.map((time) => ({ kg: 0, reps: null, seconds: time, warmup: false }));
  const goal = (...seconds: number[]) =>
    seconds.map((time) => ({ kg: 0, reps: null, seconds: time }));
  const inPlank = { range: [30, 60] as [number, number], weighted: false };

  it("names the top when it is less than 5 seconds away", () => {
    expect(why(plank(58, 58, 58), goal(60, 60, 60), inPlank).text).toBe(
      "Last time you did 58, 58, 58 seconds. Try 60 seconds on every set.",
    );
  });

  it("offers nothing harder after a too hard plank over the top", () => {
    const hard = { ...inPlank, tooHard: true };
    expect(why(plank(70, 70, 70), goal(60, 60, 60), hard)).toEqual({
      kind: "same",
      text: "Last time you did 70, 70, 70 seconds. It felt too hard, so don’t hold it longer than before.",
    });
  });

  it("names no single time when the shorter sets differ", () => {
    const hard = { ...inPlank, tooHard: true };
    expect(why(plank(60, 60, 55), goal(55, 55, 50), hard).text).toBe(
      "Last time you did 60, 60, 55 seconds. It was too hard two times in a row, so hold the sets a little shorter.",
    );
  });
});
