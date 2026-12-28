/** An injury that has healed gives the way back that a pain gives. */
import { next } from "../../src/cardio/core/rules/next";
import { SESSIONS } from "../../src/cardio/core/sessions";
import type { CardioEntry, Machine } from "../../src/cardio/core/types";

const entry = (id: string, day: number, x: Partial<CardioEntry> = {}): CardioEntry => {
  const s = SESSIONS[id]!;
  return {
    ...{ day, id, machine: s.machine as Machine, planned: s.min * 60, done: s.min * 60 },
    steps: s.steps.map(({ sec, effort, inc }) => ({ sec, effort, inc })),
    ...{ feel: "ok", hurt: null, better: null, eased: false },
    ...x,
  };
};
const healed = (area: string, day: number) => ({ healed: [{ area, day }] });
const bike = (days: number[], x?: Partial<CardioEntry>) =>
  days.map((d) => entry("bike-easy30", d, x));
/* three good rides before the injury, and two easy ones during it */
const log = [...bike([80, 83, 86]), ...bike([90, 95], { eased: true })];
const full = next({ machine: "bike" }, log, 101).min!;

test("half, three quarters and the target, each after a good workout", () => {
  const at = (more: CardioEntry[], today: number) =>
    next({ machine: "bike" }, [...log, ...more], today, healed("knee", 100));
  expect(at([], 101)).toMatchObject({ row: 5, kind: "back", cut: true });
  expect(at([], 101).min).toBe(Math.round(full / 2));
  const one = at(bike([101]), 103);
  expect(one.why).toBe("It is your first time since your knee hurt, so it is lighter today.");
  expect(one.min).toBeLessThan(full);
  expect(at(bike([101, 103]), 105).row).not.toBe(5);
});

test("good workouts during the injury don't count", () => {
  const during = [...log, ...bike([96, 98])];
  expect(next({ machine: "bike" }, during, 101, healed("knee", 100)).why).toBe(
    "It is your first time since your knee hurt, so it is lighter today.",
  );
});

test("counts for 56 days from the day it healed", () => {
  const since = [...log, ...bike([150], { eased: true })];
  const at = (today: number) => next({ machine: "bike" }, since, today, healed("knee", 100));
  expect(at(156).row).toBe(5);
  expect(at(157)).toStrictEqual(next({ machine: "bike" }, since, 157));
});

test("an injury that doesn't load the machine changes nothing", () => {
  expect(next({ machine: "bike" }, log, 101, healed("shoulder", 100))).toStrictEqual(
    next({ machine: "bike" }, log, 101),
  );
});

test("a break as well: the lower one counts once", () => {
  const today = 130;
  const broke = next({ machine: "bike" }, log, today);
  const both = next({ machine: "bike" }, log, today, healed("knee", 120));
  expect(both.min).toBe(Math.min(broke.min!, Math.round(full / 2)));
});

test("running: two days, the walk first, then one week lower", () => {
  const runs = [entry("run-5a", 90)];
  const at = (today: number, walked?: boolean) =>
    next("run", runs, today, { ...healed("knee", 100), walked });
  expect(at(101).kind).toBe("closed");
  expect(at(103).id).toBe("run-brisk");
  expect(at(103, true)).toMatchObject({
    row: 5,
    why: "It is your first time since your knee hurt, so it is lighter today.",
  });
});

test("the later of a pain and a healed injury counts", () => {
  const sore = [...log, entry("bike-easy30", 99, { hurt: "knee", better: "gone" })];
  const after = [...sore, ...bike([101, 103])];
  expect(next({ machine: "bike" }, after, 105).row).not.toBe(5);
  expect(next({ machine: "bike" }, after, 105, healed("knee", 104)).row).toBe(5);
});

test("never longer than without it", () => {
  /* a new rower stays at 20 minutes, so half of a long row must not pass that */
  const rows = [entry("row-easy-50m", 117, { done: 1500, feel: "easy" })];
  const without = next({ machine: "row" }, rows, 118).min!;
  expect(next({ machine: "row" }, rows, 118, healed("knee", 98)).min).toBeLessThanOrEqual(without);
});

test("a pain and a break say it in the words of lifting", () => {
  const sore = [...log, entry("bike-easy30", 99, { hurt: "knee", better: "gone" })];
  expect(next({ machine: "bike" }, sore, 101).why).toBe(
    "It hurt last time, so it is lighter today.",
  );
  expect(next({ machine: "bike" }, log, 130).why).toBe(
    "Lighter, because your last time was 5 weeks ago.",
  );
});

test("a break of under three weeks is said in days", () => {
  expect(next({ machine: "bike" }, log, 115).why).toBe(
    "Lighter, because your last time was 20 days ago.",
  );
  expect(next({ machine: "bike" }, log, 116).why).toBe(
    "Lighter, because your last time was 3 weeks ago.",
  );
});

test("the break of a machine is the one of its own last time", () => {
  // Rowed two days before, and the bike is 35 days back
  const rowed = [...log, entry("row-30", 128)];
  expect(next({ machine: "bike" }, rowed, 130).why).toBe(
    "Lighter, because your last time was 5 weeks ago.",
  );
});
