import {
  rowsNow,
  type Stage,
  type StageNow,
  type StageRow,
  type Stopped,
} from "../src/core/allowed";
import { type Body, type InjuryArea, momentOf, NO_BODY } from "../src/core/body";
import { fitToLevel, PARTS, type SwimLevel } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import { type Swimmer, swimNow, type SwimPlan, type SwimRow, swum } from "../src/core/swimNow";

/** Written by hand: what each stage adds, and the most of it. */
const TABLE: {
  meters: number;
  seconds: number;
  parts: string;
  legs: string;
  throws: string;
  hands: string;
}[] = [
  { meters: 200, seconds: 60, parts: "easy backkick egg", legs: "wallkick", throws: "", hands: "" },
  { meters: 300, seconds: 90, parts: "steady", legs: "", throws: "", hands: "" },
  {
    meters: 450,
    seconds: 120,
    parts: "flykick eggmove eggfwd",
    legs: "kick",
    throws: "",
    hands: "",
  },
  {
    meters: 500,
    seconds: 160,
    parts:
      "back breast breastkick roll kick pull catchup single side scull zigzag backpolo kside jump lunge sprint turn mednofly medfree mednoleg",
    legs: "",
    throws: "",
    hands: "easythrow pass eggball pickup egghands fly medley medley2 strokes mednobr",
  },
  {
    meters: 550,
    seconds: 240,
    parts: "four fast headup repeat break stopgo dribble",
    legs: "",
    throws: "press post counter eggwall",
    hands: "fake longpass shoot driveshot khands scissor kcorner oneone",
  },
];
const AFTER_SWIMS = "fly medley medley2 strokes mednobr egghands".split(" ");
/** These have seconds, but they move from one place to another. */
const MOVES = "four turn counter driveshot longpass".split(" ");
const STOPS = "turn driveshot longpass".split(" ");

const LEVELS: SwimLevel[] = [25, 50, 100, 200, 400];
const AREAS: InjuryArea[] = ["shoulder", "arm", "back", "hip", "knee", "ankle", "head", "other"];
const ALL = Object.keys(PARTS) as PoolPartId[];
const PACE = 120;

const FITNESS: PoolPartId[] = ["easy", "sprint", "turn", "break", "easy"];
const STROKES: PoolPartId[] = ["easy", "back", "breast", "fly", "steady", "easy"];
const LEGS: PoolPartId[] = ["easy", "egg", "egghands", "eggmove", "backpolo", "easy"];
const PLANS: PoolPartId[][] = [
  FITNESS,
  STROKES,
  LEGS,
  ["easy", "catchup", "four", "easy"],
  ["easy", "catchup", "single", "scull", "side", "easy"],
  ["easy", "headup", "eggball", "dribble", "pass", "shoot", "easy"],
  ["steady", "medley2", "kick"],
];

const metersOf = (parts: PoolPart[]) =>
  parts.reduce((sum, { part, repeats, meters = 0, seconds = 0 }) => {
    if (!seconds || !MOVES.includes(part)) return sum + repeats * meters;
    // A steady pace of 2 minutes for 100 m, and half of the time goes to stops, throws and passes
    const swims = STOPS.includes(part) ? seconds / 2 : seconds;
    return sum + repeats * (swims / 120) * 100;
  }, 0);
const secondsOf = (parts: PoolPart[]) =>
  parts.reduce(
    (sum, { part, repeats, seconds = 0, reps }) =>
      sum + (reps || MOVES.includes(part) ? 0 : repeats * seconds),
    0,
  );

const usual = (part: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[part].usual,
  ...more,
});
const planOf = (parts: (PoolPartId | PoolPart)[], more: Partial<SwimPlan> = {}): SwimPlan => ({
  parts: parts.map((part) => (typeof part === "string" ? usual(part) : part)),
  place: "team",
  noBall: false,
  easy: false,
  noCornerFrom: null,
  asPlanned: [],
  accepted: {},
  done: {},
  ...more,
});
const fitted = (parts: PoolPartId[], level: SwimLevel) =>
  parts.map((part) => fitToLevel(PARTS[part].usual, level));

