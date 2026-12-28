import { rowsNow, type Stage } from "../src/core/allowed";
import { type Body, type InjuryArea, NO_BODY, type Side } from "../src/core/body";
import {
  afterSwim,
  type Comeback,
  comebackLevel,
  comebackParts,
  dayAfter,
  moveStage,
  startThrowing,
  stopThrowing,
  throwStepNow,
  uncount,
} from "../src/core/comeback";
import { PARTS } from "../src/core/poolParts";
import type { Place } from "../src/core/poolPlace";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import { swimNow, type SwimRow, swum } from "../src/core/swimNow";

const STAGES: Stage[] = [1, 2, 3, 4, 5];
/** The five steps: repeats, throws in each, and what is thrown. */
const STEPS = [
  [3, 8, "easythrow"],
  [4, 10, "easythrow"],
  [5, 10, "easythrow"],
  [4, 8, "easythrow"],
  [4, 5, "shoot"],
];

// 3 minutes are about 150 m, and a second one would be over the 550 m of stage 5
const COUNTER = [1, undefined, "counter"];

const at = (stage: Stage, more: Partial<Comeback> = {}): Comeback => ({
  id: "c",
  injuryId: "i0",
  area: "shoulder",
  side: "right",
  stage,
  throwStep: 0,
  goodThrowDays: 0,
  slowly: false,
  counted: [],
  thrown: [],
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
  threw: true,
  finished: true,
  stageMoved: false,
  ...more,
});
const HURT = { hurt: "Shoulder" };
const day = (date: number) => `2026-12-${String(date).padStart(2, "0")}`;
/** One good swim with throws on each of these days, named after the day. */
const throwOn = (c: Comeback, ...dates: number[]) =>
  dates.reduce((next, date) => afterSwim(next, swim(`t${date}`), day(date)), c);
const ladder = (c: Comeback) => [c.throwStep, c.goodThrowDays];

const from = { day: "2026-11-02", at: "2026-11-02T08:00:00.000Z" };
type Where = {
  place?: Place;
  noBall?: boolean;
  hurting?: Body["marks"][number]["muscle"][];
  injuries?: [InjuryArea, Side | null][];
  parts?: PoolPart[];
};
/** What a person sees at team training, or in the place that is given. */
function shown(c: Comeback, where: Where = {}): SwimRow[] {
  const { place = "team", noBall = false, hurting = [], parts = comebackParts(c, 400) } = where;
  const injuries = where.injuries ?? (c.area ? [[c.area, c.side] as const] : []);
  const body: Body = {
    ...NO_BODY,
    injuries: injuries.map(([area, side], i) => ({
      id: `i${i}`,
      area,
      side,
      cleared: null,
      from,
      to: null,
    })),
    marks: hurting.map((muscle, i) => ({ id: `m${i}`, muscle, kind: "hurt", from, to: null })),
  };
  const plan = { easy: false, noCornerFrom: null, asPlanned: [], accepted: {}, done: {} };
  return swimNow(
    { ...plan, parts, place, noBall },
    {
      body,
      comeback: c,
      rows: rowsNow(c, [], body),
      level: comebackLevel(c, 400),
      pace: null,
      poolMeters: 25,
    },
  );
}
const isThrow = ({ part }: PoolPart) => PARTS[part].loads.includes("throw");
const isContact = ({ part }: PoolPart) => PARTS[part].loads.includes("contact");
const throwsIn = (parts: PoolPart[]) =>
  parts.filter(isThrow).map(({ repeats, reps, part }) => [repeats, reps, part]);
const thrown = (c: Comeback, where?: Where) => throwsIn(swum(shown(c, where)));

