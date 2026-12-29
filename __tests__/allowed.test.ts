import type { Body, Injury, InjuryArea, Moment, Side } from "../src/core/body";
import { NO_BODY } from "../src/core/body";
import {
  ALLOWED,
  breakStage,
  ladderAfter,
  limitsOf,
  openedLoads,
  rowsNow,
  type Stage,
  type StageNow,
  type StageRow,
  type Stopped,
} from "../src/core/allowed";
import { PARTS } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import { trainedIn, trainingOf } from "../src/core/trained";
import type { DoneExercise, WorkoutRecord } from "../src/core/workoutTypes";

const ALL = Object.keys(PARTS) as PoolPartId[];
const STAGES: Stage[] = [1, 2, 3, 4, 5];
const words = (list: string) => list.trim().split(/\s+/).filter(Boolean) as PoolPartId[];
const part = (id: PoolPartId): PoolPart => PARTS[id].usual;

const at = (area: InjuryArea | null, stage: Stage, more: Partial<StageNow> = {}): StageNow => ({
  area,
  side: null,
  stage,
  throwStep: 0,
  goodThrowDays: 0,
  slowly: false,
  ...more,
});
const row = (now: StageNow, more: Partial<StageRow> = {}): StageRow => ({
  at: now,
  healed: false,
  begun: true,
  onlyThrows: false,
  swum: false,
  ...more,
});
const allowedIn = (rows: StageRow[]) => {
  const limits = limitsOf(rows);
  return ALL.filter((id) => limits.late(part(id)) === "").sort();
};

// Written by hand from the frozen prototype, and never made from the code. Each line has what is
// new in its stage.
const KNEE = [
  "easy backkick egg wallkick",
  "steady",
  "flykick eggmove eggfwd kick",
  `back breast breastkick roll pull catchup single side scull zigzag backpolo kside jump lunge sprint turn
   mednofly medfree mednoleg easythrow pass eggball pickup egghands fly medley medley2 strokes
   mednobr`,
  `four fast headup repeat break stopgo dribble press post counter eggwall fake longpass shoot
   driveshot khands scissor kcorner oneone`,
];
const SHOULDER = [
  "easy backkick egg",
  "steady",
  "flykick eggmove eggfwd",
  `back breast breastkick roll kick pull catchup single side scull zigzag backpolo kside jump lunge sprint turn
   mednofly medfree mednoleg`,
  "four fast headup repeat break stopgo dribble",
];
const SHOULDER_STEP_5 = [...SHOULDER.slice(0, 4), `${SHOULDER[4]} press post counter eggwall`];
const SHOULDER_DONE = [
  ...SHOULDER.slice(0, 4),
  `${SHOULDER_STEP_5[4]} easythrow pass eggball pickup egghands fly medley medley2 strokes mednobr
   fake longpass shoot driveshot khands scissor kcorner oneone`,
];
const LONG_BREAK = [
  `easy backkick egg wallkick steady back breast breastkick fly kick pull catchup single side scull flykick roll
   zigzag backpolo headup egghands khands eggball pickup eggmove eggfwd kside medley medley2 strokes
   mednofly medfree mednobr mednoleg`,
  "",
  "",
  "jump lunge sprint turn easythrow pass",
  `four fast repeat break stopgo dribble press post counter eggwall fake longpass shoot driveshot
   scissor kcorner oneone`,
];

const upTo = (table: string[], stage: Stage) => words(table.slice(0, stage).join(" ")).sort();

describe("what each stage allows", () => {
  const TABLES: [string, string[], (stage: Stage) => StageNow][] = [
    ["a knee", KNEE, (stage) => at("knee", stage)],
    ["a shoulder without throws", SHOULDER, (stage) => at("shoulder", stage)],
    ["an arm without throws", SHOULDER, (stage) => at("arm", stage)],
    [
      "a shoulder in throwing step 4",
      SHOULDER,
      (stage) => at("shoulder", stage, { throwStep: 4, goodThrowDays: 2 }),
    ],
    [
      "a shoulder in throwing step 5",
      SHOULDER_STEP_5,
      (stage) => at("shoulder", stage, { throwStep: 5, goodThrowDays: 1 }),
    ],
    [
      "a shoulder after two good swims in throwing step 5",
      SHOULDER_DONE,
      (stage) => at("shoulder", stage, { throwStep: 5, goodThrowDays: 2 }),
    ],
    ["a long break", LONG_BREAK, (stage) => at(null, stage)],
  ];
  const cells = TABLES.flatMap(([name, table, now]) =>
    STAGES.map((stage) => [name, stage, table, now] as const),
  );

  it.each(cells)("%s in stage %i", (_, stage, table, now) => {
    expect(allowedIn([row(now(stage))])).toEqual(upTo(table, stage));
  });

  it("has every part in a row, each once", () => {
    const listed = ALLOWED.flatMap((r) => [...r.parts, ...r.legs, ...r.throws, ...r.hands]);
    const inNoRow = words("");
    expect(ALL.filter((id) => !listed.includes(id))).toEqual(inNoRow);
    // `kick` comes one stage later with a shoulder or an arm
    expect(listed.filter((id, i) => listed.indexOf(id) !== i)).toEqual(["kick"]);
  });

  it.each([
    [1, 200, 4, 15],
    [2, 300, 6, 15],
    [3, 450, 6, 20],
    [4, 500, 8, 20],
    [5, 550, 8, 30],
  ] as const)("in stage %i has at most %i m and %i × %i s", (stage, meters, repeats, seconds) => {
    for (const area of ["knee", "shoulder", null] as const) {
      const limits = limitsOf([row(at(area, stage))]);
      expect(limits.meters).toBe(meters);
      expect(limits.holds).toEqual({ repeats, seconds });
      expect(limits.cutMeters).toBe(`Not more than ${meters} m in stage ${stage}.`);
      expect(limits.cutHolds).toBe(
        `Not more than ${repeats} × ${seconds} s in one place in stage ${stage}.`,
      );
    }
  });

  it("never allows a part that nobody wrote down", () => {
    const madeUp = { ...part("easy"), part: "somersault" as PoolPartId };
    for (const stage of STAGES) {
      for (const area of ["knee", "shoulder", null] as const) {
        expect(limitsOf([row(at(area, stage))]).late(madeUp)).toBe("Not yet.");
      }
    }
  });
});