const start = momentOf(new Date("2026-03-02T08:00:00.000Z"));
const bodyWith = (area: InjuryArea): Body => ({
  ...NO_BODY,
  injuries: [{ id: "i", area, side: null, cleared: null, from: start, to: null }],
});
const swimmer = (more: Partial<Swimmer> = {}): Swimmer => ({
  body: NO_BODY,
  comeback: null,
  rows: [],
  level: 400,
  pace: PACE,
  poolMeters: 25,
  ...more,
});
const injured = (area: InjuryArea, more: Partial<Swimmer> = {}): Swimmer => {
  const body = bodyWith(area);
  return swimmer({ body, rows: rowsNow(null, [], body), ...more });
};
const comeback = (area: InjuryArea, stage: Stage, now: Partial<StageNow> = {}): Swimmer => {
  const at = { area, side: null, stage, throwStep: 0, goodThrowDays: 0, slowly: false, ...now };
  const body = bodyWith(area);
  return swimmer({ body, comeback: at as StageNow, rows: rowsNow(at as StageNow, [], body) });
};
const shown = (rows: SwimRow[]) =>
  rows.map(({ now }) => now && `${now.part} ${now.repeats} x ${now.meters ?? now.seconds}`);

describe("the meters of a stage", () => {
  it("are at most 200 in stage 1, in every plan and at every level", () => {
    for (const parts of PLANS) {
      for (const level of LEVELS) {
        for (const area of AREAS) {
          for (const place of ["alone", "team"] as const) {
            const state = { ...comeback(area, 1), level };
            const rows = swimNow(planOf(fitted(parts, level), { place }), state);
            expect(metersOf(swum(rows))).toBeLessThanOrEqual(200);
          }
        }
      }
    }
  });

  it("are 200 in Water polo fitness in stage 1, all of them easy", () => {
    const rows = swimNow(planOf(FITNESS, { place: "alone" }), comeback("shoulder", 1));
    expect(shown(rows)).toEqual(["easy 1 x 100", null, null, null, "easy 1 x 100"]);
    for (const row of rows) expect(row.why).toContain("Not more than 200 m in stage 1.");
  });

  it("are at most 200 with an injury without a comeback", () => {
    const rows = swimNow(planOf(STROKES), injured("shoulder"));
    expect(metersOf(swum(rows))).toBe(200);
    expect(rows[0]!.why).toBe("Not more than 200 m while you are injured.");
  });

  it("are at most 550 in stage 5 at a team training with the last throwing step", () => {
    const state = comeback("shoulder", 5, { throwStep: 5 });
    for (const parts of PLANS) {
      expect(metersOf(swum(swimNow(planOf(parts), state)))).toBeLessThanOrEqual(550);
    }
  });

  it("start in row 3 after an injury healed in stage 5, and go up after a good swim", () => {
    const day = (n: number) => momentOf(new Date(Date.UTC(2026, 2, n, 8)));
    const stopped: Stopped = {
      ...comeback("head", 5).comeback!,
      endedAt: day(20).at,
      soreOn: null,
    };
    const swims = [21, 22, 23].map((n) => ({
      startedAt: day(n).at,
      finishedAt: day(n).at,
      day: day(n).day,
      sport: "swim" as const,
      good: true,
      throws: null,
    }));
    const after = (count: number) => {
      const over = [
        { id: "i", area: "head" as const, side: null, cleared: null, from: day(2), to: day(20) },
      ];
      const body: Body = { ...NO_BODY, over, workouts: swims.slice(0, count) };
      const state = swimmer({ body, rows: rowsNow(null, [stopped], body) });
      return swimNow(planOf([usual("steady", { repeats: 10 })]), state)[0]!;
    };
    expect(after(0).now!.repeats).toBe(4);
    expect(after(0).why).toBe("Not more than 450 m in your first swim back.");
    expect(after(1).now!.repeats).toBe(5);
    expect(after(2).now!.repeats).toBe(5);
    expect(after(3)).toMatchObject({ now: { repeats: 10 }, why: "" });
  });

  it("go from the main set first, then from the drills", () => {
    const easy = usual("easy", { meters: 100 });
    const rows = swimNow(planOf([easy, "catchup", "steady", easy]), comeback("head", 4));
    expect(shown(rows)).toEqual([
      "easy 1 x 100",
      "catchup 4 x 50",
      "steady 1 x 100",
      "easy 1 x 100",
    ]);
    expect(rows.map(({ why }) => why)).toEqual(["", "", "Not more than 500 m in stage 4.", ""]);
    const long = swimNow(planOf(["easy", "catchup", "steady", "easy"]), comeback("head", 4));
    expect(shown(long)).toEqual([
      "easy 1 x 200",
      "catchup 1 x 50",
      "steady 1 x 25",
      "easy 1 x 200",
    ]);
  });

  it("count 4 minutes hard at the pace of the person, or at a fast one when nobody knows it", () => {
    // 4 minutes are 205 m at 1:57, and 276 m at 1:27
    const plan = planOf(["four"]);
    expect(shown(swimNow(plan, comeback("head", 5)))).toEqual(["four 2 x 240"]);
    const unknown = { ...comeback("head", 5), pace: null };
    expect(shown(swimNow(plan, unknown))).toEqual(["four 1 x 240"]);
  });

  it("count the seconds of parts that move, and half of them with stops or passes", () => {
    const ready = comeback("shoulder", 5, { throwStep: 5, goodThrowDays: 2 });
    // 3 times 4 minutes are 600 m
    const counter = swimNow(planOf(["easy", "counter", "easy"]), ready);
    expect(shown(counter)).toEqual(["easy 1 x 200", null, "easy 1 x 200"]);
    expect(counter[1]!.why).toBe("Not more than 550 m in stage 5.");
    const alone = swimNow(planOf(["counter"]), ready);
    expect(shown(alone)).toEqual(["counter 2 x 240"]);
    for (const part of ["turn", "driveshot", "longpass"] as const) {
      const rows = swimNow(planOf(["easy", part, part, part, "easy"]), ready);
      expect(metersOf(swum(rows))).toBeLessThanOrEqual(550);
    }
  });

  it("are said in at most two sentences for a part", () => {
    const day = (n: number) => momentOf(new Date(Date.UTC(2026, 2, n, 8)));
    const over = [
      { id: "i", area: "knee" as const, side: null, cleared: null, from: day(2), to: day(20) },
    ];
    const workouts = [21, 22].map((n) => ({
      startedAt: day(n).at,
      finishedAt: day(n).at,
      day: day(n).day,
      sport: "swim" as const,
      good: true,
      throws: null,
    }));
    const body: Body = { ...NO_BODY, over, workouts };
    const state = swimmer({ body, rows: rowsNow(null, [], body) });
    const rows = swimNow(
      planOf(["easy", "headup", "break", "roll", "dribble", "lunge", "easy"]),
      state,
    );
    expect(rows[1]!.why).toBe("Not yet. Not more than 450 m today.");
    for (const { why } of rows) expect(why.split(". ").length).toBeLessThanOrEqual(2);
  });

  it("count what is finished, and leave it as it was", () => {
    const plan = planOf(["easy", "steady", "easy"]);
    const first = { ...swimNow(plan, swimmer())[0]!, repeats: 1 };
    const running = { ...plan, done: { 0: first } };
    const second = swimNow(running, comeback("head", 2));
    expect(shown(second)).toEqual(["easy 1 x 200", null, "easy 1 x 100"]);
    expect(second[1]!.why).toBe("Not more than 300 m in stage 2.");
    // Nothing is left of the rest, and each part says why
    const none = swimNow(running, comeback("head", 1));
    expect(shown(none)).toEqual(["easy 1 x 200", null, null]);
    expect(none[0]).toMatchObject({ planned: first.planned, now: first.now, why: "" });
    for (const row of none.slice(1)) {
      expect(row).toMatchObject({ why: "Not more than 200 m in stage 1.", joined: null });
    }
    expect(none[1]!.name).toBe("Freestyle");
  });
});