describe("the yes of a doctor or physiotherapist", () => {
  it.each(["shoulder", "arm"] as const)("is needed for every throw with a %s", (area) => {
    for (const stage of STAGES) {
      const c = at(stage, { area, side: "right" });
      // The counterattack is written in stage 5, and `swimNow` closes it until step 5
      const written = throwsIn(comebackParts(c, 400)).map(([, , part]) => part);
      expect(written).toEqual(stage === 5 ? ["counter"] : []);
      const all = (Object.keys(PARTS) as PoolPartId[]).map((part) => ({ ...PARTS[part].usual }));
      for (const parts of [comebackParts(c, 400), all]) {
        const seen = swum(shown(c, { parts }));
        expect(seen.length).toBeGreaterThan(0);
        expect(seen.filter((part) => isThrow(part) || isContact(part))).toEqual([]);
      }
    }
  });

  it("changes nothing when it is a no, and in the days of rest", () => {
    expect(startThrowing(at(4), false, day(10))).toEqual(at(4));
    const hurt = afterSwim(at(4), swim("a", { ...HURT, threw: false }), day(10));
    expect(startThrowing(hurt, true, day(12))).toEqual(hurt);
    expect(startThrowing(hurt, true, day(13)).throwStep).toBe(1);
    const sore = dayAfter(afterSwim(at(4), swim("a", { threw: false }), day(10)), true, day(11));
    expect(startThrowing(sore, true, day(11))).toEqual(sore);
    expect(startThrowing(sore, true, day(12)).throwStep).toBe(1);
  });

  it("counts from stage 4 on", () => {
    let c = startThrowing(at(2), true, day(10));
    expect(ladder(c)).toEqual([1, 0]);
    expect(thrown(c)).toEqual([]);
    c = moveStage(c, 1);
    expect(thrown(c)).toEqual([]);
    c = moveStage(c, 1);
    expect(thrown(c)).toEqual([[3, 8, "easythrow"]]);
  });

  it("never comes from a stage, or from throws without it", () => {
    let c = at(1);
    for (let date = 1; date <= 25; date++) c = afterSwim(c, swim(`s${date}`), day(date));
    expect(c.stage).toBe(5);
    expect(ladder(c)).toEqual([0, 0]);
    for (const more of [HURT, { feel: "hard" }] as const) {
      expect(ladder(afterSwim(c, swim("x", more), day(26)))).toEqual([0, 0]);
    }
    expect(ladder(dayAfter(c, true, day(26)))).toEqual([0, 0]);
  });

  it("said twice doesn't change the step, and after a stop it starts at step 1", () => {
    const c = at(4, { throwStep: 3, goodThrowDays: 1 });
    expect(startThrowing(c, true, day(10))).toEqual(c);
    const stopped = stopThrowing(throwOn(at(4, { throwStep: 1 }), 10, 11));
    expect(ladder(stopped)).toEqual([0, 0]);
    expect(thrown(stopped)).toEqual([]);
    // No old swim brings a step back
    expect(ladder(uncount(stopped, "t11", []))).toEqual([0, 0]);
    expect(ladder(dayAfter(stopped, true, day(12)))).toEqual([0, 0]);
    expect(ladder(startThrowing(stopped, true, day(12)))).toEqual([1, 0]);
  });
});

describe("the five steps", () => {
  it("are thrown before the last easy swim, with shots only in stage 5", () => {
    STEPS.forEach((step, i) => {
      const throwStep = (i + 1) as Comeback["throwStep"];
      const c = at(5, { throwStep });
      // Stage 5 has its counterattack with the ball too, from step 5 on
      expect(thrown(c)).toEqual(i === 4 ? [COUNTER, step] : [step]);
      const parts = comebackParts(c, 400);
      expect(parts.filter((part) => part.step)).toHaveLength(1);
      expect(parts.at(-2)).toMatchObject({ part: step[2], repeats: step[0], reps: step[1] });
      expect(parts.at(-2)!.step).toBe(true);
      expect(parts.at(-1)!.part).toBe("easy");
      expect(thrown(at(4, { throwStep }))).toEqual([STEPS[Math.min(i, 3)]]);
      expect(throwStepNow(at(4, { throwStep }))).toBe(Math.min(i + 1, 4));
      expect(throwStepNow(c)).toBe(i + 1);
      for (const stage of [1, 2, 3] as const) expect(thrown(at(stage, { throwStep }))).toEqual([]);
    });
    expect(throwStepNow(at(4))).toBe(0);
  });

  it("go up after two throwing days without pain", () => {
    const c = throwOn(at(4, { throwStep: 1 }), 10);
    expect(ladder(c)).toEqual([1, 1]);
    // A swim without throws is no throwing day
    expect(ladder(afterSwim(c, swim("s", { threw: false }), day(11)))).toEqual([1, 1]);
    expect(ladder(throwOn(c, 11))).toEqual([2, 0]);
    expect(thrown(throwOn(c, 11))).toEqual([[4, 10, "easythrow"]]);
  });

  it("count one swim a day, and only a complete one in its own stage", () => {
    const c = throwOn(at(4, { throwStep: 1 }), 10);
    expect(ladder(afterSwim(c, swim("b"), day(10)))).toEqual([1, 1]);
    for (const more of [{ finished: false }, { stageMoved: true }]) {
      expect(ladder(afterSwim(c, swim("b", more), day(11)))).toEqual([1, 1]);
    }
    expect(ladder(afterSwim({ ...c, restUntil: day(13) }, swim("b"), day(11)))).toEqual([1, 1]);
  });

  it("start again after a swim that was too hard", () => {
    const c = throwOn(at(4, { throwStep: 2 }), 10);
    const hard = afterSwim(c, swim("b", { feel: "hard" }), day(11));
    expect(ladder(hard)).toEqual([2, 0]);
    expect(ladder(afterSwim(hard, swim("c"), day(11)))).toEqual([2, 0]);
  });

  it("stay at step 4 in stage 4, also in the swim that ends the stage", () => {
    let c = throwOn(at(4, { throwStep: 4 }), 10, 11, 12);
    expect([c.stage, c.throwStep]).toEqual([4, 4]);
    c = throwOn(c, 13);
    expect([c.stage, c.throwStep]).toEqual([5, 4]);
    expect(thrown(c)).toEqual([[4, 8, "easythrow"]]);
    expect(throwOn(c, 14).throwStep).toBe(5);
    expect(thrown(throwOn(c, 14))).toEqual([COUNTER, [4, 5, "shoot"]]);
  });

  it("wait for a ball in a public pool and without one", () => {
    const c = at(4, { throwStep: 1 });
    for (const where of [{ place: "alone" }, { noBall: true }] as const) {
      expect(thrown(c, where)).toEqual([]);
      expect(shown(c, where).at(-2)).toMatchObject({ now: null, why: "Throws need a ball." });
    }
  });
});