describe("a throw of the throwing ladder", () => {
  const throwing = (stage: Stage, throwStep: StageNow["throwStep"], id: PoolPartId) =>
    limitsOf([row(at("shoulder", stage, { throwStep }))]).late({ ...part(id), step: true });

  it("needs a yes and stage 4", () => {
    expect(throwing(4, 0, "easythrow")).not.toBe("");
    expect(throwing(5, 0, "easythrow")).not.toBe("");
    for (const stage of [1, 2, 3] as const) {
      expect(throwing(stage, 5, "easythrow")).toBe("Not before stage 4.");
    }
    expect(throwing(4, 1, "easythrow")).toBe("");
  });

  it("is a shot only in step 5 and stage 5", () => {
    expect(throwing(5, 4, "shoot")).not.toBe("");
    expect(throwing(4, 5, "shoot")).toBe("Not before stage 5.");
    expect(throwing(5, 5, "shoot")).toBe("");
  });

  it("opens nothing else", () => {
    for (const id of words("pass fake longpass driveshot oneone egghands medley wallkick")) {
      expect(throwing(5, 4, id)).not.toBe("");
    }
  });

  it("isn't held back by a knee beside the shoulder", () => {
    const shoulder = row(at("shoulder", 5, { throwStep: 5 }), { healed: true, onlyThrows: true });
    const both = (stage: Stage, id: PoolPartId) =>
      limitsOf([row(at("knee", stage)), shoulder]).late({ ...part(id), step: true });
    expect(both(3, "easythrow")).toBe("Not before stage 4.");
    expect(both(4, "easythrow")).toBe("");
    expect(both(4, "shoot")).toBe("Not before stage 5.");
    expect(both(5, "shoot")).toBe("");
  });
});

describe("why a part has to wait", () => {
  const late = (id: PoolPartId, now: StageNow, more?: Partial<StageRow>) =>
    limitsOf([row(now, more)]).late(part(id));

  it.each<[string, PoolPartId, StageNow, Partial<StageRow>, string]>([
    ["a later stage", "jump", at("knee", 2), {}, "Not before stage 4."],
    ["a board with a shoulder", "kick", at("shoulder", 3), {}, "Not before stage 4."],
    ["the wall with a shoulder", "wallkick", at("shoulder", 5), {}, "Not yet."],
    ["hands", "egghands", at("shoulder", 4), {}, "Keep your hands low for now."],
    ["contact", "press", at("shoulder", 5), {}, "Not yet."],
    ["no comeback", "jump", at("knee", 1), { begun: false }, "Not while you are injured."],
    [
      "the first swim after it healed",
      "jump",
      at("knee", 3),
      { healed: true, begun: false },
      "Not in your first swim back.",
    ],
    [
      "a later one",
      "four",
      at("knee", 4),
      { healed: true },
      "Not yet. It comes back after more good swims.",
    ],
  ])("%s", (_, id, now, more, expected) => {
    expect(late(id, now, more)).toBe(expected);
  });

  it("says why a swim got shorter", () => {
    const cut = (more: Partial<StageRow>) => limitsOf([row(at("knee", 1), more)]).cutMeters;
    expect(cut({ begun: false })).toBe("Not more than 200 m while you are injured.");
    expect(cut({ healed: true, begun: false })).toBe(
      "Not more than 200 m in your first swim back.",
    );
    expect(cut({ healed: true })).toBe("Not more than 200 m today. Each good swim adds more.");
  });
});