describe("the holds of a stage", () => {
  it("are 4 x 15 s in stage 1 for the whole swim", () => {
    const rows = swimNow(planOf(["egg", "easy", "eggwall"]), comeback("head", 1));
    expect(rows[0]!.now).toEqual(usual("egg", { repeats: 4, seconds: 15, intensity: 50 }));
    expect(rows[0]!.why).toBe("Not more than 4 × 15 s in one place in stage 1.");
    expect(secondsOf(swum(rows))).toBe(60);
    for (const parts of PLANS) {
      for (const level of LEVELS) {
        const state = { ...comeback("head", 1), level };
        const swim = swum(swimNow(planOf(fitted(parts, level)), state));
        expect(secondsOf(swim)).toBeLessThanOrEqual(60);
      }
    }
  });

  it("get shorter in seconds first, and then in repeats", () => {
    // 6 x 20 s are 120 s in stage 3
    const one = swimNow(planOf([usual("egg", { repeats: 3, seconds: 40 })]), comeback("head", 3));
    expect(shown(one)).toEqual(["egg 6 x 20"]);
    const two = swimNow(planOf(["egg", "easy", "egg"]), comeback("head", 3));
    expect(shown(two)).toEqual(["egg 3 x 20", "easy 1 x 200", "egg 3 x 20"]);
  });

  it("don't count jumps, or parts that move", () => {
    const rows = swimNow(planOf(["jump", "turn"]), comeback("head", 4));
    expect(rows.map(({ now }) => now)).toEqual([
      usual("jump", { intensity: 50 }),
      usual("turn", { intensity: 50 }),
    ]);
  });

  it("leave out the last one when the finished ones took all of the time", () => {
    const plan = planOf(["egg", "easy", "egg"]);
    const first = { ...swimNow(plan, swimmer())[0]!, repeats: 6 };
    const rows = swimNow({ ...plan, done: { 0: first } }, comeback("head", 1));
    expect(shown(rows)).toEqual(["egg 6 x 30", "easy 1 x 200", null]);
    expect(rows[2]!.why).toBe("Not more than 4 × 15 s in one place in stage 1.");
  });
});