describe("a pain and a sore joint", () => {
  it("go one step down on a throwing day, never under 1", () => {
    const pain = (step: Comeback["throwStep"]) =>
      ladder(afterSwim(at(5, { throwStep: step, goodThrowDays: 1 }), swim("p", HURT), day(10)));
    expect(([5, 4, 3, 2, 1] as const).map(pain)).toEqual([
      [4, 0],
      [3, 0],
      [2, 0],
      [1, 0],
      [1, 0],
    ]);
    // Step 5 was reached, but in stage 4 the throws were those of step 4
    expect(ladder(afterSwim(at(4, { throwStep: 5 }), swim("p", HURT), day(10)))).toEqual([3, 0]);
  });

  it("count the throws of an earlier swim that day, and no other day", () => {
    const c = throwOn(at(4, { throwStep: 3 }), 10);
    const pain = swim("p", { ...HURT, threw: false });
    expect(ladder(afterSwim(c, pain, day(10)))).toEqual([2, 0]);
    expect(ladder(afterSwim(c, pain, day(11)))).toEqual([3, 1]);
  });

  it("take back the step that the swim gave when the joint is sore the day after", () => {
    const up = throwOn(at(4, { throwStep: 1 }), 10, 11);
    expect(ladder(up)).toEqual([2, 0]);
    expect(ladder(dayAfter(up, true, day(12)))).toEqual([1, 0]);
    expect(ladder(dayAfter(up, false, day(12)))).toEqual([2, 0]);
    // One under the step that was thrown, as after a pain in the water
    expect(ladder(dayAfter(throwOn(at(4, { throwStep: 3 }), 10), true, day(11)))).toEqual([2, 0]);
    // Pain in the water and a sore joint the day after are two
    const hurt = afterSwim(at(5, { throwStep: 5 }), swim("p", HURT), day(10));
    expect(ladder(dayAfter(hurt, true, day(11)))).toEqual([3, 0]);
    // Without throws the step stays, and its good days start again
    const swam = afterSwim(
      throwOn(at(4, { throwStep: 3 }), 10),
      swim("s", { threw: false }),
      day(11),
    );
    expect(ladder(dayAfter(swam, true, day(12)))).toEqual([3, 0]);
  });
});

