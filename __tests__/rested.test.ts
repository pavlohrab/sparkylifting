import { notRested } from "../src/core/rested";
import type { TrainingDay } from "../src/core/rested";

const TODAY = "2026-12-27";
const training = (parts: Partial<TrainingDay>): TrainingDay => ({
  date: TODAY,
  name: "Push",
  sets: {},
  poolMinutes: {},
  hard: false,
  ...parts,
});
const chestLeft = (parts: Partial<TrainingDay>, today = TODAY) =>
  notRested([training(parts)], today).chest?.daysLeft ?? 0;

describe("notRested", () => {
  it.each([
    [0.5, false, 0],
    [1, false, 1],
    [2, false, 1],
    [2.5, false, 1],
    [3, false, 2],
    [9.5, false, 2],
    [10, false, 3],
    [0.5, true, 0],
    [3, true, 3],
  ])("%s sets, too hard: %s, leave %s days", (chest, hard, left) => {
    expect(chestLeft({ sets: { chest }, hard })).toBe(left);
  });

  it.each([
    [4.9, false, 0],
    [5, false, 1],
    [5.1, false, 1],
    [29.9, false, 1],
    [30, false, 2],
    [4.9, true, 0],
    [5.1, true, 2],
  ])("%s minutes in the pool, too hard: %s, leave %s days", (chest, hard, left) => {
    expect(chestLeft({ poolMinutes: { chest }, hard })).toBe(left);
  });

  it("goes down each day", () => {
    const days = ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"];
    const left = (sets: number) => days.map((day) => chestLeft({ sets: { chest: sets } }, day));
    expect(left(3)).toEqual([2, 1, 0, 0]);
    expect(left(10)).toEqual([3, 2, 1, 0]);
  });

  it.each([
    ["the end of a year", "2026-12-31", "2027-01-01", "2027-01-02"],
    ["29 February", "2028-02-28", "2028-02-29", "2028-03-01"],
    ["the start of summer time", "2027-03-27", "2027-03-28", "2027-03-29"],
    ["the end of summer time", "2027-10-30", "2027-10-31", "2027-11-01"],
  ])("counts days over %s", (_, date, second, third) => {
    const left = [date, second, third].map((day) => chestLeft({ date, sets: { chest: 3 } }, day));
    expect(left).toEqual([2, 1, 0]);
  });

  it("takes the workout that a muscle needs the longest rest from", () => {
    const heavy = training({ date: "2026-12-26", name: "Heavy", sets: { chest: 10, triceps: 3 } });
    const light = training({ name: "Light", sets: { chest: 1 }, poolMinutes: { lats: 30 } });
    const expected = {
      chest: { daysLeft: 2, from: "Heavy" },
      triceps: { daysLeft: 1, from: "Heavy" },
      lats: { daysLeft: 2, from: "Light" },
    };
    expect(notRested([heavy, light], TODAY)).toEqual(expected);
    expect(notRested([light, heavy], TODAY)).toEqual(expected);
  });

  it("names the last of two workouts that leave as many days", () => {
    const first = training({ date: "2026-12-26", name: "First", sets: { chest: 3 } });
    const last = training({ name: "Last", sets: { chest: 2 } });
    const expected = { chest: { daysLeft: 1, from: "Last" } };
    expect(notRested([first, last], TODAY)).toEqual(expected);
    expect(notRested([last, first], TODAY)).toEqual(expected);
  });

  it("never leaves more than 3 days, also when the phone went back over a time zone", () => {
    expect(chestLeft({ date: "2026-12-28", sets: { chest: 10 } })).toBe(3);
  });

  it("is empty without training", () => {
    expect(notRested([], TODAY)).toEqual({});
  });
});