describe("parts that became the same one", () => {
  it("get at most 1.6 times the usual repeats, and say that the rest is left out", () => {
    const rows = swimNow(planOf(["headup", "break", "roll", "dribble"]), comeback("head", 2));
    // Steady has 6 repeats
    expect(shown(rows)).toEqual(["steady 10 x 25", null, null, null]);
    expect(rows[0]!.why).toMatch(
      / The rest is left out, because 10 times is the most for one part\.$/,
    );
    expect(rows.slice(1).map(({ joined }) => joined)).toEqual([0, 0, 0]);
  });
});

describe("without the deep corner", () => {
  const lane = { noCornerFrom: 0 };

  it("is a swim at most 50 m longer", () => {
    const rows = swimNow(planOf(["easy", "jump"], lane), swimmer());
    expect(shown(rows)).toEqual(["easy 1 x 200", "sprint 3 x 15"]);
  });

  it("is a swim not longer with a place that is sore, and the part says why it is out", () => {
    const body: Body = {
      ...NO_BODY,
      marks: [{ id: "m", muscle: "biceps", kind: "sore", from: start, to: null }],
    };
    const rows = swimNow(planOf(["easy", "jump"], lane), swimmer({ body }));
    expect(shown(rows)).toEqual(["easy 1 x 200", null]);
    expect(rows[1]!.why).toBe("You stay in the lane today.");
  });

  it("changes no part that was in the plan, in any random swim", () => {
    const random = randomOf(3);
    for (let i = 0; i < 1500; i++) {
      const level = random.pick(LEVELS);
      const parts = Array.from({ length: 1 + random.below(8) }, () => random.pick(ALL));
      const plan = planOf(fitted(parts, level), {
        place: random.pick(["alone", "team"]),
        noBall: random.below(4) === 0,
      });
      const hurt = random.below(2) === 0;
      const state = hurt
        ? { ...comeback(random.pick(AREAS), random.pick([1, 2, 3, 4, 5])), level }
        : swimmer({ level });
      const before = metersOf(swum(swimNow(plan, state)));
      const corner = { ...plan, noCornerFrom: random.below(parts.length) };
      const rows = swimNow(corner, state);
      const left = swum(rows);
      // A healthy person always keeps one part, and it can be a medley of 100 m
      if (hurt) expect(metersOf(left)).toBeLessThanOrEqual(before);
      else if (left.length > 1) expect(metersOf(left)).toBeLessThanOrEqual(before + 50);
      expect(rows.filter(({ now, why, joined }) => !now && !why && joined === null)).toEqual([]);
      if (hurt) continue;
      for (const { now, planned } of rows) {
        if (now?.part === planned.part && !now.seconds && plan.place === "team") {
          expect(now.repeats).toBeGreaterThanOrEqual(planned.repeats);
        }
      }
    }
  });
});