describe("more than one row", () => {
  it("allows only what is in all, with the smallest numbers", () => {
    const rows = [row(at("shoulder", 4)), row(at("knee", 2))];
    for (const both of [rows, [...rows].reverse()]) {
      const limits = limitsOf(both);
      expect(allowedIn(both)).toEqual(upTo(SHOULDER, 2));
      expect(limits.meters).toBe(300);
      expect(limits.holds).toEqual({ repeats: 6, seconds: 15 });
      expect(limits.cutMeters).toBe("Not more than 300 m in stage 2.");
      expect(limits.handsLow).toBe(true);
    }
  });

  it("limits nothing without a row", () => {
    const limits = limitsOf([]);
    expect(allowedIn([])).toEqual([...ALL].sort());
    expect(limits).toMatchObject({ meters: null, holds: null, handsLow: false });
    expect([limits.cutMeters, limits.cutHolds]).toEqual(["", ""]);
    expect(limits.soften(part("sprint"))).toEqual({
      part: part("sprint"),
      calm: false,
      low: false,
    });
  });
});

describe("soften", () => {
  const soft = (id: PoolPartId, now: StageNow) => {
    const { part: same, calm, low } = limitsOf([row(now)]).soften(part(id));
    expect(same).toEqual(part(id));
    return [calm && "calm", low && "low"].filter(Boolean).join(" ");
  };

  it("keeps sprints and turns calm in stage 4", () => {
    for (const area of ["knee", "shoulder", null] as const) {
      expect(words("sprint turn lunge").map((id) => soft(id, at(area, 4)))).toEqual([
        "calm",
        "calm",
        "",
      ]);
      expect(soft("sprint", at(area, 5))).toBe("");
    }
  });

  it("keeps jumps and lunges calm before stage 5 when the doctor said slowly", () => {
    for (const id of words("jump lunge scissor kcorner khands")) {
      expect(soft(id, at("knee", 4, { slowly: true }))).toBe("calm");
      expect(soft(id, at("knee", 5, { slowly: true }))).toBe("");
      expect(soft(id, at("knee", 4))).toBe("");
      expect(soft(id, at(null, 4, { slowly: true }))).toBe("");
    }
  });

  it("keeps the hands low in a jump until they are free", () => {
    expect(soft("jump", at("shoulder", 4))).toBe("low");
    expect(soft("jump", at("arm", 4, { slowly: true }))).toBe("calm low");
    expect(soft("jump", at("shoulder", 5, { throwStep: 5, goodThrowDays: 1 }))).toBe("low");
    expect(soft("jump", at("shoulder", 5, { throwStep: 5, goodThrowDays: 2 }))).toBe("");
    expect(soft("lunge", at("shoulder", 4))).toBe("");
    expect(soft("jump", at("knee", 4))).toBe("");
  });

  it("does both with two rows", () => {
    const limits = limitsOf([row(at("shoulder", 5)), row(at("knee", 4, { slowly: true }))]);
    expect(limits.soften(part("jump"))).toEqual({ part: part("jump"), calm: true, low: true });
  });
});

describe("openedLoads", () => {
  // Written by hand: what is new in stage 3, 4 and 5
  it.each<[InjuryArea, string, string, string]>([
    ["shoulder", "", "arms front", "overhead"],
    ["arm", "", "arms front hands", "overhead"],
    ["hip", "eggbeater kick", "flykick breastkick", "jump contact"],
    ["knee", "eggbeater kick", "flykick breastkick", "jump contact"],
    ["ankle", "eggbeater kick", "flykick", "breastkick jump contact"],
    ["back", "", "back", "trunk contact"],
    ["head", "", "", "throw contact"],
    ["other", "", "", "throw contact"],
  ])("opens the loads of the %s again", (area, three, four, five) => {
    const lines = ["", "", three, four, five];
    for (const stage of STAGES) {
      expect([...openedLoads(at(area, stage))].sort()).toEqual(upTo(lines, stage));
    }
  });

  it("opens throws and contact for a shoulder or an arm in stage 5 with step 5", () => {
    for (const area of ["shoulder", "arm"] as const) {
      const throws = (stage: Stage, throwStep: StageNow["throwStep"]) =>
        openedLoads(at(area, stage, { throwStep })).filter((l) => l === "throw" || l === "contact");
      expect(throws(5, 5).sort()).toEqual(["contact", "throw"]);
      expect(throws(5, 4)).toEqual([]);
      expect(throws(4, 5)).toEqual([]);
    }
  });

  it("opens nothing after a break without an injury", () => {
    expect(openedLoads(at(null, 5))).toEqual([]);
  });
});

it("starts after a long break by what you can swim without stopping", () => {
  expect(([25, 50, 100, 200, 400] as const).map(breakStage)).toEqual([1, 1, 1, 2, 3]);
});

