import type { Body, Injury, InjuryArea, Moment, Side } from "../src/core/body";
import { NO_BODY } from "../src/core/body";
import {
  ALLOWED,
  breakStage,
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
  `back breast roll pull catchup single side scull zigzag backpolo kside jump lunge sprint turn
   mednofly medfree mednoleg easythrow pass eggball pickup egghands fly medley medley2 strokes
   mednobr`,
  `four fast headup repeat break stopgo dribble press post counter eggwall fake longpass shoot
   driveshot khands scissor kcorner oneone`,
];
const SHOULDER = [
  "easy backkick egg",
  "steady",
  "flykick eggmove eggfwd",
  `back breast roll kick pull catchup single side scull zigzag backpolo kside jump lunge sprint turn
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
  `easy backkick egg wallkick steady back breast fly kick pull catchup single side scull flykick roll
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

  it("keeps throws and hands closed after a shoulder or an arm, also when the rows are over", () => {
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