type Random = { below(n: number): number; pick<T>(list: readonly T[]): T };
function randomOf(seed: number): Random {
  let state = seed;
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const below = (n: number) => Math.floor(next() * n);
  return { below, pick: (list) => list[below(list.length)]! };
}

/** What the test itself knows about an injury. `stage` is the last one, or null without a comeback. */
type Known = {
  area: InjuryArea;
  from: Date;
  healedAt: Date | null;
  stage: Stage | null;
  throwStep: number;
  goodThrowDays: number;
};
type Swim = { at: Date; good: boolean };

const isArm = (area: InjuryArea) => area === "shoulder" || area === "arm";
const dayOf = (date: Date) => momentOf(date).day;

/** What an injury allows now, by hand, or null when it limits nothing. */
function ruleOf(known: Known, swims: Swim[]) {
  const { area, healedAt } = known;
  const arm = isArm(area);
  let stage = known.stage ?? 1;
  let { throwStep, goodThrowDays } = known;
  let [free, afterSwims] = [false, false];
  if (healedAt) {
    const good = swims.filter((swim) => swim.good && swim.at > healedAt);
    const days = new Set(good.map(({ at }) => dayOf(at))).size;
    const row = Math.min(stage, 3) + days;
    free = row > 5;
    if (arm && throwStep === 0) throwStep = 1;
    const waits = arm && !(throwStep === 5 && goodThrowDays >= 2);
    if (free && !waits) return null;
    // Two days after the last row, a part with the hands up doesn't wait for the throws
    afterSwims = waits && row >= 5 + 1 + 2;
    stage = Math.min(row, 5) as Stage;
    if (!arm) [throwStep, goodThrowDays] = [0, 0];
  }
  const inTable = (list: "parts" | "legs" | "throws" | "hands", part: string) =>
    TABLE.slice(0, stage).some((row) => row[list].split(" ").includes(part));
  const lastStep = stage === 5 && throwStep === 5;
  const allows = ({ part, step }: PoolPart): boolean => {
    if (arm && step) return part === "shoot" ? lastStep : throwStep > 0 && stage >= 4;
    return (
      inTable("parts", part) ||
      ((!arm || free) && inTable("legs", part)) ||
      ((!arm || lastStep) && inTable("throws", part)) ||
      ((!arm || (lastStep && goodThrowDays >= 2)) && inTable("hands", part)) ||
      (afterSwims && AFTER_SWIMS.includes(part))
    );
  };
  const { meters, seconds } = free ? { meters: Infinity, seconds: Infinity } : TABLE[stage - 1]!;
  return { meters, seconds, allows };
}

