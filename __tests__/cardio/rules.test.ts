/** The cases of the mock's rules.test.mjs. The ones of its browser script, cd-base.js, are not here. */
import * as index from "../../src/cardio/core";
import { PROGRAMS, STARTS_OF, SHOWN, HARDER, PLAN_OF } from "../../src/cardio/core/programs";
import { LADDER } from "../../src/cardio/core/rules/numbers";
import { SESSIONS, timer } from "../../src/cardio/core/sessions";
import type {
  CardioEntry,
  Entry,
  DayPlace,
  LogStep,
  Machine,
  Me,
  Muscle,
  NextResult,
  Program,
  Session,
  Step,
  TimerEntry,
  TimerOptions,
  TimerPattern,
  Today,
  Track,
} from "../../src/cardio/core/types";

const CD = {
  sessions: SESSIONS,
  programs: PROGRAMS,
  starts: STARTS_OF,
  shown: SHOWN,
  harder: HARDER,
  planOf: PLAN_OF,
  timer,
};
/* The mock's tests hand over only the fields that a case is about. This fills in the rest. */
type LooseTrack = Omit<Track, "machine"> & { machine?: string };
type LooseStep = Omit<Partial<Step>, "speed" | "rate"> & {
  speed?: { of: string; x: number } | number;
  rate?: number[];
};
type LooseEntry = {
  kind?: "timer" | "bike" | "stairs" | "ski";
  day?: number;
  id?: string;
  machine?: string;
  ex?: string;
  sec?: number;
  effort?: number;
  done?: number;
  steps?: LogStep[];
  feel?: string | null;
  p?: Muscle[];
  s?: Muscle[];
};
const full = (e: LooseEntry) =>
  (e.kind
    ? { day: 1, sec: 0, done: 0, ...e }
    : { day: 1, id: "", planned: 0, done: 0, steps: [], ...e }) as CardioEntry | TimerEntry;
type Result = NextResult & { id: string; min: number; week: number };
const step = (s: LooseStep) => ({ sec: 0, effort: 0, name: "", kind: "work", ...s }) as Step;
const CR = {
  ...index,
  LADDER,
  settings: (s: LooseStep, me?: Me) => index.settings(step(s), me),
  next: (track: string | LooseTrack, log: readonly Entry[], today: number, body?: Today) =>
    index.next(track as string | Track, log, today, body) as Result,
  start: (machine: string, key: string, extra?: { km1?: number }) =>
    index.start(machine as Machine, key, extra),
  canPlace: (s: Session, day?: DayPlace): { ok?: boolean; easy?: boolean; why?: string } =>
    index.canPlace(s, day),
  muscles: (e: LooseEntry) => index.muscles(full(e)),
  notRested: (e: LooseEntry) => index.notRested(full(e)),
  isHard: (e: LooseEntry) => index.isHard(full(e)),
  weekMinutes: (log: LooseEntry[]) => index.weekMinutes(log.map(full)),
  nextSteady: (machine: string, steady: number | null, log: readonly Entry[]) =>
    index.nextSteady(machine as Machine, steady, log),
};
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
const starts: Readonly<Record<string, { key: string; label: string }[]>> = CD.starts;
const planOf: Readonly<Record<string, string>> = CD.planOf as Record<string, string>;
const harder = CD.harder as Record<string, string[]>;
const shown = CD.shown as Record<string, Record<string, string[]>>;
const S: Readonly<Record<string, Session>> = CD.sessions,
  P: Readonly<Record<string, Program>> = CD.programs;
const min = (id: string) => S[id]!.min;

const entry = (id: string, day: number, x: Partial<CardioEntry> = {}): CardioEntry => {
  const s = S[id]!;
  return {
    day,
    id,
    machine: s.machine as Machine,
    planned: s.min * 60,
    done: s.min * 60,
    steps: s.steps.map(({ sec, effort, inc }) => ({ sec, effort, inc })),
    feel: "ok",
    hurt: null,
    better: null,
    eased: false,
    ...x,
  };
};
const done = (plan: string, weeks: number) => {
  const log: CardioEntry[] = [];
  let day = 0;
  for (const w of P[plan]!.weeks.slice(0, weeks))
    for (const id of w.s) log.push(entry(id, (day += 2)));
  return log;
};
const at = (track: string | Track, log: CardioEntry[], days = 2, body?: Today) =>
  CR.next(track, log, log.length ? log.at(-1)!.day + days : 100, body);