const on = (date: number, hour = 9): Moment => {
  const day = `2026-11-${String(date).padStart(2, "0")}`;
  return { day, at: `${day}T${String(hour).padStart(2, "0")}:00:00.000Z` };
};
const injury = (area: InjuryArea, side: Side | null, from: Moment, to: Moment | null): Injury => ({
  id: `${area}-${side}-${from.at}`,
  area,
  side,
  cleared: null,
  from,
  to,
});
type Done = Body["workouts"][number];
const swim = (start: Moment, more: Partial<Done> = {}): Done => ({
  startedAt: start.at,
  finishedAt: start.at.replace(":00:00", ":40:00"),
  day: start.day,
  sport: "swim",
  good: true,
  throws: null,
  ...more,
});
const body = (parts: Partial<Body>): Body => ({ ...NO_BODY, ...parts });
const stopped = (now: StageNow, endedAt: Moment): Stopped => ({
  ...now,
  endedAt: endedAt.at,
  soreOn: null,
});
/** The stages of the rows. `throws` stands for a row where only the throws still wait. */
const short = (rows: StageRow[]) => rows.map((r) => (r.onlyThrows ? "throws" : r.at.stage));

describe("rowsNow", () => {
  const knee2 = at("knee", 2, { side: "left" });
  const open = injury("knee", "left", on(1), null);
  const healed = injury("knee", "left", on(1), on(10));
  const after = (now: StageNow | null, swims: Done[], over = healed) =>
    rowsNow(null, now ? [stopped(now, on(10))] : [], body({ over: [over], workouts: swims }));

  it("takes the swims in the order in which they ended, also with a start that was moved back", () => {
    const shoulder = injury("shoulder", "left", on(1), on(10));
    const from = at("shoulder", 4, { side: "left", throwStep: 2 });
    const throws = { step: 2 as const, hurt: false, hard: false };
    const first = swim(on(12, 10), { throws, finishedAt: on(12, 11).at });
    const moved = swim(on(12, 9), {
      ...{ throws: { ...throws, hurt: true }, good: false },
      finishedAt: on(12, 13).at,
    });
    const [now] = after(from, [moved, first], shoulder);
    expect(now!.at).toMatchObject({ throwStep: 1, goodThrowDays: 0 });
  });

  it("takes a swim of an earlier day first, also when it was ended later", () => {
    const shoulder = injury("shoulder", "left", on(1), on(10));
    const from = at("shoulder", 4, { side: "left", throwStep: 2 });
    const throws = { step: 2 as const, hurt: false, hard: false };
    const late = swim(on(11), { throws, finishedAt: on(20).at });
    const hurt = swim(on(12), { throws: { ...throws, hurt: true }, good: false });
    const [now] = after(from, [late, hurt], shoulder);
    expect(now!.at).toMatchObject({ throwStep: 1, goodThrowDays: 0 });
  });

  it("counts a pain in a swim whose start was moved to before the shoulder healed", () => {
    const shoulder = injury("shoulder", "left", on(1), on(10));
    const from = at("shoulder", 4, { side: "left", throwStep: 2 });
    const throws = { step: 2 as const, hurt: false, hard: false };
    const moved = { finishedAt: on(10, 11).at, throws };
    const hurt = swim(on(10, 8), { ...moved, good: false, throws: { ...throws, hurt: true } });
    expect(after(from, [hurt], shoulder)[0]!.at.throwStep).toBe(1);
    // A good one doesn't, because nobody knows that it began after that
    const [good] = after(from, [swim(on(10, 8), moved)], shoulder);
    expect(good!.at).toMatchObject({ throwStep: 2, goodThrowDays: 0 });
  });

  it("has the stage of a comeback once", () => {
    expect(rowsNow(knee2, [], body({ injuries: [open] }))).toEqual([row(knee2)]);
    expect(short(rowsNow(at(null, 3), [], NO_BODY))).toEqual([3]);
  });

  it("keeps the row of a comeback that was stopped before it healed", () => {
    const rows = rowsNow(null, [stopped(knee2, on(5))], body({ injuries: [open] }));
    expect(rows).toEqual([row(knee2)]);
  });

  it("forgets a comeback that was stopped before this injury began", () => {
    const again = injury("knee", "left", on(7), null);
    const rows = rowsNow(null, [stopped(at("knee", 4), on(5))], body({ injuries: [again] }));
    expect(rows).toEqual([row(at("knee", 1, { side: "left" }), { begun: false })]);
  });

  it("takes the last of two comebacks for the same injury", () => {
    const both = [stopped(at("knee", 2), on(8)), stopped(at("knee", 4), on(5))];
    for (const list of [both, [...both].reverse()]) {
      expect(short(rowsNow(null, list, body({ injuries: [open] })))).toEqual([2]);
    }
  });

  it("goes one row up after each good swim, and then it is over", () => {
    const swims = [11, 13, 15, 17].map((day) => swim(on(day)));
    const seen = [0, 1, 2, 3, 4].map((n) => short(after(knee2, swims.slice(0, n))));
    expect(seen).toEqual([[2], [3], [4], [5], []]);
  });

  it("knows the first swim from the later ones", () => {
    expect(after(knee2, [])[0]).toMatchObject({ healed: true, begun: false });
    expect(after(knee2, [swim(on(11), { good: false })])[0]).toMatchObject({
      healed: true,
      begun: true,
    });
  });

  it("never has more than row 3 in the first swim", () => {
    expect(short(after(at("knee", 5), []))).toEqual([3]);
    expect(short(after(at("knee", 4), []))).toEqual([3]);
    expect(short(after(at("knee", 5), [swim(on(11))]))).toEqual([4]);
  });

  it("counts one good swim a day, and only swims that went well after it healed", () => {
    expect(short(after(knee2, [swim(on(11)), swim(on(11, 18))]))).toEqual([3]);
    expect(short(after(knee2, [swim(on(11)), swim(on(13), { good: false })]))).toEqual([3]);
    expect(short(after(knee2, [swim(on(9)), swim(on(10, 8))]))).toEqual([2]);
    expect(short(after(knee2, [swim(on(11), { sport: "lift" })]))).toEqual([2]);
    expect(short(after(knee2, [swim(on(11), { sport: "polo" })]))).toEqual([3]);
  });

  it("is one row lower again when one of the swims is deleted", () => {
    const swims = [swim(on(11)), swim(on(13))];
    expect(short(after(knee2, swims))).toEqual([4]);
    expect(short(after(knee2, swims.slice(1)))).toEqual([3]);
  });

  it("has row 1 for an injury without a comeback, and starts there when it is healed", () => {
    expect(rowsNow(null, [], body({ injuries: [open] }))).toEqual([
      row(at("knee", 1, { side: "left" }), { begun: false }),
    ]);
    const swims = [11, 13, 15, 17, 19].map((day) => swim(on(day)));
    const seen = [0, 1, 2, 3, 4, 5].map((n) => short(after(null, swims.slice(0, n))));
    expect(seen).toEqual([[1], [2], [3], [4], [5], []]);
  });

  it("has a row for the other shoulder too", () => {
    const right = at("shoulder", 4, { side: "right" });
    const injuries = [
      injury("shoulder", "right", on(1), null),
      injury("shoulder", "left", on(2), null),
    ];
    const rows = rowsNow(right, [], body({ injuries }));
    expect(rows.map((r) => [r.at.side, r.at.stage])).toEqual([
      ["right", 4],
      ["left", 1],
    ]);
  });

  it("has no row without an injury, and none for an injury that was a mistake", () => {
    expect(rowsNow(null, [], NO_BODY)).toEqual([]);
    expect(rowsNow(null, [stopped(at(null, 2), on(5))], NO_BODY)).toEqual([]);
    expect(short(after(null, [], injury("knee", "left", on(10, 8), on(10))))).toEqual([]);
  });

  it("lets the stricter of two stopped comebacks win", () => {
    const injuries = [open, injury("back", null, on(2), null)];
    const list = [stopped(knee2, on(5)), stopped(at("back", 4), on(6))];
    const rows = rowsNow(null, list, body({ injuries }));
    expect(short(rows).sort()).toEqual([2, 4]);
    expect(limitsOf(rows).meters).toBe(300);
    expect(limitsOf(rows).late(part("jump"))).toBe("Not before stage 4.");
  });

  it("keeps throws and hands closed without the throwing steps, also when the rows are over", () => {
    for (const area of ["shoulder", "arm"] as const) {
      const over = injury(area, "right", on(1), on(10));
      const swims = [11, 13, 15, 17, 19, 21].map((day) => swim(on(day)));
      const rows = after(null, swims, over);
      expect(short(rows)).toEqual(["throws"]);
      const limits = limitsOf(rows);
      expect(limits).toMatchObject({
        meters: null,
        holds: null,
        handsLow: true,
        cutMeters: "",
        cutHolds: "",
      });
      expect(allowedIn(rows)).toEqual([...upTo(SHOULDER, 5), "wallkick"].sort());
      expect(limits.soften(part("jump")).low).toBe(true);
    }
  });
});

