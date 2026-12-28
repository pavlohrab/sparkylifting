/**
 * Makes golden.json: what the mock's JavaScript answers, as one hash for each case. The jest test
 * asks the TypeScript the same and compares.
 *
 *   node __tests__/cardio/golden/make.mjs <folder of the mock>
 *     writes golden.json and names the mock's files and the cases that changed since the last one
 *   node __tests__/cardio/golden/make.mjs <folder of the mock> --show "<case>"
 *     prints what the mock answers for one case, and writes nothing
 *
 * A case is [name, function, ...arguments]. Each argument is a list of values, and the function is
 * called with every combination of them.
 */
/* global test, expect */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const short = (text) => createHash("sha1").update(text).digest("hex").slice(0, 12);

/* keys in order, so that only the values count */
const canonical = (value) =>
  JSON.stringify(value, (_key, x) => {
    if (typeof x === "number" && !Number.isFinite(x)) return String(x);
    if (!x || typeof x !== "object" || Array.isArray(x)) return x;
    return Object.fromEntries(
      Object.keys(x)
        .sort()
        .map((k) => [k, x[k]]),
    );
  });

/* ---- references in the arguments ---- */
function entry(api, id, day, over = {}) {
  const s = api.CD.sessions[id];
  return {
    day,
    id,
    machine: s.machine,
    planned: s.min * 60,
    done: s.min * 60,
    steps: s.steps.map(({ sec, effort, inc }) => ({ sec, effort, inc })),
    feel: "ok",
    hurt: null,
    better: null,
    eased: false,
    ...over,
  };
}
/* {from: plan id or list of workout ids, n: how many, last: what is different in the newest ones} */
function makeLog(api, { from, n, last = [], every = {} }) {
  const ids = typeof from === "string" ? api.CD.programs[from].weeks.flatMap((w) => w.s) : from;
  const log = Array.from({ length: n }, (_, i) =>
    entry(api, ids[i % ids.length], 2 * (i + 1), every),
  );
  const next = ids[n % ids.length];
  last.forEach((over, i) =>
    log.push(entry(api, over.id ?? next, 2 * (n + i + 1), { ...every, ...over })),
  );
  return log;
}
function resolve(api, x) {
  if (Array.isArray(x)) return x.map((v) => resolve(api, v));
  if (!x || typeof x !== "object") return x;
  if ("$s" in x) return api.CD.sessions[x.$s];
  if ("$e" in x) return entry(api, x.$e[0], x.$e[1], resolve(api, x.$e[2] ?? {}));
  if ("$log" in x) return makeLog(api, x.$log);
  if ("$call" in x)
    return call(
      api,
      x.$call[0],
      x.$call.slice(1).map((v) => resolve(api, v)),
    );
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, resolve(api, v)]));
}

const OWN = {
  data: (api, key, id) => (id === undefined ? api.CD[key] : api.CD[key][id]),
  ids: (api, key) => Object.keys(api.CD[key]).sort(),
  settings: (api, s, me) => s.steps.map((step) => api.CR.settings(step, me)),
  nextAfter: (api, track, log, gap, body) =>
    api.CR.next(track, log, log.length ? log[log.length - 1].day + gap : 100, body),
  easyLenAfter: (api, machine, log, gap, hold) =>
    api.CR.easyLen(machine, log, log.length ? log[log.length - 1].day + gap : 100, hold),
  /* a history that does mostly what the rules propose, the same for the same seed */
  history: (api, track, seed) => {
    let state = seed;
    const rnd = (n) => (state = (state * 48271) % 2147483647) % n;
    const pick = (list) => list[rnd(list.length)];
    const plan = typeof track === "string" ? api.CD.programs[track] : undefined;
    const log = [];
    const out = [];
    let day = 0;
    for (let k = 0; k < 60; k++) {
      day += pick([2, 2, 2, 3, 3, 4, 8, 8, 12, 23, 35, 60]);
      const now = api.CR.next(track, log, day);
      out.push(now);
      const id = rnd(10) || !plan ? now.id : pick(plan.weeks.flatMap((w) => w.s));
      const hurt = rnd(16) ? null : pick(["knee", "shoulder", "back", "ankle"]);
      const planned = api.CD.sessions[id].min * 60;
      log.push(
        entry(api, id, day, {
          feel: pick(["easy", "easy", "ok", "ok", "ok", "hard", null]),
          done: (planned * pick([1, 1, 1, 1, 1, 1, 0.5])) | 0,
          hurt,
          better: hurt ? pick(["gone", "gone", "still", null]) : null,
          eased: !rnd(14),
          ...(rnd(20) ? {} : { ill: true }),
        }),
      );
    }
    return out;
  },
};
function call(api, fn, args) {
  if (OWN[fn]) return OWN[fn](api, ...args);
  const [group, name] = fn.split(".");
  return api[group][name](...args);
}
function run(api, [, fn, ...axes]) {
  const out = [];
  const walk = (args) => {
    if (args.length === axes.length) {
      out.push(call(api, fn, resolve(api, args)));
      return;
    }
    for (const value of axes[args.length]) walk([...args, value]);
  };
  walk([]);
  return out;
}

