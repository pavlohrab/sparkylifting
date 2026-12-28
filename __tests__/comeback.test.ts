import { limitsOf, type Stage, type StageNow } from "../src/core/allowed";
import { type InjuryArea, NO_BODY } from "../src/core/body";
import {
  afterSwim,
  beforeSwim,
  type Comeback,
  comebackLevel,
  comebackParts,
  dayAfter,
  goodSwims,
  moveStage,
  needed,
  uncount,
} from "../src/core/comeback";
import { PARTS, type SwimLevel } from "../src/core/poolParts";
import { swimNow, swum } from "../src/core/swimNow";

const STAGES: Stage[] = [1, 2, 3, 4, 5];
const LEVELS: SwimLevel[] = [25, 50, 100, 200, 400];
/** The most meters of each stage. */
const METERS = [200, 300, 450, 500, 550];

/** A comeback with good swims in its stage, one on each day from 1 December on. */
const at = (stage: Stage, good = 0, more: Partial<Comeback> = {}): Comeback => ({
  id: "c",
  injuryId: "i",
  area: "shoulder",
  side: "right",
  stage,
  throwStep: 0,
  goodThrowDays: 0,
  slowly: false,
  thrown: [],
  counted: Array.from({ length: good }, (_, i) => ({
    swimId: `s${i + 1}`,
    day: `2026-12-0${i + 1}`,
    stage,
    finished: false,
  })),
  restUntil: null,
  lastSwim: null,
  soreOn: null,
  threwLast: null,
  half: false,
  ...more,
});

type Swim = Parameters<typeof afterSwim>[1];
const swim = (swimId: string, more: Partial<Swim> = {}): Swim => ({
  swimId,
  feel: "ok",
  hurt: null,
  metersDone: 200,
  longestIn30Days: 200,
  level: 100,
  threw: false,
  finished: true,
  stageMoved: false,
  ...more,
});
const now = (c: Comeback) => [c.stage, goodSwims(c)];

const DAY = "2026-12-27";
const NEXT = "2026-12-28";

describe("a good swim", () => {
  it("moves on after four, and a stage starts at zero", () => {
    expect(now(afterSwim(at(2, 2), swim("a"), DAY))).toEqual([2, 3]);
    expect(now(afterSwim(at(2, 3), swim("a"), DAY))).toEqual([3, 0]);
  });

  it("is not too hard, is finished, and keeps its stage", () => {
    for (const more of [{ feel: "hard" }, { finished: false }, { stageMoved: true }] as const) {
      const after = afterSwim(at(2, 2), swim("a", more), DAY);
      expect(now(after)).toEqual([2, 2]);
      expect(after.lastSwim).toEqual({ swimId: "a", day: DAY });
    }
  });

  it("counts once a day", () => {
    const first = afterSwim(at(2), swim("a"), DAY);
    expect(now(first)).toEqual([2, 1]);
    expect(now(afterSwim(first, swim("b"), DAY))).toEqual([2, 1]);
    expect(now(afterSwim(first, swim("b"), NEXT))).toEqual([2, 2]);
  });

  it("doesn't count again on the day that finished the stage or on which it was changed", () => {
    const up = afterSwim(at(2, 3), swim("a"), DAY);
    expect(now(afterSwim(up, swim("b"), DAY))).toEqual([3, 0]);
    const moved = moveStage(afterSwim(at(2), swim("a"), DAY), 1);
    expect(now(afterSwim(moved, swim("b"), DAY))).toEqual([3, 0]);
  });

  it("takes five when the doctor said slowly", () => {
    const slowly = { slowly: true };
    expect(needed(at(1))).toBe(4);
    expect(needed(at(1, 0, slowly))).toBe(5);
    expect(now(afterSwim(at(1, 3, slowly), swim("a"), DAY))).toEqual([1, 4]);
    expect(now(afterSwim(at(1, 4, slowly), swim("a"), DAY))).toEqual([2, 0]);
  });

  it("moves on with the next one when slowly is taken back at four", () => {
    const four = { ...at(1, 4, { slowly: true }), slowly: false };
    expect(now(four)).toEqual([1, 4]);
    expect(now(afterSwim(four, swim("a"), DAY))).toEqual([2, 0]);
  });

  it("stays in the last stage and starts to count again", () => {
    expect(now(afterSwim(at(5, 3), swim("a"), DAY))).toEqual([5, 0]);
  });
});

