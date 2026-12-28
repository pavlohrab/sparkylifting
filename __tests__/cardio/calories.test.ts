/** The cases of the mock's calories.test.mjs. */
import * as CAL from "../../src/cardio/core/calories";
import type { CardioEntry, LogStep, Machine } from "../../src/cardio/core/types";

/* the few calls of node:assert that the mock's tests use */
const assert = {
  equal: (a: unknown, b: unknown, note?: unknown) => expect([note, a]).toEqual([note, b]),
  notEqual: (a: unknown, b: unknown) => expect(a).not.toBe(b),
  deepEqual: (a: unknown, b: unknown, note?: unknown) => expect([note, a]).toStrictEqual([note, b]),
  ok: (a: unknown, note?: unknown) => {
    if (!a) throw new Error(`Not true: ${String(note ?? "")}`);
  },
  match: (a: string | undefined, b: RegExp) => expect(a).toMatch(b),
};
const entry = (machine: Machine, steps: LogStep[]): CardioEntry => ({
  day: 1,
  id: "",
  machine,
  planned: 0,
  done: 0,
  steps,
});
const one = (machine: Machine, min: number, x: Partial<LogStep> = {}) =>
  entry(machine, [{ sec: min * 60, effort: 3, ...x }]);
const is = (got: number, want: number) => assert.equal(Math.round(got), want);

test("10-calories section 1, 75 kg", () => {
  is(CAL.cardio(one("tread", 30, { speed: 5 }), 75), 94);
  is(CAL.cardio(one("tread", 30, { speed: 4.8, inc: 12 }), 75), 284);
  is(CAL.cardio({ ...one("tread", 30, { speed: 4.8, inc: 12 }), gripping: true }, 75), 213);
  is(CAL.cardio(one("run", 30, { speed: 8, run: true }), 75), 270);
  is(CAL.cardio(one("row", 20, { split: 135 }), 75), 204);
  is(CAL.cardio(one("row", 20), 75), 100);
  is(CAL.cardio(one("ellip", 30), 75), 150);
  is(CAL.swim({ meters: 1000, secPer100: 150, stroke: "crawl" }, 75), 179);
  is(CAL.swim([{ meters: 1000, secPer100: 150, stroke: "breast" }], 75), 224);
  is(CAL.polo({ min: 60, effort: 3 }, 75), 450);
  is(CAL.polo({ min: 10, effort: 5, eggbeater: true }, 75), 110);
  is(CAL.lift(20, 60, 75), 160);
  is(CAL.cardio(one("bike", 30), 75), 150);
  is(CAL.cardio(one("climb", 20), 75), 150);
  is(
    CAL.cardio({ kind: "timer", day: 1, ex: "ski-erg", sec: 1200, effort: 3, done: 1200 }, 75),
    125,
  );
});

test("rest, unknown weight, rounding, limits", () => {
  is(CAL.cardio(entry("ellip", [{ sec: 600, effort: 0 }]), 75), 0);
  is(CAL.cardio(one("ellip", 30)), 140); // 70 kg
  assert.equal(CAL.show(179.4), 170);
  assert.equal(CAL.show(9.9), 0);
  is(CAL.cardio(one("tread", 30, { speed: 5, inc: -5 }), 75), 94);
  assert.equal(
    CAL.cardio(one("tread", 30, { speed: 4.8, inc: 20 }), 75),
    CAL.cardio(one("tread", 30, { speed: 4.8, inc: 15 }), 75),
  );
  is(CAL.cardio(one("tread", 30), 75), 113); // speed unknown: walk table
  is(
    CAL.cardio({ ...entry("run", [{ sec: 1800, effort: 3, run: true }]), done: 1800, km: 4 }, 75),
    270,
  );
  is(CAL.cardio({ kind: "bike", done: 1800 }, 75), 150);
  is(CAL.swim({ meters: 1000, stroke: "crawl" }, 75, true), 134);
  is(
    CAL.polo({ min: 60, effort: 3, swim: [{ meters: 1000, secPer100: 150, stroke: "crawl" }] }, 75),
    442,
  ); // 179 + 35 min at 6 MET
  is(CAL.polo({ min: 60 }, 75), 0);
  is(CAL.lift(0, 60, 75), 0);
});