it("keeps 10,000 random swims to their stage, whatever happens in between", () => {
  const random = randomOf(20260302);
  let [limited, cut, nothing] = [0, 0, 0];
  for (let life = 0; life < 200; life++) {
    const level = random.pick(LEVELS);
    const known: Known[] = [];
    const stopped: Stopped[] = [];
    let swims: Swim[] = [];
    let current: Known | null = null;
    let slowly = false;
    let now = new Date(Date.UTC(2026, 2, 2, 6));
    let plan = planOf([]);
    const stageNow = (at: Known): StageNow => ({
      area: at.area,
      side: null,
      stage: at.stage!,
      throwStep: at.throwStep as StageNow["throwStep"],
      goodThrowDays: at.goodThrowDays,
      slowly,
    });
    const stop = () => {
      if (current) stopped.push({ ...stageNow(current), endedAt: now.toISOString(), soreOn: null });
      current = null;
    };
    const newPlan = () => {
      const parts = Array.from({ length: 1 + random.below(8) }, () => random.pick(ALL));
      const list = random.below(3) === 0 ? random.pick(PLANS) : parts;
      plan = planOf(fitted(list, level), {
        place: random.pick(["alone", "team"]),
        noBall: random.below(4) === 0,
      });
      if (random.below(5) === 0) {
        plan.parts.push(usual("easythrow", { repeats: 3, reps: 8, step: true }));
      }
    };
    newPlan();
    for (let i = 0; i < 50; i++) {
      now = new Date(now.getTime() + (1 + random.below(9)) * 3_600_000);
      const open = known.filter(({ healedAt }) => !healedAt);
      const event = random.below(12);
      if (event === 0 && open.length < 2) {
        const area = random.pick(AREAS);
        if (!known.some((other) => other.area === area)) {
          const none = { healedAt: null, stage: null, throwStep: 0, goodThrowDays: 0 };
          known.push({ area, from: now, ...none });
        }
      } else if (event === 1 && !current && open.length > 0) {
        current = random.pick(open);
        current.stage = random.pick([1, 2, 3, 4, 5]);
        const throws = isArm(current.area) && current.stage >= 4;
        current.throwStep = throws ? random.below(6) : 0;
        current.goodThrowDays = random.below(3);
        slowly = random.below(2) === 0;
      } else if (event === 2 && current) {
        current.stage = Math.min(5, current.stage! + 1) as Stage;
      } else if (event === 3 && current) {
        current.stage = Math.max(1, current.stage! - 1) as Stage;
      } else if (event === 4) {
        stop();
      } else if (event === 5 && open.length > 0) {
        const healed = random.pick(open);
        // An injury that is opened and closed on one day was a mistake, and limits nothing
        if (dayOf(healed.from) !== dayOf(now)) {
          if (healed === current) stop();
          healed.healedAt = now;
          now = new Date(now.getTime() + 60_000);
        }
      } else if (event === 6) {
        plan.easy = !plan.easy;
      } else if (event === 7) {
        plan.noCornerFrom = plan.noCornerFrom === null ? random.below(plan.parts.length) : null;
      } else if (event === 8 && swims.length > 0) {
        const gone = random.pick(swims);
        swims = swims.filter((swim) => swim !== gone);
      } else if (event === 9) {
        swims.push({ at: now, good: random.below(4) > 0 });
        newPlan();
      }

      const moments = known.map(({ area, from, healedAt }) => ({
        id: area,
        area,
        side: null,
        cleared: null,
        from: momentOf(from),
        to: healedAt && momentOf(healedAt),
      }));
      const body: Body = {
        ...NO_BODY,
        injuries: moments.filter(({ to }) => !to),
        over: moments.filter(({ to }) => to),
        marks:
          random.below(5) === 0
            ? [{ id: "m", muscle: "quads", kind: "hurt", from: momentOf(now), to: null }]
            : [],
        workouts: swims.map(({ at, good }) => ({
          startedAt: at.toISOString(),
          finishedAt: at.toISOString(),
          day: dayOf(at),
          sport: "swim",
          good,
          throws: null,
        })),
      };
      const at = current && stageNow(current);
      const rows: StageRow[] = rowsNow(at, stopped, body);
      const state = swimmer({ body, comeback: at, rows, level });
      const swim = swimNow(plan, state);

      const rules = known.map((one) => ruleOf(one, swims)).filter((rule) => rule !== null);
      const shownOpen = swim.flatMap((row, j) => (row.now && !plan.done[j] ? [row.now] : []));
      const wrong = shownOpen.filter((part) => !rules.every((rule) => rule.allows(part)));
      expect(wrong).toEqual([]);
      if (plan.easy) {
        for (const { part } of shownOpen) expect(["easy", "backkick", "egg"]).toContain(part);
      }
      const meters = Math.min(...rules.map((rule) => rule.meters));
      const seconds = Math.min(...rules.map((rule) => rule.seconds));
      // What is finished stays, and then nothing more is added to it
      if (metersOf(shownOpen) > 0) expect(metersOf(swum(swim))).toBeLessThanOrEqual(meters);
      if (secondsOf(shownOpen) > 0) expect(secondsOf(swum(swim))).toBeLessThanOrEqual(seconds);
      const silent = swim.filter((row, j) => !plan.done[j] && !row.now && row.joined === null);
      for (const row of silent) expect(row.why).not.toBe("");
      if (meters < Infinity) limited++;
      if (swim.some(({ why }) => why.includes("Not more than"))) cut++;
      if (shownOpen.length === 0) nothing++;

      if (random.below(3) === 0) {
        const next = swim.findIndex((row, j) => row.now && !plan.done[j]);
        const row = swim[next];
        if (row?.now) {
          const repeats = 1 + random.below(row.now.repeats);
          plan.done = { ...plan.done, [next]: { ...row, repeats } };
        }
      }
    }
  }
  // The random swims reach what this test is about
  expect(limited).toBeGreaterThan(4000);
  expect(cut).toBeGreaterThan(1500);
  expect(nothing).toBeGreaterThan(50);
}, 30_000);