type Step = StageNow["throwStep"];
/** A good swim with the throws of this step. null stands for throws outside the ladder. */
const threw = (date: number, step: Exclude<Step, 0> | null, hour = 9): Done =>
  swim(on(date, hour), { throws: { step, hurt: false, hard: false } });
const threwBadly = (date: number, step: Exclude<Step, 0> | null, how: "hurt" | "hard"): Done =>
  swim(on(date), {
    good: false,
    throws: { step, hurt: how === "hurt", hard: how === "hard" },
  });

describe("ladderAfter", () => {
  const from = (throwStep: Step, goodThrowDays: number) => ({ throwStep, goodThrowDays });

  it.each<[string, [Step, number] | null, Done[], [Step, number]]>([
    ["starts at step 1 without a comeback", null, [], [1, 0]],
    ["starts at step 1 when the comeback had no throws", [0, 0], [], [1, 0]],
    ["goes on where the comeback stopped", [4, 1], [], [4, 1]],
    ["counts a good day", [2, 0], [threw(11, 2)], [2, 1]],
    ["goes up after two good days", [2, 0], [threw(11, 2), threw(12, 2)], [3, 0]],
    ["counts one a day", [2, 0], [threw(11, 2), threw(11, 2, 18)], [2, 1]],
    ["counts no swim without throws", [2, 1], [swim(on(11))], [2, 1]],
    ["counts no lower step", [3, 1], [threw(11, 2)], [3, 1]],
    ["counts no swim that wasn't complete", [2, 1], [{ ...threw(11, 2), good: false }], [2, 1]],
    ["goes one step down after pain", [3, 1], [threwBadly(11, 3, "hurt")], [2, 0]],
    ["stays at step 1 after pain", [1, 1], [threwBadly(11, 1, "hurt")], [1, 0]],
    ["goes under a lower step that hurt", [4, 0], [threwBadly(11, 2, "hurt")], [1, 0]],
    ["never goes up after pain", [1, 0], [threwBadly(11, 4, "hurt")], [1, 0]],
    ["starts the step again when it was too hard", [3, 1], [threwBadly(11, 3, "hard")], [3, 0]],
    ["never goes up when it was too hard", [1, 1], [threwBadly(11, 4, "hard")], [1, 0]],
    ["ends after two good days in step 5", [5, 1], [threw(11, 5)], [5, 2]],
    [
      "ends after good throws outside on two days",
      [1, 0],
      [threw(11, null), threw(12, null)],
      [5, 2],
    ],
    [
      "goes on after such throws on one day",
      [1, 0],
      [threw(11, null), threw(11, null, 18)],
      [1, 0],
    ],
    [
      "counts no such throws that hurt",
      [2, 0],
      [threw(11, null), threwBadly(12, null, "hurt")],
      [2, 0],
    ],
  ])("%s", (_, start, swims, expected) => {
    expect(ladderAfter(start && from(...start), swims)).toEqual(from(...expected));
  });
});