describe("a deleted swim", () => {
  it("takes back the step that it gave, or its good day", () => {
    const up = throwOn(at(4, { throwStep: 1 }), 10, 11);
    expect(ladder(uncount(up, "t11", []))).toEqual([1, 1]);
    expect(ladder(uncount(throwOn(up, 12), "t12", []))).toEqual([2, 0]);
    expect(ladder(uncount(up, "x", []))).toEqual([2, 0]);
  });

  it("takes back an older step too, and the later throws with it", () => {
    const later = throwOn(at(4, { throwStep: 1 }), 10, 11, 12, 13);
    expect(ladder(later)).toEqual([3, 0]);
    const back = uncount(later, "t11", []);
    expect(ladder(back)).toEqual([1, 1]);
    expect(ladder(throwOn(back, 14))).toEqual([2, 0]);
  });

  it("takes a step back that has only one good day left", () => {
    const up = throwOn(at(4, { throwStep: 1 }), 10, 11);
    const back = uncount(up, "t10", []);
    expect(ladder(back)).toEqual([1, 1]);
    expect(ladder(uncount(back, "t11", []))).toEqual([1, 0]);
    expect(ladder(throwOn(back, 12))).toEqual([2, 0]);
    expect(ladder(uncount(throwOn(up, 12, 13), "t10", []))).toEqual([1, 1]);
    // Step 4 can have more than two good days before stage 5
    const shots = throwOn(at(4, { throwStep: 4 }), 10, 11, 12, 13, 14);
    expect(ladder(shots)).toEqual([5, 0]);
    expect(ladder(uncount(shots, "t10", []))).toEqual([5, 0]);
  });

  it("never gives a step after a pain", () => {
    const up = throwOn(at(5, { throwStep: 2 }), 10, 11);
    const hurt = afterSwim(up, swim("p", HURT), day(12));
    expect(ladder(hurt)).toEqual([2, 0]);
    for (const id of ["t10", "t11", "p"]) expect(ladder(uncount(hurt, id, []))).toEqual([2, 0]);
  });
});

describe("the hands", () => {
  const LOW = /[Hh]ands low/;
  const seen = (c: Comeback) => {
    const parts = (["jump", "egghands"] as const).map((part) => ({ ...PARTS[part].usual }));
    return shown(c, { parts });
  };

  it("stay low with a shoulder until two good swims in step 5", () => {
    let c = at(5, { throwStep: 4, goodThrowDays: 1 });
    c = throwOn(c, 10);
    expect(ladder(c)).toEqual([5, 0]);
    for (const date of [11, 12]) {
      const [jump, hands] = seen(c);
      expect(jump!.how).toMatch(LOW);
      expect(hands!.now?.part).not.toBe("egghands");
      c = throwOn(c, date);
    }
    expect(ladder(c)).toEqual([5, 2]);
    const [jump, hands] = seen(c);
    expect(jump!.now?.part).toBe("jump");
    expect(jump!.how).not.toMatch(LOW);
    expect(hands!.now?.part).toBe("egghands");
  });
});

describe("another injury", () => {
  it.each(["knee", "back", "head"] as const)("has no throwing steps with a %s", (area) => {
    const c = at(5, { area, side: null });
    expect(startThrowing(c, true, day(10))).toEqual(c);
    expect(ladder(throwOn(c, 10, 11))).toEqual([0, 0]);
    for (const stage of STAGES) {
      const parts = swum(shown({ ...c, stage }));
      if (stage < 4) expect(parts.some(isThrow)).toBe(false);
      expect(parts.some(isContact)).toBe(stage === 5);
      expect(parts.some(({ part }) => part === "shoot")).toBe(stage === 5);
      expect(parts.some(({ step }) => step)).toBe(false);
    }
  });

  it("has easy throws from stage 4 on, unless it loads the injury", () => {
    const inStage4 = (area: InjuryArea) => thrown(at(4, { area, side: null }));
    for (const area of ["knee", "hip", "ankle"] as const) {
      expect(inStage4(area)).toEqual([[3, 10, "easythrow"]]);
    }
    // The back opens the trunk in stage 5, and a head opens the throws there
    for (const area of ["back", "head", "other"] as const) expect(inStage4(area)).toEqual([]);
  });

  it("closes the throws of the comeback", () => {
    const c = at(4, { side: "left", throwStep: 1 });
    expect(thrown(c)).toEqual([[3, 8, "easythrow"]]);
    const both: Where = {
      injuries: [
        ["shoulder", "left"],
        ["shoulder", "right"],
      ],
    };
    expect(thrown(c, both)).toEqual([]);
    expect(thrown(at(5, { side: "left", throwStep: 5, goodThrowDays: 2 }), both)).toEqual([]);
    expect(thrown(c, { hurting: ["quads"] })).toEqual([]);
  });
});