export const answers = (api, c) => canonical(run(api, c));

/** The hash of each case, by its name. */
export const hashes = (api, cases) =>
  Object.fromEntries(cases.map((c) => [c[0], short(canonical(run(api, c)))]));

/* ---- the cases ---- */
const MES = [
  {},
  { easy: 4.3, steady: 5.4, easyrun: 8, levels: 20, S: 7, ramp: true, spm: 120, E: 160 },
  { easy: 5, steady: 6.6, easyrun: 9.5, maxInc: 4, run: 9, levels: 8, S: 4, spm: 135, E: 188 },
  { levels: 20, S: 2, ramp: true, bikeS: 2, rpm: 90, watts: 120, stairS: 28, E: null },
  { bikeS: 18, bikeLevels: 20, rpm: 55, recumbent: true, stairS: 70, stairSlow: 30 },
  { knob: true, stairLevels: true, stairS: 6 },
  { showSteps: true },
];
const BY_AREA = [
  "shoulder",
  "arm",
  "back",
  "hip",
  "knee",
  "ankle",
  "head",
  "other",
  "chest",
  "abs",
  "lats",
  "thigh",
  "quads",
  "hamstrings",
  "buttock",
  "glutes",
  "groin",
  "adductors",
  "neck",
  "foot",
  "calf",
  "calves",
  "shin",
  "shins",
  "lower-back",
  "upper-back",
  "biceps",
  "triceps",
  "forearms",
  "obliques",
  "traps",
  "nothing",
];
const COLUMNS = [
  "tread",
  "walk",
  "incline",
  "run",
  "ellip",
  "row",
  "bike",
  "climb",
  "ski",
  "rope",
  "jump",
  "floor",
  "ropes",
  "armerg",
];
const TIMER_EX = [
  "ski-erg",
  "arm-ergometer",
  "jump-rope",
  "walking",
  "stair-climber",
  "battle-rope-waves",
  "shadowboxing",
  "lateral-shuffle",
  "shuttle-run",
  "jumping-jack",
  "high-knees",
  "burpee",
];
const DAYS = [
  {},
  { legs: true },
  { legsPrev: true },
  { legsNext: true },
  { sore: true },
  { notRested: true },
  { hardNext: true },
  { hardPrev: true },
  { back: true },
  { backPrev: true },
  { usual: 20 },
];
/* the newest workouts of a log */
const LASTS = [
  [],
  [{ feel: "easy" }],
  [{ feel: "hard" }],
  [{ feel: "hard" }, { feel: "hard" }],
  [{ feel: null, done: 300 }],
  [{ done: 300 }, { done: 300 }, { done: 300 }],
  [{ eased: true }],
  [{ eased: true }, { eased: true }],
  [{ hurt: "knee", better: "still" }],
  [{ hurt: "knee", better: "gone" }],
  [{ hurt: "shin", better: "gone" }, {}],
  [{ hurt: "knee" }, { hurt: "knee" }, { hurt: "knee" }],
  [{ hurt: "head" }],
  [{ hurt: "chest-pain" }],
  [{ ill: true }],
];
const BODIES = [
  {},
  { hurt: ["shoulder"] },
  { hurt: ["knee"] },
  { hurt: ["head"] },
  { gone: ["knee"], walked: true },
  { checked: ["knee"] },
  { warning: true },
  { warning: true, doctor: true },
  { doctor: 40 },
  { sore: true },
  { notRested: true },
  { ill: true },
  { E: 188 },
  { E: 150 },
];
const GAPS = [2, 12, 22, 30, 60];