describe("a pain", () => {
  it("goes one stage down and rests until the third day", () => {
    const after = afterSwim(at(3, 2), swim("a", { hurt: "Shoulder" }), DAY);
    expect(now(after)).toEqual([2, 0]);
    expect(after).toMatchObject({ restUntil: "2026-12-30", half: false });
  });

  it("halves stage 1 until a good swim", () => {
    const after = afterSwim(at(1, 2), swim("a", { hurt: "Shoulder" }), DAY);
    expect(now(after)).toEqual([1, 0]);
    expect(after).toMatchObject({ restUntil: "2026-12-30", half: true });
    const hard = afterSwim(after, swim("b", { feel: "hard" }), "2026-12-30");
    expect(hard.half).toBe(true);
    const good = afterSwim(after, swim("b"), "2026-12-30");
    expect(now(good)).toEqual([1, 1]);
    expect(good.half).toBe(false);
    // Without that good swim it is half again
    expect(uncount(good, "b", [])).toMatchObject({ stage: 1, half: true, counted: [] });
    expect(dayAfter(good, true, "2026-12-31")).toMatchObject({ half: true, counted: [] });
  });

  it("counts also in a swim that would not have counted", () => {
    const moved = swim("a", { hurt: "Shoulder", stageMoved: true, finished: false });
    expect(now(afterSwim(at(4, 1), moved, DAY))).toEqual([3, 0]);
  });

  it("lets no swim count on the days of rest", () => {
    const hurt = afterSwim(at(3), swim("a", { hurt: "Shoulder" }), DAY);
    expect(now(afterSwim(hurt, swim("b"), "2026-12-29"))).toEqual([2, 0]);
    expect(now(afterSwim(hurt, swim("b"), "2026-12-30"))).toEqual([2, 1]);
  });
});

describe("the day after", () => {
  const second = afterSwim(at(2, 1), swim("a"), DAY);

  it("takes a sore swim back and rests one day", () => {
    const sore = dayAfter(second, true, NEXT);
    expect(now(sore)).toEqual([2, 1]);
    expect(sore).toMatchObject({ soreOn: NEXT, restUntil: "2026-12-29", lastSwim: null });
    // The easy parts on that day don't count
    expect(now(afterSwim(sore, swim("b"), NEXT))).toEqual([2, 1]);
  });

  it("takes the step up back too", () => {
    const up = afterSwim(at(1, 3), swim("a"), DAY);
    expect(now(up)).toEqual([2, 0]);
    expect(now(dayAfter(up, true, NEXT))).toEqual([1, 3]);
  });

  it("takes back the swim that counted when there was a second one", () => {
    const two = afterSwim(second, swim("b"), DAY);
    expect(now(dayAfter(two, true, NEXT))).toEqual([2, 1]);
  });

  it("doesn't make the rest after a pain shorter", () => {
    const hurt = afterSwim(at(3), swim("a", { hurt: "Shoulder" }), DAY);
    expect(dayAfter(hurt, true, NEXT).restUntil).toBe("2026-12-30");
  });

  it("keeps everything when only the muscles were tired", () => {
    expect(dayAfter(second, false, NEXT)).toEqual({ ...second, lastSwim: null });
  });
});

