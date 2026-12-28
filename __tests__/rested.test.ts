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

  it.each([
    [[6, 6], 3],
    [[9.5, 0.5], 3],
    [[4, 3, 3], 3],
    [[5, 4.5], 2],
    [[0.5, 0.5], 1],
  ])("adds the sets of one day up: %j leave %s days", (sets, left) => {
    const days = sets.map((chest) => training({ sets: { chest } }));
    expect(notRested(days, TODAY).chest?.daysLeft).toBe(left);
    const one = training({ sets: { chest: sets.reduce((sum, some) => sum + some) } });
    expect(notRested([one], TODAY)).toEqual(notRested(days, TODAY));
    const tomorrow = notRested(days, "2026-12-28").chest?.daysLeft ?? 0;
    expect(tomorrow).toBe(left - 1);
  });

  it("adds up only what is from one day, for each muscle", () => {
    const before = training({ date: "2026-12-26", sets: { chest: 6 } });
    const now = training({ sets: { chest: 6, lats: 6 } });
    expect(notRested([before, now], TODAY)).toEqual({
      chest: { daysLeft: 2, from: "Push" },
      lats: { daysLeft: 2, from: "Push" },
    });
  });

  it("adds the minutes in the pool up, and not to the sets", () => {
    const swim = (lats: number) => training({ poolMinutes: { lats } });
    expect(notRested([swim(15), swim(15)], TODAY).lats?.daysLeft).toBe(2);
    expect(notRested([swim(4), training({ sets: { lats: 9 } })], TODAY).lats?.daysLeft).toBe(2);
  });

  it("adds up what was too hard by itself", () => {
    const some = (chest: number, hard: boolean) => training({ sets: { chest }, hard });
    expect(notRested([some(0.5, true), some(0.5, true)], TODAY).chest?.daysLeft).toBe(3);
    expect(notRested([some(0.5, true), some(3, false)], TODAY).chest?.daysLeft).toBe(2);
    expect(notRested([some(1, true), some(3, false)], TODAY).chest?.daysLeft).toBe(3);
  });

  it("names the workout of the day with the most work for the muscle, or the last one", () => {
    const some = (name: string, chest: number) => training({ name, sets: { chest } });
    const from = (...days: TrainingDay[]) => notRested(days, TODAY).chest;
    expect(from(some("Late", 1), some("Early", 9))).toEqual({ daysLeft: 3, from: "Early" });
    expect(from(some("Late", 6), some("Early", 6))).toEqual({ daysLeft: 3, from: "Late" });
    expect(from(some("Late", 0), some("Early", 0.5), some("First", 0.5))).toEqual({
      daysLeft: 1,
      from: "Early",
    });
  });

  it("adds a date after today to today", () => {
    const [today, tomorrow] = [TODAY, "2026-12-28"].map((date) =>
      training({ date, sets: { chest: 6 } }),
    );
    expect(notRested([tomorrow!, today!], TODAY).chest?.daysLeft).toBe(3);
  });

  it("never leaves more than 3 days, also when the phone went back over a time zone", () => {
    expect(chestLeft({ date: "2026-12-28", sets: { chest: 10 } })).toBe(3);
  });

  it("is empty without training", () => {
    expect(notRested([], TODAY)).toEqual({});
  });
});