test("steps add up to the total of the table", () => {
  const table = {
    "tread-find": 20,
    "tread-findjog": 20,
    "tread-easy10": 10,
    "tread-hill10": 10,
    "tread-steady20": 20,
    "tread-fastslow": 30,
    stairs: 20,
    "tread-rolling": 30,
    "tread-waves": 20,
    "tread-longclimb": 30,
    "tread-provence": 30,
    "tread-bends": 30,
    "tread-newton": 30,
    "tread-climb": 30,
    "tread-walkjog": 20,
    "tread-easyrun": 30,
    "tread-easyrun45": 45,
    "tread-progression": 30,
    "tread-fartlek": 30,
    "tread-tempo": 45,
    "tread-4x4": 45,
    "tread-minutes": 30,
    "tread-hillrepeats": 30,
    "ellip-first10": 10,
    "ellip-find": 20,
    "ellip-surges": 10,
    "ellip-twohills": 20,
    "ellip-forwardback": 20,
    "ellip-sixhard": 20,
    "ellip-arms": 20,
    "ellip-steady30": 30,
    "ellip-rolling": 30,
    "ellip-climb": 30,
    "ellip-fourbythree": 30,
    "ellip-mountains": 45,
    "ellip-stairs": 20,
    "ellip-threes": 25,
    "ellip-sevens": 25,
    "row-r1": 10,
    "row-r2": 10,
    "row-r3": 10,
    "row-r5": 20,
    "row-r6": 20,
    "row-r7": 20,
    "row-r8": 20,
    "row-r9": 20,
    "row-r10": 30,
    "row-r11": 30,
    "row-r12": 30,
    "row-r14a": 37,
    "row-r14": 45,
    "row-r15": 45,
    "row-r16": 25,
    "row-t1": 20,
    "run-brisk": 30,
    "run-first": 28,
    "run-ones": 32,
    "run-threes": 33,
    "run-updown": 30.5,
    "run-half": 38,
    "row-mini": 9,
    "tread-mini": 9,
    "ellip-mini": 9,
    "row-mini-4": 19,
    "row-mini-8": 10,
  };
  for (const n of [12, 15, 20, 25, 30, 35, 40, 45]) Object.assign(table, { ["ellip-easy" + n]: n });
  for (const [id, m] of Object.entries(table)) assert.equal(min(String(id)), m, id);
  for (const [id, m] of Object.entries({ "row-r13": 28, "row-t2": 24, "row-t3": 40 }))
    assert.ok(Math.abs(S[id]!.steps.reduce((a, s) => a + s.sec, 0) / 60 - m) < 0.6, id);
  const rowing = (id: string) =>
    S[id]!.steps.filter((s) => s.effort).reduce((a, s) => a + s.sec, 0) / 60;
  for (const [id, m] of [
    ["row-r1", 8],
    ["row-r5", 18],
    ["row-r6", 15],
    ["row-r11", 28],
    ["row-r14a", 33],
    ["row-r14", 40],
    ["row-r15", 39],
    ["row-r16", 23],
  ])
    assert.equal(rowing(String(id)), m, id);
  for (const s of Object.values(S)) {
    assert.ok(s.min > 0 && s.name && s.line && s.who, s.id);
    for (const x of s.steps)
      assert.ok(x.sec > 0 && x.effort >= 0 && x.effort <= 5 && x.name && x.kind, s.id);
  }
});
test("plan weeks match their totals", () => {
  const totals = {
    walk: [60, 65, 77, 70, 90, 96, 106, 111],
    "ellip-1": [32, 39, 50, 50, 60, 65, 70, 75],
    "ellip-2": [80, 85, 100, 80, 100, 105, 105, 95],
    "row-learn": [30, 50, 50, 60, 70, 70],
    "row-fit": [70, 70, 80, 60, 80, 90, 87, 70],
    "row-2k": [88, 90, 93, 50, 105, 103, 90, 54],
    "row-5k": [90, 95, 105, 50, 105, 105, 85, 70],
    "run-5k": [90, 93, 99, 75, 109, 116, 115, 85],
  };
  for (const [id, t] of Object.entries(totals))
    assert.deepEqual(
      P[id]!.weeks.map((w) => Math.round(w.s.reduce((a, x) => a + min(x), 0))),
      t,
      id,
    );
  const running = (id: string) =>
    P[id]!.weeks.map((w) =>
      w.s.reduce(
        (a, x) => a + S[x]!.steps.filter((s) => s.run).reduce((b, s) => b + s.sec / 60, 0),
        0,
      ),
    );
  assert.deepEqual(running("run"), [24, 28.5, 33, 38, 45, 49, 54, 55, 62, 66, 68, 75]);
  assert.deepEqual(
    running("runs"),
    [0, 0, 8, 10, 13, 15, 17, 19, 22, 26, 27, 31, 34, 36, 39, 44, 46, 48, 45, 50],
  );
  for (const [id, m] of [
    ["run-2b", 32.5],
    ["run-6b", 35.5],
    ["run-12c", 40],
    ["runs-4a", 28.5],
    ["runs-16a", 33],
    ["run-ext-5b", 55],
  ])
    assert.equal(min(String(id)), m, id);
});
test("every plan points at workouts that exist, on its machine", () => {
  for (const id of [
    "walk",
    "run",
    "runs",
    "run-ext",
    "ellip-1",
    "ellip-2",
    "row-learn",
    "row-fit",
    "row-2k",
    "row-5k",
    "run-5k",
  ])
    assert.ok(P[id]!, id);
  for (const p of Object.values(P))
    for (const w of p.weeks) {
      assert.equal(w.s.length, p.id === "bike-2" ? 2 : 3);
      for (const id of w.s) {
        assert.ok(S[id]!, id);
        assert.equal(S[id]!.machine, p.machine, id);
      }
    }
});
test("settings give the worked examples", () => {
  for (const s of S.stairs!.steps) assert.equal(index.settings(s, { steady: 5.4 }).speed, 3.6);
  assert.equal(CR.settings({ speed: { of: "steady", x: 1 }, inc: 2 }, { steady: 5.5 }).speed, 4.7);
  assert.equal(
    CR.settings({ speed: { of: "easyrun", x: 1 }, inc: 8, run: true }, { easyrun: 8 }).speed,
    5.9,
  );
  assert.deepEqual(CR.settings({ speed: { of: "steady", x: 1.15 }, inc: 0 }, { steady: 6 }), {
    speed: 6.5,
    inc: 0.5 * Math.round(((6.9 / 6.5 - 1) / 0.09) * 2),
  });
  const jog = { speed: { of: "easyrun", x: 0.85 }, inc: 0, run: true };
  assert.equal(CR.settings(jog, { easy: 4.3, easyrun: 8 }).speed, 4.3);
  assert.equal(CR.settings(jog, { easy: 4.3, easyrun: 9 }).speed, 7.7);
  const at = (lvl: number, me: Me) => CR.settings({ lvl, spm: 120 }, me).lvl;
  assert.deepEqual(
    [-20, -10, 0, 5, 10].map((l) => at(l, { levels: 20, S: 7 })),
    [3, 5, 7, 8, 9],
  );
  assert.deepEqual(
    [-20, -10, 0, 5, 10].map((l) => at(l, { levels: 8, S: 4 })),
    [2, 3, 4, 5, 5],
  );
  assert.equal(CR.settings({ lvl: 10, spm: 120 }, { levels: 8, S: 4 }).spm, 130);
  assert.deepEqual(CR.settings({ lvl: -20, spm: 110 }, { levels: 20, S: 2 }), { lvl: 1, spm: 95 });
  assert.equal(
    CR.settings({ lvl: 0, spm: 120, ramp: "mid" }, { levels: 20, S: 7, ramp: true }).lvl,
    6,
  );
  assert.deepEqual(
    [1, 0.95, 0.91, 0.87].map((split) => CR.settings({ rate: [20, 20], split }, { E: 160 }).split),
    [160, 152, 146, 139],
  );
});
test("6-rules 4.3", () => {
  const e = (machine: Machine, parts: number[][]) => ({
    day: 1,
    id: "none",
    machine,
    steps: parts.map(([m = 0, effort = 0, inc, run]) => ({ sec: m * 60, effort, inc, run: !!run })),
    feel: "ok",
  });
  let m = CR.muscles(e("tread", [[45, 2]]));
  assert.equal(m.calves, 2.7);
  assert.deepEqual(CR.notRested(e("tread", [[45, 2]])), {});
  const hill = e("tread", [[25, 3, 8]]);
  m = CR.muscles(hill);
  assert.deepEqual([m.calves, m.quads, m.glutes, m.hamstrings], [9, 7.5, 7.5, 7.5]);
  assert.equal(CR.notRested(hill).calves, 1);
  const run = e("run", [[30, 2, 0, 1]]);
  m = CR.muscles(run);
  assert.deepEqual([m.quads, m.calves, m.hamstrings, m.glutes, m.adductors], [9, 9, 7.2, 6.3, 5.4]);
  assert.equal(CR.notRested(run).quads, 1);
  const hard = e("run", [
    [16, 4, 0, 1],
    [22, 2, 0, 1],
  ]);
  m = CR.muscles(hard);
  assert.deepEqual([m.quads, m.calves, m.hamstrings], [25.8, 25.8, 20.64]);
  assert.equal(CR.notRested(hard).hamstrings, 2);
  assert.equal(CR.muscles(e("ellip", [[30, 2]])).quads, 4.5);
  assert.deepEqual(CR.notRested(e("ellip", [[30, 2]])), {});
  assert.equal(CR.muscles(e("ellip", [[30, 3]])).glutes, 9);
  assert.equal(CR.notRested(e("ellip", [[30, 3]])).quads, 1);
  assert.equal(CR.muscles(e("row", [[20, 2]])).quads, 4.8);
  assert.deepEqual(CR.notRested(e("row", [[20, 2]])), {});
  const rowh = e("row", [
    [12, 4],
    [18, 2],
  ]);
  m = CR.muscles(rowh);
  assert.deepEqual(
    [m.quads, m.lats, m["upper-back"], m["lower-back"]],
    [15.84, 13.86, 13.86, 11.88],
  );
  assert.equal(CR.notRested(rowh)["lower-back"], 2);
  assert.equal(CR.weekMinutes([hard]), 54);
});
test("every row of 2.3", () => {
  const log = done("walk", 4),
    day = log.at(-1)!.day;
  const add = (x: Partial<CardioEntry>) => [...log, entry("walk-w5-a", day + 2, x)];
  assert.deepEqual(
    [at("walk", log).id, at("walk", log).row, at("walk", log).week],
    ["walk-w5-a", 10, 5],
  );
  let r = at("walk", log, 2, { warning: true });
  assert.deepEqual([r.row, r.kind], [1, "closed"]);
  r = at("walk", add({ hurt: "knee", better: "still" }));
  assert.deepEqual([r.row, r.kind, r.max], [2, "lighter", 2]);
  r = at("walk", add({ hurt: "head" }));
  assert.deepEqual([r.row, r.kind], [2, "closed"]);
  const three = [
    ...log,
    ...[2, 12, 22].map((d) => entry("walk-w5-a", day + d, { hurt: "knee", better: "gone" })),
  ];
  r = at("walk", three);
  assert.deepEqual([r.row, r.kind], [3, "closed"]);
  r = at("walk", log, 12);
  assert.deepEqual([r.row, r.week], [4, 4]);
  r = at("walk", add({ hurt: "knee", better: "gone" }));
  assert.deepEqual([r.row, r.kind, r.min], [5, "back", 15]);
  r = at("walk", add({ eased: true }));
  assert.deepEqual([r.row, r.kind, r.id], [6, "go", "walk-w5-b"]);
  r = at("walk", add({ done: 600 }));
  assert.deepEqual([r.row, r.kind, r.id], [7, "same", "walk-w5-a"]);
  r = at("walk", add({ feel: "hard" }));
  assert.deepEqual([r.row, r.kind, r.notch, r.week], [8, "down", -1, 5]);
  r = at("walk", [...add({ feel: "hard" }), entry("walk-w5-a", day + 4, { feel: "hard" })]);
  assert.deepEqual([r.row, r.kind, r.week], [8, "back", 4]);
  /* week 5 started three times */
  const l = [...log];
  let d = day;
  const hard = () =>
    l.push(
      entry("walk-w5-a", (d += 2), { feel: "hard" }),
      entry("walk-w5-a", (d += 2), { feel: "hard" }),
    );
  const week4 = () => P.walk!.weeks[3]!.s.forEach((id) => l.push(entry(id, (d += 2))));
  hard();
  week4();
  hard();
  week4();
  r = CR.next("walk", l, d + 2);
  assert.deepEqual([r.row, r.kind, r.week], [9, "back", 4]);
  week4();
  assert.equal(CR.next("walk", l, d + 2).week, 5);
  r = at("walk", add({ feel: "easy" }));
  assert.deepEqual([r.row, r.kind, r.id], [10, "go", "walk-w5-b"]);
  r = at("walk", add({}));
  assert.deepEqual([r.row, r.kind, r.id], [11, "go", "walk-w5-b"]);
});
test("free workouts move on the ladder", () => {
  const e = (day: number, x?: Partial<CardioEntry>) => entry("ellip-easy20", day, x);
  assert.deepEqual([CR.next("ellip", [], 1).min, CR.next("ellip", [], 1).max], [10, 2]);
  assert.equal(CR.next("ellip", [e(1)], 3).min, 20);
  assert.equal(CR.next("ellip", [e(1), e(3)], 5).min, 22);
  assert.equal(CR.next("ellip", [e(1, { feel: "easy" })], 3).min, 22);
  assert.equal(CR.next("ellip", [e(1, { feel: "hard" }), e(3, { feel: "hard" })], 5).min, 18);
  assert.equal(
    CR.next({ machine: "run" }, [entry("run-ones", 1, { feel: "easy" })], 3).kind,
    "same",
  );
  assert.equal(CR.next("row", [entry("row-r10", 1, { feel: "easy" })], 3).min, 20);
});
test("every row of 2.4", () => {
  const log = done("walk", 6),
    day = log.at(-1)!.day;
  for (const [gap, week, max] of [
    [9, 7, undefined],
    [10, 6, undefined],
    [20, 6, undefined],
    [21, 5, 3],
    [27, 5, 3],
    [28, 3, 2],
    [55, 3, 2],
    [56, 1, 2],
  ]) {
    const r = CR.next("walk", log, day + gap!);
    assert.deepEqual([r.week, r.max], [week, max], "gap " + gap);
  }
  assert.equal(CR.next("walk", log, day + 12, { ill: true }).week, 5);
  for (const [gap, m, max] of [
    [9, 40, null],
    [10, 40, null],
    [21, 30, 3],
    [28, 24, 2],
    [56, 10, 2],
  ]) {
    const r = CR.afterBreak("ellip", [entry("ellip-easy40", 0)], gap!, { min: 40 });
    assert.deepEqual([r.min, r.max], [m, max], "gap " + gap);
  }
  /* four weeks off the machine count as three at least, eight weeks or never as a new machine */
  assert.equal(
    CR.afterBreak("ellip", [entry("ellip-easy40", 0), entry("row-r3", 29)], 30, { min: 40 }).days,
    21,
  );
  assert.equal(
    CR.afterBreak("ellip", [entry("ellip-easy40", 0), entry("row-r3", 59)], 60, { min: 40 }).min,
    10,
  );
  assert.equal(CR.afterBreak("ellip", [entry("row-r3", 1)], 2, { min: 40 }).entry, true);
  assert.equal(CR.afterBreak("run", [entry("run-1a", 0), entry("row-r3", 29)], 30).days, 30);
  const rowers = done("row-learn", 3);
  assert.equal(CR.next("row-learn", rowers, rowers.at(-1)!.day + 22).id, "row-r3");
  const ell = done("ellip-1", 4),
    r = CR.next("ellip-1", ell, ell.at(-1)!.day + 60);
  assert.deepEqual([r.week, r.id], [1, "ellip-first10"]);
  assert.equal(
    CR.next("ellip-1", [...ell, entry(r.id, ell.at(-1)!.day + 60)], ell.at(-1)!.day + 62).id,
    "ellip-find",
  );
  const ext = done("run-ext", 2),
    x = CR.next("run-ext", ext, ext.at(-1)!.day + 30);
  assert.deepEqual([x.plan, x.week, x.id], ["run", 7, "run-7a"]);
});
test("running after a pain", () => {
  const log = done("run", 4),
    day = log.at(-1)!.day;
  const hurt = (better: "gone" | "still" | null) => [
    ...log,
    entry("run-5a", day + 2, { hurt: "shin", better }),
  ];
  assert.equal(CR.next("run", hurt(null), day + 3).kind, "closed");
  assert.equal(CR.next("run", hurt("gone"), day + 3).kind, "closed");
  assert.equal(CR.next("run", hurt("gone"), day + 5).id, "run-brisk");
  const r = CR.next("run", hurt("gone"), day + 5, { walked: true });
  assert.deepEqual([r.row, r.week, r.id], [5, 4, "run-4a"]);
});
test("a run week needs B and one other", () => {
  const log = [entry("run-1a", 1), entry("run-1c", 3)];
  assert.equal(CR.next("run", log, 5).id, "run-1b");
  assert.equal(CR.next("run", [...log, entry("run-1b", 5)], 7).week, 2);
});