describe("uncount", () => {
  const third = afterSwim(at(2, 3), swim("up"), DAY);

  it("goes back to the stage that the swim finished, also from a later one", () => {
    expect(now(uncount(third, "up", []))).toEqual([2, 3]);
    let later = third;
    for (const day of [2, 3, 4, 5, 6]) later = afterSwim(later, swim(`t${day}`), `2027-01-0${day}`);
    expect(now(later)).toEqual([4, 1]);
    const back = uncount(later, "up", []);
    expect(now(back)).toEqual([2, 3]);
    // The later swims don't count when stage 3 comes again
    expect(now(afterSwim(back, swim("new"), "2027-01-07"))).toEqual([3, 0]);
    // And still only one a day
    expect(now(afterSwim(back, swim("new"), "2027-01-06"))).toEqual([2, 3]);
  });

  it("doesn't add the later swims when the last stage is taken back", () => {
    let last = afterSwim(at(5, 3), swim("up"), DAY);
    last = afterSwim(last, swim("a"), "2026-12-28");
    last = afterSwim(last, swim("b"), "2026-12-29");
    expect(now(last)).toEqual([5, 2]);
    expect(now(uncount(last, "up", []))).toEqual([5, 3]);
  });

  it("changes nothing in the stage for an earlier swim that didn't finish it", () => {
    expect(now(uncount(afterSwim(third, swim("t"), NEXT), "s1", []))).toEqual([3, 1]);
  });

  it("takes one from the stage, and nothing for a swim that didn't count", () => {
    expect(now(uncount(at(2, 2), "s2", []))).toEqual([2, 1]);
    expect(uncount(at(2, 2), "x", [])).toEqual(at(2, 2));
  });

  it("doesn't ask about a deleted swim, but still about the other one of that day", () => {
    const one = afterSwim(at(2), swim("a"), DAY);
    expect(uncount(one, "a", []).lastSwim).toBeNull();
    const two = afterSwim(one, swim("b"), DAY);
    const a = { swimId: "a", day: DAY };
    expect(uncount(two, "b", [a]).lastSwim).toEqual(a);
  });

  it("still knows the other swim of that day when it isn't counted", () => {
    const a = { swimId: "a", day: DAY };
    const good = moveStage(afterSwim(afterSwim(at(2), swim("a"), DAY), swim("b"), DAY), 1);
    const hard = afterSwim(afterSwim(at(3), swim("a", { feel: "hard" }), DAY), swim("b"), DAY);
    for (const two of [good, hard]) {
      const back = uncount(two, "b", [a]);
      expect(beforeSwim(back, NEXT)).toEqual({ kind: "ask-day-after" });
      expect(now(afterSwim(back, swim("c"), DAY))).toEqual([3, 0]);
    }
  });

  it("goes back to an earlier stage also after a pain, and never up", () => {
    const hurt = afterSwim(
      afterSwim(third, swim("t"), NEXT),
      swim("p", { hurt: "Shoulder" }),
      "2026-12-29",
    );
    expect(now(hurt)).toEqual([2, 0]);
    expect(now(uncount(hurt, "up", []))).toEqual([2, 0]);
    let climbed = at(1, 3);
    for (const day of [1, 2, 3, 4, 5])
      climbed = afterSwim(climbed, swim(`u${day}`), `2027-01-0${day}`);
    expect(now(climbed)).toEqual([3, 0]);
    const lower = afterSwim(climbed, swim("p", { hurt: "Shoulder" }), "2027-01-06");
    expect(now(lower)).toEqual([2, 0]);
    expect(now(uncount(lower, "u1", []))).toEqual([1, 3]);
  });
});

it("starts to count again when the stage is changed by hand", () => {
  expect(moveStage(at(3, 2), -1)).toEqual(at(2));
  expect(moveStage(at(3, 2), 1)).toEqual(at(4));
  expect(moveStage(at(1, 2), -1)).toEqual(at(1, 2));
  expect(moveStage(at(5, 2), 1)).toEqual(at(5, 2));
  const resting = { restUntil: "2026-12-30", half: true };
  expect(moveStage(at(1, 0, resting), 1)).toMatchObject({ restUntil: "2026-12-30", half: false });
});