describe("throws after a shoulder or an arm has healed", () => {
  const healed = (area: InjuryArea) => injury(area, "right", on(1), on(10));
  const rowsAfter = (swims: Done[], list: Stopped[] = [], area: InjuryArea = "shoulder") =>
    rowsNow(null, list, body({ over: [healed(area)], workouts: swims }));
  const brief = (rows: StageRow[]) =>
    rows.map((r) => [
      r.onlyThrows ? "throws" : r.at.stage,
      `${r.at.throwStep}/${r.at.goodThrowDays}`,
    ]);
  const steps = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5] as const;
  const swims = [
    ...[11, 12, 13].map((day) => swim(on(day))),
    ...steps.map((step, i) => threw(14 + i, step)),
  ];

  it("come back over the five steps, and then it is over", () => {
    for (const area of ["shoulder", "arm"] as const) {
      const seen = Array.from({ length: 14 }, (_, n) =>
        brief(rowsAfter(swims.slice(0, n), [], area)),
      );
      expect(seen).toEqual([
        [[1, "1/0"]],
        [[2, "1/0"]],
        [[3, "1/0"]],
        [[4, "1/0"]],
        [[5, "1/1"]],
        [["throws", "2/0"]],
        [["throws", "2/1"]],
        [["throws", "3/0"]],
        [["throws", "3/1"]],
        [["throws", "4/0"]],
        [["throws", "4/1"]],
        [["throws", "5/0"]],
        [["throws", "5/1"]],
        [],
      ]);
    }
  });

  it("open only the throw of the step on the way", () => {
    for (let n = 0; n < swims.length; n++) {
      const limits = limitsOf(rowsAfter(swims.slice(0, n)));
      const throwing = (id: PoolPartId) => limits.late({ ...part(id), step: true }) === "";
      expect([n, throwing("easythrow"), throwing("shoot")]).toEqual([n, n >= 3, n >= 11]);
      for (const id of words("easythrow pass shoot fake longpass oneone egghands medley")) {
        expect([n, id, limits.late(part(id))]).not.toEqual([n, id, ""]);
      }
      expect([n, limits.late(part("press")) === ""]).toEqual([n, n >= 11]);
      expect(limits.handsLow).toBe(true);
    }
  });

  it("go on where a stopped comeback was", () => {
    const last = stopped(
      at("shoulder", 5, { side: "right", throwStep: 4, goodThrowDays: 1 }),
      on(10),
    );
    expect(brief(rowsAfter([], [last]))).toEqual([[3, "4/1"]]);
  });

  it("stay closed until the rows are over when the steps are done before", () => {
    const last = stopped(
      at("shoulder", 5, { side: "right", throwStep: 5, goodThrowDays: 2 }),
      on(10),
    );
    const seen = [0, 1, 2, 3].map((n) => rowsAfter(swims.slice(0, n), [last]));
    expect(seen.map(brief)).toEqual([[[3, "0/0"]], [[4, "0/0"]], [[5, "0/0"]], []]);
    expect(limitsOf(seen[2]!).late(part("shoot"))).not.toBe("");
  });

  it("have no steps after another injury", () => {
    expect(brief(rowsAfter([], [], "knee"))).toEqual([[1, "0/0"]]);
    expect(rowsAfter(swims.slice(0, 5), [], "knee")).toEqual([]);
  });

  it("say what comes next", () => {
    const late = (n: number, id: PoolPartId) =>
      limitsOf(rowsAfter(swims.slice(0, n))).late(part(id));
    expect(late(2, "pass")).toBe("Not yet. It comes back after more good swims.");
    expect(late(3, "pass")).toBe(
      "Throws come back in five steps. Next: 3 × 8 light throws, 3 to 4 m.",
    );
    expect(late(5, "press")).toBe(
      "Throws come back in five steps. Next: 4 × 10 light throws, 5 m.",
    );
    expect(late(7, "shoot")).toBe("Throws come back in five steps. Next: 5 × 10 throws, 8 m.");
    expect(late(9, "shoot")).toBe(
      "Throws come back in five steps. Next: 4 × 8 harder throws, 8 to 10 m.",
    );
    expect(late(11, "shoot")).toBe("Throws come back in five steps. Next: 4 × 5 shots, 5 m.");
    expect(late(5, "egghands")).toBe("Keep your hands low for now.");
  });
});