/* free workouts of a machine, from the start and at a length */
const tracksOf = (machine) => [machine, { machine, t: 20 }, { machine, t: 30 }];

export function makeCases(api) {
  const { sessions, programs } = api.CD;
  const cases = [];
  const add = (name, fn, ...axes) => cases.push([name, fn, ...axes]);
  for (const key of ["sessions", "programs"]) add(`ids ${key}`, "ids", [key]);
  for (const id of Object.keys(programs)) add(`plan ${id}`, "data", ["programs"], [id]);

  for (const id of Object.keys(sessions)) {
    const s = { $s: id };
    const logged = (me) => ({ $e: [id, 5, { steps: { $call: ["CR.logSteps", s, me] } }] });
    add(`workout ${id}`, "data", ["sessions"], [id]);
    add(`settings ${id}`, "settings", [s], MES);
    add(`logSteps ${id}`, "CR.logSteps", [s], MES.slice(0, 4));
    add(
      `coach ${id}`,
      "CC.script",
      [s],
      ["min", "normal", "talk"].flatMap((level) =>
        [false, true].map((pausePod) => ({ level, pausePod, me: MES[1] })),
      ),
    );
    add(`coach knob ${id}`, "CC.script", [s], [{}, { level: "talk", me: MES[5] }]);
    add(`before ${id}`, "CC.before", [s]);
    add(`easy ${id}`, "CR.easyVersion", [s], [{}, { walk: true }]);
    add(`cap ${id}`, "CR.capEffort", [s], [2, 3]);
    add(`cut ${id}`, "CR.cut", [s], [5, 10, 17, 200]);
    add(`breaks ${id}`, "CR.stairBreaks", [s], [{ stairS: 28 }, { stairS: 40 }, {}]);
    add(
      `coach easy ${id}`,
      "CC.script",
      [{ $call: ["CR.easyVersion", s] }],
      [{ level: "talk", me: MES[1] }],
    );
    add(`place ${id}`, "CR.canPlace", [s], DAYS);
    add(`hard ${id}`, "CR.isHard", [s]);
    const done = [{}, { feel: "hard" }, { eased: true }, { arms: true }].map((o) => ({
      $e: [id, 40, o],
    }));
    add(`muscles ${id}`, "CR.muscles", done);
    add(`rested ${id}`, "CR.notRested", done, [[], [{ $e: [id, 30, { feel: "hard" }] }]]);
    add(`week ${id}`, "CR.weekMinutes", done);
    add(`kcal ${id}`, "CAL.cardio", [logged(MES[1]), logged(MES[3])], [75, 0]);
  }

  for (const id of Object.keys(programs)) {
    const total = programs[id].weeks.flatMap((w) => w.s).length;
    const some = [
      ...new Set([0, 1, 2, 3, 5, 8, 11, 14, 20, 23, 29, 33, total - 3, total - 1, total]),
    ].filter((n) => n >= 0 && n <= total);
    const logs = some.flatMap((n) => [{ $log: { from: id, n } }]);
    add(
      `next ${id} along the plan`,
      "nextAfter",
      [id],
      Array.from({ length: total + 1 }, (_, n) => ({ $log: { from: id, n } })),
      [2],
      [{}],
    );
    add(`next ${id} breaks`, "nextAfter", [id], logs, GAPS, [{}, { ill: true }]);
    add(
      `next ${id} body`,
      "nextAfter",
      [id],
      logs.filter((_, i) => i % 3 === 1),
      [2, 30],
      BODIES,
    );
    add(
      `next ${id} newest`,
      "nextAfter",
      [id],
      some.flatMap((n) => LASTS.map((last) => ({ $log: { from: id, n, last } }))),
      [1, 3, 12],
      [{}],
    );
    add(
      `next ${id} slow`,
      "nextAfter",
      [id, { id, start: 3 }],
      [{ feel: "hard" }, { done: 600 }, { eased: true }, { feel: "easy" }].flatMap((every) =>
        [3, 7, 12, total].map((n) => ({ $log: { from: id, n: Math.min(n, total), every } })),
      ),
      [2, 25],
      [{}],
    );
    add(
      `met ${id}`,
      "CR.met",
      [{ $call: ["data", "programs", id] }],
      [[], { $log: { from: ["bike-easy30"], n: 1 } }],
    );
  }

  const free = {
    tread: ["tread-walk-10m", "tread-walk-20m", "tread-steady30", "tread-easy10"],
    ellip: ["ellip-easy20", "ellip-first10", "ellip-mini"],
    row: ["row-r3", "row-r10", "row-mini-8", "row-r1"],
    bike: ["bike-easy20", "bike-first", "bike-mini-8"],
    climb: ["climb-mini-8", "climb-easy12", "climb-mini"],
    run: ["run-first", "run-ones", "run-5k-w1-a"],
  };
  for (const [machine, ids] of Object.entries(free)) {
    const tracks = tracksOf(machine);
    const logs = ids.flatMap((id) =>
      [0, 1, 2, 4, 9, 16].flatMap((n) =>
        LASTS.slice(0, 9).map((last) => ({ $log: { from: [id], n, last } })),
      ),
    );
    add(`free ${machine}`, "nextAfter", tracks, logs, [3], [{}]);
    add(
      `free ${machine} easy run of it`,
      "nextAfter",
      tracks,
      ids.flatMap((id) =>
        [3, 8, 20, 30].flatMap((n) =>
          ["easy", "ok"].map((feel) => ({ $log: { from: [id], n, every: { feel } } })),
        ),
      ),
      [2, 8],
      [{}],
    );
    add(
      `free ${machine} breaks and body`,
      "nextAfter",
      tracks,
      ids.map((id) => ({ $log: { from: [id], n: 5 } })),
      GAPS,
      BODIES,
    );
    add(
      `ladder ${machine}`,
      "nextAfter",
      tracks,
      Array.from({ length: 20 }, (_, n) => ({
        $log: {
          from: [
            `${machine === "run" ? "tread" : machine}-mini`,
            `${machine === "run" ? "tread" : machine}-mini-4`,
          ],
          n,
        },
      })),
      [2],
      [{}],
    );
    add(
      `break ${machine}`,
      "CR.afterBreak",
      [machine],
      [[], { $log: { from: [ids[0]], n: 3 } }],
      [8, 16, 27, 28, 34, 62],
      [{}, { week: 6, min: 40 }, { min: 22, ill: true }],
    );
    add(
      `steady ${machine}`,
      "CR.nextSteady",
      [machine],
      [undefined, 1, 5, 20, 28, 45],
      [
        [],
        ...[["easy"], ["easy", "easy"], ["hard"], ["ok", "easy", "easy", "easy", "easy"]].map(
          (feels) => feels.map((feel, i) => ({ $e: [ids[0], i + 1, { feel }] })),
        ),
      ],
    );
  }

  /* "Too hard", and what follows it */
  const hard = { feel: "hard" };
  const light = { eased: true };
  const AFTER_HARD = [
    [hard, light],
    [hard, light, light],
    [hard, light, { eased: true, feel: null }, {}],
    [hard, light, hard, light],
    [hard, light, hard, light, light],
    [hard, light, { hurt: "knee", better: "gone" }, light],
    [hard, light, { hurt: "shoulder", better: "gone" }, light, light],
    [hard, light, { eased: true, done: 200 }, light],
    [hard, light, { eased: true, feel: "hard" }, light],
    [hard, hard, light, light, {}],
  ];
  for (const id of Object.keys(programs))
    add(
      `lighter ${id}`,
      "nextAfter",
      [id],
      [0, 3, 8].flatMap((n) => AFTER_HARD.map((last) => ({ $log: { from: id, n, last } }))),
      [2, 12],
      [{}],
    );
  for (const [machine, ids] of Object.entries(free))
    add(
      `lighter free ${machine}`,
      "nextAfter",
      tracksOf(machine),
      ids.flatMap((id) =>
        [0, 3, 9].flatMap((n) => AFTER_HARD.map((last) => ({ $log: { from: [id], n, last } }))),
      ),
      [2],
      [{}],
    );

  /* the suggested easy length: two workouts, so many days apart */
  const easy = { feel: "easy" };
  const SECONDS = [600, 900, 1200, 1800, 2700];
  const two = (id, day, a, b) => [
    { $e: [id, 1, { ...easy, ...a }] },
    { $e: [id, 1 + day, { ...easy, ...b }] },
  ];
  for (const [machine, ids] of Object.entries(free)) {
    const id = ids[0];
    const logs = [
      [],
      [{ $e: [id, 1, easy] }],
      ...SECONDS.flatMap((sec) => {
        const at = { planned: sec, done: sec };
        return [two(id, 2, at, at), two(id, 2, at, { planned: 600, done: 600 })];
      }),
      ...[0, 9, 10, 11, 30].map((day) => two(id, day, {}, {})),
      ...[
        { feel: "ok" },
        { feel: "hard" },
        { feel: null },
        { hurt: "knee" },
        { eased: true },
        { done: 100 },
      ].flatMap((o) => [two(id, 2, o, {}), two(id, 2, {}, o)]),
      /* a pain between two breaks the row, an eased one does not, and neither sets the length */
      ...[{ hurt: "knee" }, { eased: true }, { hurt: "knee", eased: true }].flatMap((o) =>
        [600, 1200].map((sec) => [
          { $e: [id, 1, easy] },
          { $e: [id, 2, { ...easy, ...o, planned: sec, done: sec }] },
          { $e: [id, 3, easy] },
        ]),
      ),
      [...two(id, 2, {}, {}), { $e: ["bike-easy20", 5, easy] }],
      [{ $e: ["bike-easy20", 1, easy] }, ...two(id, 12, {}, {})],
    ];
    add(
      `easyLen ${machine}`,
      "easyLenAfter",
      [machine],
      logs,
      [-1, 0, 2, 9, 10, 30],
      [false, true],
    );
  }

  const seeds = [1, 7, 11, 23, 42, 99, 123, 555];
  for (const id of Object.keys(programs)) add(`history ${id}`, "history", [id], seeds);
  for (const machine of Object.keys(free))
    add(`history of free ${machine}`, "history", tracksOf(machine), seeds);

  add(
    "met workouts",
    "CR.met",
    Object.keys(sessions)
      .filter((id) => sessions[id].needs)
      .map((id) => ({ $s: id })),
    [
      [],
      ...[
        "bike-easy20",
        "bike-easy30",
        "bike-threes",
        "bike-twohills",
        "bike-ones",
        "bike-threefours",
        "climb-mini-8",
        "climb-easy16",
        "climb-floors",
        "climb-steady",
      ].map((id) => ({ $log: { from: [id], n: 6 } })),
    ],
  );
  add(
    "offerTest",
    "CR.offerTest",
    ["row-t1", "row-t2", "row-t3", "row-30", "climb-find", "run-5k-w8-c", "walk-w1-a"],
    [
      {},
      { E: 150 },
      { E: 188, minutes: 30 },
      { E: 150, minutes: 10 },
      { minutes: 5 },
      { minutes: 20 },
      { minutes: 30 },
    ],
  );

  add(
    "swap",
    "CR.swap",
    COLUMNS,
    [...BY_AREA.map((a) => [a]), ["knee", "shoulder"], ["ankle", "back"], []],
    [false, true],
  );
  add("area", "CR.area", BY_AREA);
  add("jumps", "CR.jumps", [...TIMER_EX, "rope", "jump", "floor", "skater", "hop-squat", null]);
  add(
    "timerRounds",
    "CR.timerRounds",
    [...TIMER_EX, "battle-rope-slam"],
    [{}, { first: true }, { easy: true }],
  );
  for (const id of Object.keys(sessions)) {
    add(`dropOne ${id}`, "CR.dropOne", [{ $s: id }]);
    add(`noStand ${id}`, "CR.noStand", [{ $s: id }]);
  }
  add(
    "timer short rounds",
    "CD.timer",
    ["minutes", "20/40"],
    [{ ex: "jump-rope" }, { ex: "burpee", easier: true, minutes: 20 }, {}],
  );
  add(
    "timer easy",
    "CR.easyVersion",
    [
      { $call: ["CD.timer", "30/30", { ex: "jump-rope", hard: true }] },
      { $call: ["CD.timer", "60/60", { ex: "ski-erg" }] },
    ],
    [{}, { walk: true }],
  );
  add("timerColumn", "CR.timerColumn", TIMER_EX);

  const timers = ["minutes", "30/30", "60/60"].flatMap((pattern) =>
    [
      {},
      { ex: "walking" },
      { ex: "ski-erg", rounds: 3 },
      { easier: true },
      { hard: true },
      { hard: true, lifted: true },
      { minutes: 3, name: "Rope" },
    ].map((o) => ({ $call: ["CD.timer", pattern, o] })),
  );
  add("timer", "CD.timer", ["minutes", "30/30", "60/60"], [{}, { ex: "walking" }, { hard: true }]);
  add("timer coach", "CC.script", timers, [{}]);
  add("timer before", "CC.before", timers);
  add("timer entry", "CR.timerEntry", timers, [0, 45, 200, 9999]);
  const timed = TIMER_EX.map((ex) => ({
    kind: "timer",
    ex,
    sec: 600,
    effort: 3,
    done: 900,
    day: 1,
    p: ["quads", "abs"],
    s: ["neck", "calves"],
  }));
  const plain = ["bike", "stairs", "ski"].map((kind) => ({
    kind,
    done: 1200,
    p: ["lats"],
    s: ["triceps"],
  }));
  add("muscles timer", "CR.muscles", [...timed, ...plain]);
  add(
    "rested timer",
    "CR.notRested",
    timed.map((e) => ({ ...e, sec: 3000, feel: "hard" })),
  );
  add("kcal timer", "CAL.cardio", [...timed, ...plain], [undefined, 90]);

  const parts = [
    { meters: 1000, secPer100: 150, stroke: "crawl" },
    { meters: 500, secPer100: 40, stroke: "breast" },
    { meters: 200, stroke: "fly" },
    { meters: 0 },
  ];
  add(
    "swim",
    "CAL.swim",
    [...parts, parts, parts.slice(2)],
    [undefined, 75],
    [true, false, undefined],
  );
  add(
    "polo",
    "CAL.polo",
    [
      { min: 60, effort: 3 },
      { min: 10, effort: 5, eggbeater: true },
      { min: 60, effort: 4, swim: parts },
      { min: 60 },
    ],
    [75],
    [true, false],
  );
  add("lift", "CAL.lift", [0, 5, 20], [0, 20, 60], [undefined, 90]);
  add("show", "CAL.show", [0, 9.9, 10, 179.4]);
  return cases;
}