describe("beforeSwim", () => {
  const swam = { lastSwim: { swimId: "a", day: DAY } };

  it("asks on the next day at the earliest, also while resting", () => {
    expect(beforeSwim(at(2, 1, swam), DAY)).toEqual({ kind: "swim" });
    expect(beforeSwim(at(2, 1, swam), NEXT)).toEqual({ kind: "ask-day-after" });
    const resting = at(2, 1, { ...swam, restUntil: "2026-12-30" });
    expect(beforeSwim(resting, NEXT)).toEqual({ kind: "ask-day-after" });
  });

  it("rests until the day in restUntil", () => {
    const resting = at(2, 0, { restUntil: "2026-12-30" });
    const rest = { kind: "rest", until: "2026-12-30" };
    expect(beforeSwim(resting, NEXT)).toEqual(rest);
    expect(beforeSwim(resting, "2026-12-29")).toEqual(rest);
    expect(beforeSwim(resting, "2026-12-30")).toEqual({ kind: "swim" });
  });

  it("doesn't ask about an injury after a long break", () => {
    const pause = at(2, 1, { ...swam, injuryId: null, area: null, side: null });
    expect(beforeSwim(pause, NEXT)).toEqual({ kind: "swim" });
  });
});

describe("the swim of a stage", () => {
  const shown = (c: Comeback, canSwim: SwimLevel, place: "alone" | "team" = "alone") => {
    const level = comebackLevel(c, canSwim);
    const injuries = [
      {
        id: "i",
        area: c.area!,
        side: c.side,
        cleared: null,
        from: { day: DAY, at: DAY },
        to: null,
      },
    ];
    const plan = {
      place,
      noBall: false,
      easy: false,
      noCornerFrom: null,
      asPlanned: [],
      accepted: {},
      done: {},
    };
    const rows = [{ at: c, healed: false, begun: true, onlyThrows: false, swum: false }];
    return swum(
      swimNow(
        { ...plan, parts: comebackParts(c, canSwim) },
        { body: { ...NO_BODY, injuries }, comeback: c, rows, level, pace: null, poolMeters: 25 },
      ),
    );
  };
  const metersOf = (parts: ReturnType<typeof shown>) =>
    parts.reduce((sum, { repeats, meters = 0 }) => sum + repeats * meters, 0);

  it("gets longer slowly for a right shoulder in a public pool", () => {
    const meters = STAGES.map((stage) => metersOf(shown(at(stage), 100)));
    expect(meters[0]).toBe(200);
    meters.forEach((each, i) => {
      expect(each).toBeGreaterThan(0);
      expect(each).toBeLessThanOrEqual(METERS[i]!);
      if (i > 0) expect(each).toBeLessThanOrEqual(meters[i - 1]! * 1.5);
    });
    expect(metersOf(shown(at(1, 0, { half: true }), 100))).toBe(100);
  });

  it.each(LEVELS)("keeps to the meters of its stage at %i m", (level) => {
    for (const stage of STAGES) {
      const parts = shown(at(stage), level);
      expect(metersOf(parts)).toBeLessThanOrEqual(METERS[stage - 1]!);
      const longest = level <= 50 ? 25 : level / 2;
      for (const { meters = 0 } of parts) expect(meters).toBeLessThanOrEqual(longest);
    }
  });

  it("fills in for 50 m in stage 1 and for 100 m after it, never for more", () => {
    expect(LEVELS.map((level) => comebackLevel(at(1), level))).toEqual([25, 50, 50, 50, 50]);
    expect(LEVELS.map((level) => comebackLevel(at(2), level))).toEqual([25, 50, 100, 100, 100]);
  });

  it("has no throw for a shoulder without a yes, also at team training", () => {
    for (const stage of STAGES) {
      for (const { part } of shown(at(stage), 400, "team")) {
        expect(PARTS[part].loads).not.toContain("throw");
      }
    }
  });

  it("is written with nothing that its stage doesn't allow", () => {
    for (const stage of STAGES) {
      const knee: StageNow = { ...at(stage), area: "knee" satisfies InjuryArea };
      const limits = limitsOf([
        { at: knee, healed: false, begun: true, onlyThrows: false, swum: false },
      ]);
      const parts = comebackParts(at(stage), 400);
      expect(parts.map(limits.late).filter(Boolean)).toEqual([]);
      const held = parts.filter(({ part }) => part === "egg");
      const seconds = held.reduce((sum, { repeats, seconds: s = 0 }) => sum + repeats * s, 0);
      expect(seconds).toBeLessThanOrEqual(limits.holds!.repeats * limits.holds!.seconds);
    }
  });
});