describe("a healed shoulder or arm of somebody who only swims", () => {
  const healed = (area: InjuryArea) => injury(area, "right", on(1), on(10));
  const stage2 = stopped(at("shoulder", 2, { side: "right" }), on(10));
  const rowsAfter = (swims: Done[], list = [stage2], area: InjuryArea = "shoulder") =>
    rowsNow(null, list, body({ over: [healed(area)], workouts: swims }));
  const days = (n: number) => Array.from({ length: n }, (_, i) => swim(on(11 + i)));
  const hurting = (date: number) => swim(on(date), { good: false });
  const back = "fly medley medley2 strokes mednobr egghands";
  const rowsOver = [...SHOULDER, "wallkick"];
  const open = [...rowsOver, back];
  /** What is allowed after no swim, after the first one, and so on. */
  const seen = (swims: Done[], list?: Stopped[], area?: InjuryArea) =>
    Array.from({ length: swims.length + 1 }, (_, n) =>
      allowedIn(rowsAfter(swims.slice(0, n), list, area)),
    );
  const row1to5 = STAGES.map((stage) => upTo(SHOULDER, stage));
  const over = rowsOver.flatMap(words).sort();
  const all = open.flatMap(words).sort();

  it("opens butterfly after good swims on 2 more days", () => {
    expect(seen(days(8))).toEqual([...row1to5.slice(1), over, over, all, all, all]);
  });

  it("does the same for an arm, here without a comeback", () => {
    expect(seen(days(8), [], "arm")).toEqual([...row1to5, over, over, all, all]);
  });

  it("doesn't count a swim that hurt or was too hard", () => {
    const [, two, three, four, five] = row1to5;
    const early = [swim(on(11)), hurting(12), ...[13, 14, 15, 16, 17].map((d) => swim(on(d)))];
    expect(seen(early)).toEqual([two, three, three, four, five, over, over, all]);
    const late = [...days(5), hurting(16), swim(on(17))];
    expect(seen(late)).toEqual([two, three, four, five, over, over, over, all]);
  });

  it("counts one swim a day, and none on the day that ended the rows", () => {
    const twice = [...days(4), swim(on(14, 18)), swim(on(15)), swim(on(15, 18)), swim(on(16))];
    expect(seen(twice).slice(4)).toEqual([over, over, over, over, all]);
  });

  it("counts only swims without a throw", () => {
    const mixed = [...days(4), threw(15, 1), swim(on(16)), threw(17, 1), swim(on(18))];
    expect(seen(mixed).slice(4)).toEqual([over, over, over, over, all]);
  });

  it("opens everything earlier when the throwing steps are done first", () => {
    const last = stopped(
      at("shoulder", 5, { side: "right", throwStep: 5, goodThrowDays: 1 }),
      on(10),
    );
    const swims = [swim(on(11)), threw(12, 5), swim(on(13))];
    expect(allowedIn(rowsAfter(swims.slice(0, 2), [last]))).not.toContain("fly");
    expect(rowsAfter(swims, [last])).toEqual([]);
  });

  it("still opens everything with the steps after butterfly is back", () => {
    const steps = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5] as const;
    const swims = [...days(6), ...steps.map((step, i) => threw(17 + i, step))];
    const contact = "press post counter eggwall";
    expect(allowedIn(rowsAfter(swims.slice(0, 13)))).toEqual(all);
    expect(allowedIn(rowsAfter(swims.slice(0, 14)))).toEqual([...all, ...words(contact)].sort());
    expect(rowsAfter(swims)).toEqual([]);
  });

  it("is held back by a knee", () => {
    const beside = (stage: Stage) => {
      const knee = at("knee", stage, { side: "left" });
      const injuries = [injury("knee", "left", on(2), null)];
      const parts = { over: [healed("shoulder")], injuries, workouts: days(6) };
      return rowsNow(knee, [stage2], body(parts));
    };
    expect(allowedIn(beside(1))).toEqual(upTo(KNEE, 1));
    expect(limitsOf(beside(1)).late(part("fly"))).toBe("Not before stage 4.");
    const throws = words("easythrow pass eggball pickup");
    expect(allowedIn(beside(4))).toEqual(upTo(KNEE, 4).filter((id) => !throws.includes(id)));
  });

  it("stays closed while a shoulder is injured", () => {
    const again = injury("shoulder", "right", on(17), null);
    const parts = { over: [healed("shoulder")], injuries: [again], workouts: days(6) };
    expect(allowedIn(rowsNow(null, [stage2], body(parts)))).toEqual(upTo(SHOULDER, 1));
  });

  it("says why a part still waits", () => {
    const limits = (n: number) => limitsOf(rowsAfter(days(n)));
    const steps = "Throws come back in five steps. Next: 3 × 8 light throws, 3 to 4 m.";
    for (const id of words(back)) {
      expect(limits(1).late(part(id))).toBe("Not yet. It comes back after more good swims.");
      expect(limits(5).late(part(id))).toBe("Keep your hands low for now.");
    }
    expect([limits(5).handsLow, limits(6).handsLow]).toEqual([true, false]);
    for (const id of words("pass shoot press eggwall eggball pickup khands scissor kcorner")) {
      expect(limits(6).late(part(id))).toBe(steps);
    }
    expect(limits(6).soften(part("jump")).low).toBe(true);
  });
});