const FILES = ["sessions.js", "rules.js", "coach.js", "calories.js"];

function main(mock, flag, wanted) {
  if (!mock || !existsSync(join(mock, "rules.js")))
    throw new Error("Usage: node make.mjs <folder of the mock> [--show <case>]");
  const load = (file) => {
    const module = { exports: {} };
    new Function("module", "require", readFileSync(join(mock, file), "utf8"))(module, () => null);
    return module.exports;
  };
  /* the plain browser scripts find each other through globals */
  const CD = (globalThis.CD = load("sessions.js"));
  const CR = (globalThis.CR = load("rules.js"));
  const api = { CD, CR, CC: load("coach.js"), CAL: load("calories.js") };
  const cases = makeCases(api);
  if (flag === "--show") {
    const found = cases.find((c) => c[0] === wanted);
    if (!found) throw new Error(`No case "${wanted}"`);
    console.log(JSON.stringify(run(api, found), null, 1));
    return;
  }
  const file = join(dirname(process.argv[1]), "golden.json");
  const old = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  const sources = Object.fromEntries(
    FILES.map((f) => [f, short(readFileSync(join(mock, f), "utf8"))]),
  );
  const now = hashes(api, cases);
  /* the test makes the same cases from the TypeScript, so only the answers are kept */
  writeFileSync(file, JSON.stringify({ sources, hashes: now }, null, 1) + "\n");
  if (old) {
    console.log(
      "mock files changed:",
      FILES.filter((f) => old.sources[f] !== sources[f]).join(", ") || "none",
    );
    const names = new Set([...Object.keys(old.hashes), ...Object.keys(now)]);
    const changed = [...names].filter((n) => old.hashes[n] !== now[n]);
    console.log(`cases changed: ${changed.length}`);
    for (const n of changed) console.log("  " + n);
  }
  console.log(`${cases.length} cases, ${statSync(file).size} bytes`);
}

if (process.argv[1]?.endsWith("make.mjs")) main(...process.argv.slice(2));
/* jest takes every script under __tests__ for a test file, so this one has a test too */
else if (typeof test === "function")
  test("the golden maker is loaded", () => expect(typeof makeCases).toBe("function"));
