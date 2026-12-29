/** The rules that only cd-base.js of the mock has, which the golden test can't see. */
import { SESSIONS, sessionById, timer } from "../../src/cardio/core";
import { flatWalk, judge, little, shutLine, type Judging } from "../../src/cardio/core/today";
import { gait, stepValues } from "../../src/cardio/core/stepValues";
import { easyId, length, locked, suggest } from "../../src/cardio/core/suggest";
import type { CardioEntry, NextResult } from "../../src/cardio/core";

const calm: Judging = { warned: false, open: [], injured: [], day: {}, me: {}, own: false };
const done = (id: string, day: number, over: Partial<CardioEntry> = {}): CardioEntry => ({
  id,
  machine: "tread",
  day,
  planned: 600,
  done: 600,
  steps: [],
  feel: "ok",
  ...over,
});

test("chest pain closes every workout, also with Do as planned", () => {
  const out = judge("tread-walk-10m", null, { ...calm, warned: true, own: true })!;
  expect(out).toMatchObject({
    kind: "closed",
    line: "You had chest pain. No cardio until a doctor says yes.",
  });
});

test("after legs every machine is easy and says why", () => {
  const out = judge("tread-fastslow", null, { ...calm, day: { legs: true } })!;
  expect(out).toMatchObject({ kind: "easy", can: true });
  expect(out.line).toBe("You may not be rested yet, so do the easy version today.");
  expect(out.ses.steps.every((s) => s.effort <= 2 && !s.inc)).toBe(true);
  expect(judge("tread-fastslow", null, { ...calm, day: { legs: true }, own: true })).toMatchObject({
    kind: "go",
    line: "",
    undo: true,
  });
});

test("jumps become a flat walk after legs", () => {
  const rope = timer("30/30", { ex: "jump-rope" });
  expect(flatWalk(rope)).toMatchObject({ machine: "tread", name: "Easy walk", eased: true });
  expect(flatWalk(rope).steps).toEqual([
    expect.objectContaining({ name: "Walk", effort: 2, inc: 0 }),
  ]);
});

test("a knee that hurts closes the rower, and the walk of a picked run is easy", () => {
  expect(shutLine("row", ["knee"], [])).toBe("Your knee hurts, so no rowing today.");
  expect(shutLine("row", ["knee"], ["knee"])).toBe("Your knee is injured, so no rowing today.");
  expect(shutLine("tread", ["knee"], [])).toBe("");
  const out = judge("row-r3", null, { ...calm, open: ["knee"] })!;
  expect(out).toMatchObject({ kind: "swap", line: "Your knee hurts, so no rowing today." });
  expect(out.ses.machine).toBe("tread");
  expect(judge("tread-walk-10m", null, { ...calm, open: ["head"] })).toMatchObject({
    kind: "closed",
  });
});

test("after 10 to 20 days a picked workout loses one interval, the suggested one doesn't", () => {
  const n: NextResult = { id: "tread-walk-10m", kind: "back", row: 4, why: "", one: true, min: 10 };
  const full = sessionById("tread-fastslow");
  expect(judge("tread-fastslow", n, calm)!.ses.steps.length).toBe(full.steps.length - 2);
  expect(judge("tread-walk-10m", n, calm)!.kind).toBe("go");
});

test("A little: no number goes up, runs become walking, and the head stops", () => {
  const run = little(sessionById("run-5k-w1-a"), "knee", 1, {})!;
  expect(run.steps[1]).toMatchObject({ name: "Walk", run: false, speed: 3.6 });
  const walk = little(sessionById("tread-fastslow"), "knee", 1, {})!;
  expect(walk.steps.slice(1).every((s) => s.effort <= 2 && !s.run && !s.inc)).toBe(true);
  expect(little(sessionById("tread-walk-10m"), "head", 0, {})).toBeNull();
});

test("the clock says Walk or Run", () => {
  expect(gait({ sec: 60, effort: 3, name: "Jog", kind: "work" })).toBe("Run");
  expect(gait({ sec: 60, effort: 2, name: "Walk", kind: "easy" })).toBe("Walk");
  expect(gait({ sec: 60, effort: 2, name: "Walk or jog", kind: "easy" })).toBe("Walk or jog");
});

test("a part of the first rows says what to do, and the stairs say Slowest", () => {
  const row = sessionById("row-r2");
  const drill = row.steps.find((s) => s.kind === "drill")!;
  expect(stepValues(drill, row, {})[0]).toMatchObject({ key: "name", big: drill.name });
  expect(stepValues(drill, row, {}).some((v) => v.key === "effort")).toBe(false);
  const stairs = sessionById("climb-easy-10m");
  expect(stepValues(stairs.steps[0]!, stairs, {})).toEqual([
    expect.objectContaining({ big: "Slowest" }),
  ]);
});

test("the easy workout of 10, 20 or 30 minutes, 10 for somebody new and then the last", () => {
  expect(easyId("tread", [], 10)).toBe("tread-walk-10m");
  expect(easyId("row", [], 10)).toBe("row-r1");
  expect(easyId("climb", [], 10)).toBe("climb-mini");
  expect(easyId("climb", [], 20)).toBe("climb-easy-20m");
  const log = [done("tread-walk-20m", 1, { planned: 1200, done: 1200 })];
  expect(length("tread", log, {}, 3, null)).toBe(20);
  expect(length("tread", log, { tread: { len: 30, own: 1 } }, 3, null)).toBe(30);
  expect(length("tread", log, { tread: { len: 30, own: 0 } }, 3, null)).toBe(20);
});

test("a hard workout stays locked until six are saved without a pain", () => {
  const six = [1, 2, 3, 4, 5, 6].map((d) => done("tread-walk-10m", d));
  const at = (log: CardioEntry[]) => ({ log, today: 10, me: {}, opened: [] as string[] });
  expect(locked("tread-fartlek", at([]))).toBe(true);
  expect(locked("tread-fartlek", at(six.slice(1)))).toBe(true);
  expect(
    locked("tread-fartlek", at([...six.slice(1), done("tread-walk-10m", 7, { hurt: "knee" })])),
  ).toBe(true);
  expect(locked("tread-fartlek", at(six))).toBe(false);
  expect(locked("tread-fartlek", { ...at([]), opened: ["walk"] })).toBe(true);
});

test("the suggested workout first, then the other lengths", () => {
  expect(suggest("tread", { log: [], chosen: 10, plan: null, next: null })).toEqual({
    first: "tread-walk-10m",
    more: ["tread-walk-20m", "tread-walk-30m"],
  });
});

test("a pain that makes a workout easier is its reason, also when the standing parts go", () => {
  const back = judge("bike-threes", null, { ...calm, open: ["back"] })!;
  expect(back).toMatchObject({ kind: "easy", line: "Your back hurts, so this is easier." });
  const standing = Object.values(SESSIONS).find(
    (s) => s.machine === "bike" && s.steps.some((x) => x.stand),
  )!;
  const out = judge(standing.id, null, { ...calm, open: ["shoulder"] })!;
  expect(out).toMatchObject({ kind: "easy", line: "Your shoulder hurts, so this is easier." });
});

test("what stays light after a workout that was too hard says so, whatever the last one was", () => {
  const n = { id: "bike-threes", kind: "go", row: 6, max: 2, why: "Your plan goes on." };
  const id = Object.values(SESSIONS).find(
    (s) => s.machine === "bike" && s.steps.some((x) => x.effort > 2),
  )!.id;
  expect(judge(id, n as NextResult, calm)!.line).toBe(
    "One of the last ones was too hard, so this is easier.",
  );
});