describe("the throws of a finished swim", () => {
  const set = { warmup: false } as DoneExercise["sets"][number];
  const done = (key: string, more: Partial<DoneExercise> = {}): DoneExercise => ({
    entryId: key,
    key,
    name: key,
    supersetGroup: null,
    pain: null,
    state: null,
    program: false,
    planned: 1,
    asked: null,
    full: null,
    sets: [set],
    ...more,
  });
  const throwsOf = (exercises: DoneExercise[], more: Partial<WorkoutRecord> = {}) => {
    const record: WorkoutRecord = {
      id: "1",
      date: on(11).day,
      startedAt: on(11).at,
      finishedAt: on(11, 10).at,
      name: "Swim",
      sport: "polo",
      routineId: null,
      feel: "ok",
      pain: false,
      exercises,
      ...more,
    };
    return trainedIn([trainingOf(record)], new Map()).workouts[0]!.throws;
  };
  const pain = { after: 0, bar: [] };

  it("have the step, and how it went", () => {
    const throws = done("pool:easythrow:polo", { step: 2 });
    expect(throwsOf([throws])).toEqual({ step: 2, hurt: false, hard: false });
    expect(throwsOf([throws], { feel: "hard" })).toEqual({ step: 2, hurt: false, hard: true });
    expect(throwsOf([throws], { pain: true })).toEqual({ step: 2, hurt: true, hard: false });
    expect(throwsOf([throws, done("pool:easy:polo", { pain })])).toEqual({
      step: 2,
      hurt: true,
      hard: false,
    });
    expect(throwsOf([done("pool:easythrow:polo", { step: 2, pain, sets: [] })])).toEqual({
      step: 2,
      hurt: true,
      hard: false,
    });
  });

  it("are found in a swim too, where the key has no sport", () => {
    const throws = done("pool:easythrow", { step: 2 });
    expect(throwsOf([throws], { sport: "swim" })).toMatchObject({ step: 2 });
  });

  it("have no step outside the ladder", () => {
    expect(throwsOf([done("pool:pass:polo", { step: null })])).toEqual({
      step: null,
      hurt: false,
      hard: false,
    });
  });

  it("count for nothing when the step isn't known", () => {
    expect(throwsOf([done("pool:easythrow:polo")])).toBeNull();
    for (const step of [0, 6, 2.5, "2"]) {
      expect(throwsOf([done("pool:easythrow:polo", { step: step as 1 })])).toBeNull();
    }
    expect(
      throwsOf([done("pool:pass:polo", { step: null }), done("pool:easythrow:polo")]),
    ).toBeNull();
  });

  it("aren't there without a throw", () => {
    expect(throwsOf([done("pool:easy:polo"), done("pool:egg:polo")])).toBeNull();
    expect(
      throwsOf([done("pool:easythrow:polo", { step: 1, sets: [] }), done("pool:easy:polo")]),
    ).toBeNull();
    expect(throwsOf([done("barbell-bench-press")], { sport: "lift" })).toBeNull();
  });
});