/* minutes without a stop that each answer says the person has */
const longest = (s: Session) => {
  let run = 0,
    most = 0;
  for (const x of s.steps) {
    run = x.effort ? run + x.sec : 0;
    most = Math.max(most, run);
  }
  return most / 60;
};
test("every answer on every machine gives a first workout that exists and that this person can do", () => {
  for (const machine of ["row", "tread", "ellip", "run"]) {
    assert.deepEqual(
      starts[machine]!.map((x) => x.key).filter((k) => k !== "run30"),
      machine === "row" ? ["never", "short", "mid", "long"] : ["short", "mid", "long"],
    );
    for (const { key, label } of starts[machine]!) {
      const r = CR.start(machine, key),
        s = S[r.session]!,
        name = machine + " " + key;
      assert.ok(label && s && r.why && r.week >= 1, name);
      if (r.program) assert.ok(P[r.program]!.weeks[r.week - 1], name);
      const runs = Math.max(0, ...s.steps.filter((x) => x.run).map((x) => x.sec / 60));
      if (machine === "run" && (key === "short" || key === "mid")) assert.equal(runs, 0, name);
      if (key === "short" || key === "mid")
        assert.ok(
          longest(s) <= (key === "mid" ? 20 : 3) || machine === "row" || machine === "run",
          name + " " + longest(s),
        );
      const hardest = Math.max(...s.steps.map((x) => x.effort));
      assert.ok(
        hardest <=
          (key === "long" ||
          key === "run30" ||
          machine === "run" ||
          (machine === "row" && key === "mid")
            ? 3
            : 2),
        name + " effort " + hardest,
      );
    }
  }
  /* after the ladder and the walks, the treadmill leads into the walking plan */
  assert.equal(CR.start("tread", "short").then, "walk");
  assert.equal(
    CR.next({ machine: "tread", answer: "short", then: "walk" }, [entry("tread-walk-20m", 1)], 3)
      .id,
    "walk-w1-a",
  );
  /* r1 finding 1: under 10 minutes and "Run" starts on the treadmill with walking */
  assert.deepEqual(
    [CR.start("run", "short").session, CR.start("run", "short").machine],
    ["tread-mini", "tread"],
  );
  assert.equal(CR.start("row", "short").session, "row-r1");
});
test("1 km in 5:00 is an easy split of 3:08, the 2 km test starts at 0.8 of it", () => {
  const r = CR.start("row", "mid", { km1: 300 });
  assert.equal(r.me.E, 188);
  assert.equal(CR.offerTest("row-t3", r.me), false);
  assert.equal(CR.offerTest("row-t3", { E: 150, minutes: 30 }), true);
  assert.equal(S["row-t2"]!.steps.find((x) => x.m === 2000)!.split, 0.8);
  const plan = done("row-5k", 7),
    last = plan.at(-1)!.day;
  plan.push(entry("row-r7", last + 2), entry("row-r3", last + 4));
  assert.equal(CR.next("row-5k", plan, last + 6, { E: 188 }).id, "row-30");
  assert.equal(CR.next("row-5k", plan, last + 6, { E: 150 }).id, "row-t3");
});
test("a rower without a split gets no number for it", () => {
  assert.equal(CR.settings({ rate: [18, 20], split: 1 }, {}).split, null);
  assert.equal(CR.settings({ speed: { of: "steady", x: 1 }, inc: 0 }, {}).speed, 4.5);
  assert.equal(CR.settings({ speed: { of: "easy", x: 1 }, inc: 0 }, {}).speed, 3.6);
  assert.equal(CR.settings({ lvl: 0, spm: 120 }, {}).lvl, 5);
});
const L = (n: number) => (n === 1 ? "" : "-" + n);
test("the one-minute ladder, L1 to L8", () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
      S["tread-mini" + L(n)]!.steps.reduce((a, x) => a + x.sec, 0),
    ),
    [540, 660, 900, 1140, 840, 900, 660, 600],
  );
  for (const m of ["row", "tread", "ellip"]) {
    const log: CardioEntry[] = [],
      track = { machine: m, answer: "short" };
    let day = 0,
      id;
    if (m === "row") log.push(entry("row-r1", (day += 2)));
    for (let n = 1; n <= 8; n++) {
      id = CR.next(track, log, day + 2).id;
      assert.equal(id, `${m}-mini${L(n)}`);
      if (n === 1)
        assert.equal(
          CR.next(track, [...log, entry(id, day + 2, { feel: "easy" })], day + 4).id,
          `${m}-mini-4`,
        );
      /* the first "Just right" stays, the second moves up. No rating does neither */
      log.push(entry(id, (day += 2), { feel: null }), entry(id, (day += 2)));
      assert.equal(CR.next(track, log, day + 2).id, id);
      log.push(entry(id, (day += 2)));
    }
    assert.equal(
      CR.next(track, log, day + 2).id,
      { row: "row-r2", tread: "tread-walk-10m", ellip: "ellip-first10" }[m],
    );
    const first = CR.next(track, log, day + 2).id;
    if (m !== "row")
      assert.equal(
        CR.next(track, [...log, entry(first, day + 2, { feel: "easy" })], day + 4).id,
        m === "tread" ? "tread-walk-14m" : "ellip-easy12",
      );
    assert.equal(CR.next(m, [entry(`${m}-mini`, 1, { feel: "easy" })], 3).id, `${m}-mini-4`);
    assert.equal(CR.next(m, [entry(`${m}-mini`, 1, { feel: "hard" })], 3).id, `${m}-mini`);
    assert.equal(CR.next(m, [entry(`${m}-mini-8`, 1)], 40).id, `${m}-mini`);
  }
});
test("free workouts move up and do not fall back", () => {
  /* the walks of the ladder: every step has its own workout */
  const track = { machine: "tread", answer: "mid", t: 10, then: "walk" };
  const log: CardioEntry[] = [];
  let day = 0;
  for (const n of [10, 14, 18, 20]) {
    const r = CR.next(track, log, day + 2);
    assert.deepEqual([r.id, r.min], [`tread-walk-${n}m`, n]);
    log.push(entry(r.id, (day += 2), { feel: "easy" }));
  }
  assert.equal(CR.next(track, log, day + 2).id, "walk-w1-a");
  /* "30 minutes or more" keeps its 30 minutes, with no new-machine limit */
  const long = { machine: "tread", answer: "long", t: 30 };
  let r = CR.next(long, [], 1);
  assert.deepEqual([r.id, r.min, r.max], ["tread-steady30", 30, undefined]);
  r = CR.next(long, [entry("tread-steady30", 1), entry("tread-steady30", 3)], 5);
  assert.deepEqual([r.min, r.id], [33, "tread-steady-33m"]);
  /* "Just right" twice is one step on the walks */
  assert.equal(CR.next(track, [entry("tread-walk-10m", 1), entry("tread-walk-10m", 3)], 5).min, 12);
  assert.equal(CR.next(long, [entry("tread-steady30", 1), entry("tread-easy10", 3)], 5).min, 30);
  const run: CardioEntry[] = [];
  for (let d = 1; d <= 33; d += 4) run.push(entry(CR.next({ machine: "run" }, run, d).id, d));
  assert.equal(run.at(-1)!.id, "run-5k-w1-a");
});
test("a plan goes on after an eased workout", () => {
  const log = done("walk", 4),
    day = log.at(-1)!.day;
  log.push(entry("walk-w5-a", day + 2), entry("walk-w5-b", day + 4, { eased: true }));
  assert.equal(CR.next("walk", log, day + 6).id, "walk-w5-c");
  log.push(entry("walk-w5-c", day + 6));
  assert.equal(CR.next("walk", log, day + 8).week, 6);
  /* two eased ones: the week comes again with what is missing */
  const two = [
    ...done("run", 1),
    entry("run-2a", 10, { eased: true }),
    entry("run-2b", 12, { eased: true }),
    entry("run-2c", 14),
  ];
  const r = CR.next("run", two, 16);
  assert.deepEqual([r.week, r.id], [2, "run-2a"]);
});
test("a cleared mark ends the pain", () => {
  const log = [...done("walk", 2), entry("walk-w3-a", 20, { hurt: "knee" })];
  assert.equal(CR.next("walk", log, 100, { hurt: ["knee"] }).row, 2);
  assert.notEqual(CR.next("walk", log, 100, { gone: ["knee"] }).row, 2);
});
test("no effort 4 or 5 for four weeks, then it ends", () => {
  const a = { day: 10, active: false };
  assert.deepEqual([CR.health(a, 10).max, CR.health(a, 37).max, CR.health(a, 38).max], [3, 3, 5]);
  assert.equal(CR.health({ day: 10, pregnant: true }, 100).max, 3);
  assert.equal(CR.health({ treated: true }).open, false);
  for (const s of Object.values(S)) {
    const c = CR.capEffort(s, 3);
    assert.ok(
      c.steps.every((x) => x.effort <= 3),
      s.id,
    );
  }
  const c = CR.cut(S["walk-w5-a"]!, 15);
  assert.equal(
    c.steps.reduce((x, y) => x + y.sec, 0),
    900,
  );
});
test("swap, health, easy version, placing", () => {
  assert.equal(CR.swap("row", ["back"]).ok, "no");
  assert.equal(CR.swap("row", ["ankle"]).ok, "easy");
  assert.equal(CR.swap("run", ["ankle"]).instead, "swim");
  assert.equal(CR.swap("ellip", ["shoulder", "knee"]).ok, "easy");
  assert.equal(CR.swap("run", ["knee"]).instead, "tread");
  assert.equal(CR.swap("tread", ["head"]).instead, null);
  assert.deepEqual(
    [
      CR.health({ signs: true }).open,
      CR.health({ treated: true }).open,
      CR.health({ active: true }).max,
      CR.health({}).max,
    ],
    [false, false, 5, 3],
  );
  for (const s of Object.values(S)) {
    const e = CR.easyVersion(s);
    assert.equal(
      e.steps.reduce((a, x) => a + x.sec, 0),
      s.steps.reduce((a, x) => a + x.sec, 0),
    );
    assert.ok(
      e.steps.every((x) => x.effort <= 2 && !x.inc),
      s.id,
    );
  }
  assert.deepEqual(CR.canPlace(S.stairs!, {}), { ok: true });
  assert.ok(CR.canPlace(S.stairs!, { legsNext: true }).easy);
  assert.ok(CR.canPlace(S["row-r12"]!, { backPrev: true }).easy);
});
test("random histories: always a result, inside the plan, never forward after a break", () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const pick = <T>(a: T[]) => a[rnd(a.length)]!;
  const plans = Object.keys(P);
  for (let h = 0; h < 4000; h++) {
    const id = plans[h % plans.length]!,
      p = P[id]!,
      log = [];
    let day = 0;
    for (let k = rnd(40); k > 0; k--) {
      day += pick([1, 2, 2, 2, 3, 3, 4, 12, 23, 35, 60]);
      const now = CR.next(id, log, day);
      const sid: string = rnd(8) ? now.id : pick(p.weeks.flatMap((w: { s: string[] }) => w.s));
      const hurt = rnd(12) ? null : pick(["knee", "shoulder", "back", "ankle"]);
      log.push(
        entry(sid, day, {
          feel: pick(["easy", "ok", "ok", "hard", null]),
          done: min(sid) * pick([60, 60, 60, 30]),
          hurt,
          better: hurt ? pick(["gone", "gone", "still", null]) : null,
          eased: !rnd(10),
        }),
      );
    }
    const today = day + 2,
      r = CR.next(id, log, today);
    const plan = P[(r.plan || (r.over ? r.now : id))!]!;
    assert.ok(S[r.id!]! && r.why && r.row >= 1 && r.row <= 11 && r.min > 0, id);
    assert.ok(["go", "same", "up", "down", "back", "lighter", "closed"].includes(r.kind), r.kind);
    if (plan) assert.ok(r.week >= 1 && r.week <= plan.weeks.length, id + " " + r.week);
    if (plan && log.length) {
      const later = CR.next(id, log, day + pick([10, 21, 28, 56, 200]));
      if (!later.plan && later.now === r.now && later.row === 4)
        assert.ok(later.week <= r.week, `${id} ${later.week} > ${r.week}`);
    }
    const free = CR.next({ machine: p.machine }, log, today);
    assert.ok(
      S[free.id]! &&
        free.min >= (free.row === 5 ? 5 : /-mini/.test(free.id) ? 9 : 10) &&
        free.min <= 60 &&
        free.why,
      p.machine + " " + free.min,
    );
  }
});
test("free walks stop growing at 45 minutes", () => {
  const log: CardioEntry[] = [];
  let day = 0;
  for (let k = 0; k < 20; k++)
    log.push(
      entry(CR.next({ machine: "tread", answer: "long", t: 30 }, log, day + 2).id, (day += 2), {
        feel: "easy",
      }),
    );
  assert.equal(log.at(-1)!.id, "tread-steady45");
});
test("a finished plan leads into the next one, or into single workouts", () => {
  for (const [plan, after] of [
    ["row-learn", "row-fit"],
    ["ellip-1", "ellip-2"],
    ["run", "run-ext"],
  ] as const) {
    const log = done(plan, P[plan]!.weeks.length),
      r = at(plan, log);
    assert.deepEqual([r.now, r.week, r.id], [after, 1, P[after]!.weeks[0]!.s[0]], plan);
    assert.equal(r.why, `${P[plan]!.name} is done. ${P[after]!.name} comes next.`);
    log.push(entry(r.id, log.at(-1)!.day + 2));
    const two = at(plan, log);
    assert.deepEqual(
      [two.now, two.id, two.turned],
      [after, P[after]!.weeks[0]!.s[1], undefined],
      plan,
    );
  }
  const walk = done("walk", 8),
    r = at("walk", walk);
  assert.deepEqual([r.now, r.id, r.min], [null, "tread-steady45", 45]);
});
test("a free workout gets longer once in 7 days at most", () => {
  const easy = (id: string, d: number) => entry(id, d, { feel: "easy" });
  const log = [easy("ellip-easy20", 1), easy("ellip-easy-22m", 3), easy("ellip-easy-22m", 5)];
  const r = CR.next("ellip", log, 7);
  assert.deepEqual([r.min, r.held], [22, true]);
  assert.equal(CR.next("ellip", [...log, easy("ellip-easy-22m", 10)], 12).min, 24);
  /* the continuous walks are not held */
  const walks = { machine: "tread", answer: "mid", t: 10 };
  assert.equal(CR.next(walks, [easy("tread-walk-10m", 1), easy("tread-walk-14m", 2)], 3).min, 18);
});
test('"I can run 30 minutes" on the treadmill stays with runs', () => {
  const s = CR.start("tread", "run30"),
    track = { machine: "tread", answer: "run30", t: s.t };
  assert.equal(s.session, "tread-easyrun");
  const log: CardioEntry[] = [];
  for (let k = 0, day = 0; k < 16; k++) {
    const r = CR.next(track, log, day + 4);
    assert.ok(
      S[r.id!]!.steps.some((x) => x.run),
      r.id,
    );
    log.push(entry(r.id, (day += 4)));
  }
  assert.equal(log.at(-1)!.id, "tread-easyrun45");
  assert.ok(CR.easyVersion(S["tread-easyrun"]!).steps.some((x) => x.run));
});
test("a yes of the doctor covers only what came before", () => {
  assert.equal(
    CR.next("walk", [entry("walk-w1-a", 9, { hurt: "chest-pain" })], 11, { doctor: 6 }).row,
    1,
  );
});
test("a workout under 80% never moves up", () => {
  const half = (id: string, d: number, x: Partial<CardioEntry>) =>
    entry(id, d, { done: min(id) * 6, ...x });
  for (const answer of ["mid", "long"])
    for (const feel of ["easy", "ok", "hard", null]) {
      const track = { machine: "tread", answer, t: 20 };
      const log = [entry("tread-walk-20m", 1), entry("tread-walk-20m", 3)];
      const offered = CR.next(track, log, 12);
      for (const id of ["stairs", "tread-walk-20m", offered.id]) {
        const r = CR.next(track, [...log, half(id, 12, { feel: feel as CardioEntry["feel"] })], 14);
        assert.ok(
          r.min <= offered.min && r.row !== 10,
          `${answer} ${feel} ${id} ${r.min} ${r.why}`,
        );
      }
    }
  const plan = done("walk", 2),
    r = CR.next("walk", [...plan, half("stairs", 20, {})], 22);
  assert.equal(r.why, "You stopped early, so nothing changes.");
});
test("no ladder for running: the plan screen of a beginner runner has a workout", () => {
  const track = { machine: "tread", answer: "short", then: "runs", id: "runs" };
  for (const t of [track, { id: "run", answer: "short" }, { machine: "run", answer: "short" }])
    assert.ok(S[CR.next(t, [], 5).id]!, JSON.stringify(t));
});
test("bike, stairs and ski count for the muscles", () => {
  const at = (kind: "bike" | "stairs" | "ski", x?: LooseEntry) =>
    CR.muscles({ kind, done: 600, ...x });
  assert.equal(at("bike").quads, 3.6);
  assert.equal(at("stairs").calves, 2.4);
  assert.deepEqual(at("ski", { p: ["lats"], s: ["triceps"] }), { lats: 3.6, triceps: 1.8 });
});
test("names, words and the swim", () => {
  for (const s of Object.values(S))
    assert.ok(
      !/[a-z] \d\d+$|\bten$/i.test(s.name) && !/breaks|(^|\s)\.5 min/.test(s.name + s.line),
      s.id + " " + s.name + " " + s.line,
    );
  assert.equal(CR.swap("run", ["knee"]).say, "Leave this out for now. A flat walk is fine.");
  assert.match(CR.swap("run", ["knee"], true).say, /swim/);
  assert.ok(!/swim/.test(CR.swap("run", ["ankle"]).say));
  const c = CR.capEffort(S["tread-tempo"]!, 3);
  assert.equal(c.name, "Steady run");
});
const sum = (id: string) => S[id]!.steps.reduce((a, s) => a + s.sec, 0) / 60;
test("bike rides and programs", () => {
  const table = {
    first: 15,
    twohills: 20,
    quickfeet: 20,
    threes: 25,
    sevens: 25,
    steady30: 30,
    rolling: 30,
    pyramid: 25,
    stand: 20,
    ones: 25,
    threefours: 30,
    fourfours: 40,
    find: 20,
  };
  for (const [id, m] of Object.entries(table)) assert.equal(sum("bike-" + id), m, id);
  for (const n of [10, 12, 15, 20, 25, 30, 35, 40, 45]) assert.equal(sum("bike-easy" + n), n);
  const weeks = (id: string) =>
    P[id]!.weeks.map((w) => Math.round(w.s.reduce((a, x) => a + S[x]!.min, 0)));
  assert.deepEqual(weeks("bike-1"), [35, 39, 50, 45, 60, 65, 70, 75]);
  assert.deepEqual(weeks("bike-2"), [50, 55, 55, 50, 65, 65, 70, 50]);
});
test("stair workouts, ladder and program", () => {
  const table = {
    mini: 9,
    "mini-2": 11,
    "mini-3": 15,
    "mini-4": 19,
    "mini-5": 14,
    "mini-6": 15,
    "mini-7": 11,
    "mini-8": 10,
    find: 14,
    easy12: 12,
    easy14: 14,
    easy16: 16,
    floors: 20,
    steady: 20,
    six: 23,
  };
  for (const [id, m] of Object.entries(table)) assert.equal(sum("climb-" + id), m, id);
  assert.deepEqual(
    P["climb-16"]!.weeks.map((w) => Math.round(w.s.reduce((a, x) => a + S[x]!.min, 0))),
    [29, 41, 52, 52, 41, 35, 34, 42],
  );
  assert.equal(S.stairs!.machine, "tread");
});
test("bike and stair numbers", () => {
  const me = { bikeS: 7, bikeLevels: 20, stairS: 45 };
  const b = (lvl: number, rpm: number, x?: LooseStep) =>
    CR.settings({ lvl, rpm, effort: 3, ...x }, me);
  assert.deepEqual(
    [-20, -10, 0, 5, 10].map((l) => b(l, 70).lvl),
    [3, 5, 7, 8, 9],
  );
  assert.equal(CR.settings({ lvl: -20, rpm: 65, effort: 1 }, { bikeS: 2 }).rpm, 50);
  assert.equal(
    CR.settings({ lvl: 0, rpm: 70, effort: 3 }, { knob: true }).knob,
    "A bit heavier. Short sentences.",
  );
  assert.equal(CR.settings({ lvl: 5, rpm: 60, effort: 3 }, { knob: true, rpm: 75 }).rpm, 65);
  assert.equal(CR.settings({ lvl: 0, rpm: 70, effort: 3 }, { bikeS: 7, watts: 100 }).watts, 100);
  assert.deepEqual(
    [1, 2, 3, 4].map((effort) => CR.settings({ stair: true, effort }, me).spm),
    [27, 34, 45, 54],
  );
  assert.equal(CR.settings({ stair: true, effort: 3 }, {}).spm, 24);
  assert.equal(CR.settings({ stair: true, effort: 2, slow: true }, me).spm, 24);
  assert.equal(CR.settings({ stair: true, effort: 3, stage: 6 }, {}).spm, 59);
  assert.equal(CR.settings({ stair: true, effort: 2 }, { stairLevels: true, stairS: 6 }).lvl, 4);
});
test("bike and stair muscles and rest", () => {
  const m = CR.muscles(entry("bike-easy30", 1));
  assert.deepEqual([m.quads, m.glutes], [4.5, 3]);
  assert.deepEqual(CR.notRested(entry("bike-easy30", 1)), {});
  assert.equal(CR.muscles(entry("bike-steady30", 1)).quads, 7.92);
  assert.equal(CR.notRested(entry("bike-fourfours", 1)).quads, 2);
  assert.equal(CR.notRested(entry("bike-fourfours", 1)).glutes, 1);
  assert.equal(CR.muscles(entry("climb-steady", 1)).quads, 5.58);
  assert.equal(CR.muscles({ kind: "bike", done: 600 }).quads, 3.6);
  assert.equal(CR.muscles({ kind: "stairs", done: 600 }).glutes, 3.6);
});
test("timer", () => {
  const t = (p: TimerPattern, o?: TimerOptions) => CD.timer(p, o),
    secs = (s: Session) => s.steps.reduce((a, x) => a + x.sec, 0);
  assert.equal(secs(t("30/30")), 900);
  assert.equal(t("30/30").work, 300);
  assert.equal(secs(t("30/30", { hard: true })), 1260);
  assert.equal(t("30/30", { easier: true }).work, 200);
  assert.equal(secs(t("60/60")), 900);
  assert.equal(secs(t("minutes", { minutes: 10 })), 600);
  assert.equal(t("30/30", { rounds: 4 }).rounds, 4);
  const e = CR.timerEntry(t("30/30", { hard: true, ex: "x" }), 9999);
  assert.deepEqual([e.kind, e.ex, e.sec, e.effort], ["timer", "x", 300, 4]);
  assert.ok(CR.isHard(e));
  assert.equal(CR.muscles({ ...e, p: ["front-delts"], s: ["side-delts"] })["front-delts"], 3.6);
  assert.equal(CR.muscles({ ...e, p: ["front-delts"], s: ["side-delts"] })["side-delts"], 1.8);
  assert.equal(
    CR.muscles({ kind: "timer", ex: "jump-rope", sec: 600, effort: 3, p: ["calves"], s: [] })
      .calves,
    6,
  );
  assert.equal(CR.muscles({ kind: "timer", ex: "walking", sec: 600, effort: 2 }).calves, 0.6);
  assert.equal(CR.weekMinutes([e]), 10);
  assert.equal(CR.timerEntry(t("30/30"), 180 + 45).sec, 30);
});
test("bike and stairs: start, next, pain, legs", () => {
  assert.equal(CR.start("bike", "short").session, "bike-mini");
  assert.equal(CR.start("bike", "mid").session, "bike-first");
  assert.equal(CR.start("climb", "short").session, "climb-mini");
  assert.equal(CR.start("climb", "mid").session, "climb-find");
  assert.equal(CR.next({ machine: "bike" }, [], 100).id, "bike-first");
  assert.equal(CR.next({ machine: "climb" }, [], 100).id, "climb-mini");
  assert.equal(CR.next("climb-16", [], 100).id, "climb-mini");
  assert.equal(CR.next("climb-16", done("climb-16", 1), 8).week, 2);
  assert.equal(CR.next("bike-2", done("bike-2", 1), 5).week, 2);
  const easy = [entry("bike-easy20", 1, { feel: "easy" })];
  assert.equal(CR.next({ machine: "bike" }, easy, 3).id, "bike-easy25");
  const hard = [entry("bike-easy20", 1), entry("bike-easy20", 3, { feel: "hard" })];
  assert.equal(CR.next({ machine: "bike" }, hard, 5).kind, "down");
  const hurt = CR.next("bike-1", [entry("bike-first", 1, { hurt: "knee", better: "still" })], 3);
  assert.deepEqual([hurt.kind, hurt.max], ["lighter", 2]);
  assert.equal(
    CR.next({ machine: "climb" }, [entry("climb-easy12", 1, { hurt: "knee", better: "still" })], 3)
      .kind,
    "closed",
  );
  assert.equal(CR.swap("bike", ["shoulder"]).ok, "yes");
  assert.equal(CR.swap("bike", ["knee"]).ok, "easy");
  assert.equal(CR.swap("bike", ["head"]).ok, "no");
  assert.equal(CR.swap("climb", ["knee"]).ok, "no");
  assert.equal(CR.swap("rope", ["shoulder"]).ok, "no");
  assert.equal(CR.swap("jump", ["shoulder"]).ok, "easy");
  assert.equal(CR.swap("armerg", ["knee"]).ok, "yes");
  assert.equal(CR.swap("ski", ["knee"]).ok, "easy");
  assert.equal(CR.timerColumn("burpee"), "floor");
  assert.ok(CR.canPlace(S["climb-easy12"]!, { legsPrev: true }).easy);
  assert.ok(CR.canPlace(S["climb-easy12"]!, { legsNext: true }).ok);
  assert.ok(CR.canPlace(S["bike-ones"]!, { legsNext: true }).easy);
  const walk = CR.easyVersion(S["climb-steady"]!);
  assert.deepEqual([walk.machine, walk.name, walk.min], ["tread", "Easy walk", 20]);
  const ride = CR.easyVersion(S["bike-quickfeet"]!);
  assert.ok(ride.steps.every((s) => s.effort <= 2 && s.lvl! <= -10 && s.rpm! <= 70));
  const log = CR.logSteps(S["tread-easy10"]!, { easy: 4 });
  assert.equal(log[1]!.speed, 4);
  assert.ok(CR.offerTest("climb-find", { minutes: 5 }));
  assert.ok(!CR.offerTest("climb-find", { minutes: 2 }));
});
test("nextSteady", () => {
  const h = (machine: Machine, ...feels: (string | null | Partial<CardioEntry>)[]) =>
    feels.map((f, i) => ({
      day: i,
      id: machine + "-easy12",
      machine,
      planned: 720,
      done: 720,
      hurt: null,
      eased: false,
      ...(typeof f === "string" || f === null ? { feel: f } : f),
    }));
  const n = (m: Machine, s: number | null, ...f: (string | Partial<CardioEntry>)[]) =>
    index.nextSteady(m, s, h(m, ...f) as CardioEntry[]);
  assert.equal(n("bike", 7, "easy"), 7);
  assert.equal(n("bike", 7, "easy", "easy"), 8);
  assert.equal(n("bike", 7, "easy", "easy", "easy"), 7);
  assert.equal(n("bike", 7, "easy", "ok", "easy"), 7);
  assert.equal(n("bike", 7, "hard"), 6);
  assert.equal(n("bike", 1, "hard"), 1);
  assert.equal(n("bike", 20, "easy", "easy"), 20);
  assert.equal(n("bike", null, "hard"), null);
  assert.equal(n("bike", 7, "easy", { feel: "easy", hurt: "knee" }), 7);
  assert.equal(n("bike", 7, { feel: "easy", hurt: "knee" }, "easy"), 7);
  assert.equal(n("bike", 7, "hard", { feel: "hard", eased: true }), 7);
  assert.equal(n("climb", 45, "hard"), 42);
  assert.equal(n("climb", 45, "easy", "easy"), 48);
  assert.equal(n("climb", 25, "hard"), 24);
  assert.equal(n("climb", 6, "hard"), 5);
});
test("a slow stair climber gets breaks on easy workouts", () => {
  for (const id of ["climb-easy12", "climb-easy14", "climb-easy16"]) {
    const s = CR.stairBreaks(S[id]!, { stairS: 30 });
    assert.equal(s.steps.reduce((a, x) => a + x.sec, 0) / 60, S[id]!.min);
    assert.equal(s.min, S[id]!.min);
    const mid = s.steps.slice(1, -1);
    assert.ok(
      mid.every((x, i) => x.sec === 60 && x.effort === (i % 2 ? 0 : 2)),
      id,
    );
    assert.equal(CR.stairBreaks(s, { stairS: 30 }), s);
  }
  assert.equal(CR.stairBreaks(S["climb-easy12"]!, { stairS: 32 }), S["climb-easy12"]!);
  assert.equal(CR.stairBreaks(S["climb-easy12"]!, {}), S["climb-easy12"]!);
  assert.equal(
    CR.stairBreaks(S["climb-easy12"]!, { stairS: 8, stairLevels: true }),
    S["climb-easy12"]!,
  );
  assert.equal(CR.stairBreaks(S["climb-steady"]!, { stairS: 28 }), S["climb-steady"]!);
});
test("hard rides and stairs stay closed for a beginner", () => {
  const gated = Object.values(S).filter(
    (s) =>
      ["bike", "climb"].includes(s.machine) &&
      index.isHard({
        kind: undefined,
        day: 1,
        id: s.id,
        machine: "bike",
        planned: 0,
        done: 0,
        steps: s.steps,
      }),
  );
  assert.equal(gated.length, 4);
  for (const s of gated) {
    assert.ok(s.needs!.gate, s.id);
    assert.ok(!CR.met(s, [], "short"), s.id);
  }
  const e = (id: string, x?: Partial<CardioEntry>): CardioEntry => ({
    day: 1,
    id,
    machine: S[id]!.machine as Machine,
    planned: 0,
    steps: [],
    done: S[id]!.min * 60,
    feel: "ok",
    hurt: null,
    ...x,
  });
  assert.ok(CR.met(S["bike-ones"]!, [e("bike-easy30")], "mid"));
  assert.ok(!CR.met(S["bike-ones"]!, [e("bike-easy30", { feel: "hard" })], "mid"));
  assert.ok(!CR.met(S["bike-threefours"]!, [e("bike-ones")], "long"));
  assert.ok(CR.met(S["bike-threefours"]!, [e("bike-ones"), e("bike-ones")], "long"));
  assert.ok(!CR.met(S["climb-six"]!, [], "long"));
  assert.ok(CR.met(S["climb-six"]!, [e("climb-steady")]));
  assert.ok(!CR.met(S["bike-stand"]!, Array(5).fill(e("bike-easy20"))));
  assert.ok(CR.met(S["bike-stand"]!, Array(6).fill(e("bike-easy20"))));
  assert.ok(!CR.met(P["bike-2"]!, [], "mid"));
  assert.ok(CR.met(P["bike-2"]!, [], "long"));
  assert.ok(!CR.met(S["climb-find"]!, [], "short"));
  assert.ok(CR.met(S["climb-find"]!, [], "mid"));
  for (const s of Object.values(S))
    if (["bike", "climb"].includes(s.machine) && s.needs) assert.ok(s.needs!.gate, s.id);
  for (const m of ["bike", "climb"]) {
    assert.ok(planOf[m]! in P);
    assert.ok(harder[m]!.every((id) => S[id]!));
    assert.ok(
      Object.values(shown[m]!)
        .flat()
        .every((id) => S[id]!),
    );
  }
});
