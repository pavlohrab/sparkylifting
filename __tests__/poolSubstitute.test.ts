import type { Stage, StageNow } from "../src/core/allowed";
import { type Body, type InjuryArea, musclesOf, NO_BODY, type Side } from "../src/core/body";
import type { Muscle } from "../src/catalog/types";
import { loadsArea, PARTS, type SwimLevel } from "../src/core/poolParts";
import { type Affected, affected, loadedBy, poolSubstitute } from "../src/core/poolSubstitute";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";

const ALL = Object.keys(PARTS) as PoolPartId[];
const AREAS: InjuryArea[] = ["shoulder", "arm", "back", "hip", "knee", "ankle", "head", "other"];
const MARKED: InjuryArea[] = ["chest", "abs", "lats"];
const LEVELS: SwimLevel[] = [25, 50, 100, 200, 400];
const PACE = 118;

const from = { day: "2026-03-02", at: "2026-03-02T08:00:00.000Z" };
const bodyWith = (injuries: [InjuryArea, Side | null][], hurting: Muscle[] = []): Body => ({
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
});
const comeback = (area: InjuryArea | null, side: Side | null, stage: Stage): StageNow => ({
  area,
  side,
  stage,
  throwStep: 0,
  goodThrowDays: 0,
  slowly: false,
});
const injured = (...areas: InjuryArea[]) =>
  affected(bodyWith(areas.map((area) => [area, null])), null);
const hurts = (...muscles: Muscle[]) => affected(bodyWith([], muscles), null);
const usual = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});
const swap = (id: PoolPartId, all: Affected[], used: PoolPartId[] = []) =>
  poolSubstitute(usual(id), all, used, 400, undefined, undefined, PACE)?.part ?? null;

// Written by hand from the tags and lists of the frozen prototype, and never made from the code.
// Each line is a substitute and the parts that get it. Every part that isn't here stays.
type Expected = Partial<Record<PoolPartId, string>>;
const INJURED_ARM: Expected = {
  flykick: `back breast fly pull catchup single scull side dribble medley medley2 strokes mednofly
    medfree mednobr mednoleg wallkick backpolo roll zigzag pickup easythrow`,
  backkick: "four fast kick breastkick sprint turn stopgo repeat",
  lunge: "jump eggwall scissor shoot driveshot oneone kcorner",
  egg: "egghands eggball fake press post khands",
  steady: "headup break counter",
  easy: "pass longpass",
};
const HURTING_ARM: Expected = {
  ...INJURED_ARM,
  flykick: `${INJURED_ARM.flykick} headup counter longpass`,
  backkick: `${INJURED_ARM.backkick} easy steady`,
  lunge: `${INJURED_ARM.lunge} break`,
  eggmove: "pass",
  steady: "",
  easy: "",
};
const INJURED_BACK: Expected = {
  kick: "back fly flykick lunge shoot driveshot oneone",
  backkick: "jump scissor kcorner",
  medfree: "medley medley2 strokes mednofly mednobr mednoleg",
  roll: "headup break pass",
  scull: "dribble easythrow",
  steady: "counter",
  egg: "fake press post",
  breast: "longpass",
};
const INJURED_KNEE: Expected = {
  back: "breast",
  pull: `fly kick breastkick backkick egg eggmove egghands eggball eggfwd jump scissor kcorner eggwall lunge
    turn flykick wallkick backpolo stopgo fake shoot driveshot press post oneone kside khands`,
  scull: "side pickup easythrow",
  roll: "pass",
  steady: "counter",
  mednoleg: "medley medley2 strokes mednofly medfree mednobr",
};
const byPart = (expected: Expected) =>
  Object.fromEntries(
    Object.entries(expected).flatMap(([to, list]) =>
      list
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((id) => [id, to]),
    ),
  );

describe("what replaces a part", () => {
  test.each<[string, Affected[], Expected]>([
    ["an injured shoulder", injured("shoulder"), INJURED_ARM],
    ["an injured arm", injured("arm"), INJURED_ARM],
    ["a hurting shoulder", hurts("front-delts"), HURTING_ARM],
    ["a hurting arm", hurts("triceps"), HURTING_ARM],
    ["an injured back", injured("back"), INJURED_BACK],
    ["an injured hip", injured("hip"), INJURED_KNEE],
    ["an injured knee", injured("knee"), INJURED_KNEE],
    ["an injured ankle", injured("ankle"), INJURED_KNEE],
  ])("every part with %s", (_name, all, expected) => {
    const loaded = ALL.filter((id) => loadedBy(id, all).length > 0);
    expect(Object.fromEntries(loaded.map((id) => [id, swap(id, all)]))).toEqual(byPart(expected));
  });

  test("a medley keeps its other strokes from stage 4 on", () => {
    const all = affected(bodyWith([["shoulder", "left"]]), comeback("shoulder", "left", 4));
    expect(swap("medley", all)).toBe("mednofly");
    expect(swap("fly", all)).toBe("flykick");
  });

  test("two injuries both count", () => {
    expect(swap("medley", injured("shoulder", "knee"))).toBe("steady");
    expect(swap("fly", injured("shoulder", "knee"))).toBe("steady");
    expect(swap("sprint", injured("shoulder", "back"))).toBe("backkick");
  });

  test("nothing fits a shoulder and a knee that both hurt", () => {
    for (const id of ALL) expect(swap(id, hurts("front-delts", "quads"))).toBeNull();
  });

  test("a part that isn't in the plan yet comes first", () => {
    const all = injured("shoulder");
    expect(swap("jump", all, ["lunge"])).toBe("backkick");
    expect(swap("jump", all, ["lunge", "backkick"])).toBe("lunge");
    expect(swap("pull", all, ["flykick"])).toBe("steady");
    // The nearest stroke wins, also when it is there already
    expect(swap("fly", all, ["flykick"])).toBe("flykick");
  });

  test("what the stage or the pool closes is left out", () => {
    const all = injured("shoulder");
    const get = (id: PoolPartId, ...closed: PoolPartId[]) =>
      poolSubstitute(usual(id), all, [], 400, (k) => !closed.includes(k), undefined, PACE)?.part;
    expect(get("fly", "flykick")).toBe("steady");
    expect(get("jump", "lunge")).toBe("backkick");
    expect(poolSubstitute(usual("fly"), all, [], 400, () => false)).toBeNull();
  });

  test("the nearest easier part when only the stage says no", () => {
    const get = (id: PoolPartId, all: Affected[] = []) =>
      poolSubstitute(usual(id), all, [], 400, (k) => k !== id, undefined, PACE)?.part;
    expect(get("sprint")).toBe("steady");
    expect(get("jump")).toBe("lunge");
    expect(get("press")).toBe("egg");
    expect(get("driveshot")).toBe("eggmove");
    // With an injury too, its own list goes first
    expect(get("sprint", injured("shoulder"))).toBe("backkick");
  });

  test("first goes before the lists, but never loads the injury", () => {
    const get = (first: PoolPartId[]) =>
      poolSubstitute(usual("sprint"), injured("shoulder"), [], 400, undefined, first, PACE)?.part;
    expect(get(["egg"])).toBe("egg");
    expect(get(["pull", "kick", "scull"])).toBe("backkick");
  });

  test("sculling never replaces anything for a shoulder or an arm", () => {
    for (const area of ["shoulder", "arm"] as const) {
      for (const stage of [1, 2, 3, 4, 5] as const) {
        const all = affected(bodyWith([[area, null]]), comeback(area, null, stage));
        for (const id of ALL) {
          const got = poolSubstitute(
            usual(id),
            all,
            ALL.filter((k) => k !== "scull"),
            400,
            undefined,
            ["scull"],
          );
          expect(got?.part).not.toBe("scull");
        }
      }
    }
  });
});

describe("how much", () => {
  const dose = (
    part: PoolPart,
    all: Affected[],
    level: SwimLevel = 400,
    pace: number | null = PACE,
  ) => poolSubstitute(part, all, [], level, undefined, undefined, pace);

  test("written by hand", () => {
    const shoulder = injured("shoulder");
    expect(dose(usual("fly", { repeats: 6, meters: 100 }), shoulder)).toEqual({
      part: "flykick",
      repeats: 4,
      meters: 25,
      restSeconds: 30,
    });
    // 4 × 25 m butterfly takes 128 s, and 25 m of the kick 41 s
    expect(dose(usual("fly"), shoulder)).toMatchObject({ part: "flykick", repeats: 3, meters: 25 });
    // 5.4 of the 16 minutes, because more is not its own dose
    expect(dose(usual("four"), shoulder)).toMatchObject({
      part: "backkick",
      repeats: 8,
      meters: 25,
    });
    // 150 m in 140 s
    expect(dose(usual("sprint"), shoulder)).toMatchObject({
      part: "backkick",
      repeats: 3,
      meters: 25,
    });
    expect(dose(usual("jump"), shoulder)).toEqual({
      part: "lunge",
      repeats: 5,
      seconds: 20,
      reps: 4,
      restSeconds: 40,
    });
    expect(dose(usual("jump", { reps: 3 }), shoulder)).toMatchObject({ part: "lunge", reps: 3 });
    expect(dose(usual("egghands"), shoulder)).toMatchObject({
      part: "egg",
      repeats: 3,
      seconds: 30,
    });
    expect(dose(usual("breast"), injured("knee"))).toMatchObject({
      part: "back",
      repeats: 4,
      meters: 50,
    });
  });

  test("a medley keeps all its strokes", () => {
    const back = injured("back");
    expect(dose(usual("medley"), back)).toMatchObject({ part: "medfree", repeats: 1, meters: 100 });
    expect(dose(usual("medley", { repeats: 1 }), back, 50)).toMatchObject({
      part: "medfree",
      repeats: 4,
      meters: 25,
    });
    const stage4 = affected(bodyWith([["shoulder", null]]), comeback("shoulder", null, 4));
    expect(dose(usual("medley", { repeats: 1 }), stage4)).toMatchObject({
      part: "mednofly",
      repeats: 1,
      meters: 100,
    });
  });

  test("the next one when not even one repeat is short enough", () => {
    // 25 m butterfly takes 32 s: the kick 41 s, steady 30 s, a hold 30 s
    const short = usual("fly", { repeats: 1 });
    expect(dose(short, injured("shoulder"))).toMatchObject({
      part: "steady",
      repeats: 1,
      meters: 25,
    });
    expect(dose(short, hurts("front-delts"))).toMatchObject({
      part: "egg",
      repeats: 1,
      seconds: 30,
    });
    expect(dose(usual("egghands", { repeats: 1, seconds: 10 }), injured("shoulder"))).toBeNull();
  });

  test("one long repeat loses 25 m at a time, and not all but 25 m", () => {
    // An injured shoulder without a comeback has only these
    const row1 = (part: PoolPart) =>
      poolSubstitute(
        part,
        injured("shoulder"),
        [],
        400,
        (k) => ["easy", "egg"].includes(k),
        ["easy"],
        PACE,
      );
    // 200 m steady takes 236 s, and easy 266 s
    expect(row1(usual("steady", { repeats: 1, meters: 200 }))).toMatchObject({
      part: "easy",
      repeats: 1,
      meters: 175,
    });
    expect(row1(usual("mednoleg"))).toMatchObject({ part: "easy", repeats: 1, meters: 75 });
  });

  test("never more strong kicks than the shots they replace", () => {
    // 4 × 5 shots, and a lunge has 4 in each repeat
    expect(dose(usual("shoot"), injured("shoulder"))).toMatchObject({
      part: "lunge",
      repeats: 5,
      reps: 4,
    });
  });

  test("the part that goes in stays as it is", () => {
    const part = Object.freeze(usual("fly"));
    dose(part, injured("shoulder"));
    expect(part).toEqual({ part: "fly", repeats: 4, meters: 25, restSeconds: 30 });
  });
});

const secondsOf = ({ part, repeats, meters = 0, seconds }: PoolPart, pace: number) =>
  repeats * (seconds ?? (meters / 100) * (pace + PARTS[part].pace));
const MEDLEYS: PoolPartId[] = [
  "medley",
  "medley2",
  "strokes",
  "mednofly",
  "medfree",
  "mednobr",
  "mednoleg",
];

test("every part with every two areas: loads neither, and is never longer", () => {
  const one = (area: InjuryArea, hurt: boolean): Affected => ({
    area,
    side: null,
    hurt,
    muscles: musclesOf(area),
    opened: [],
  });
  const entries = [
    ...AREAS.flatMap((area) => [one(area, false), one(area, true)]),
    ...MARKED.map((area) => one(area, true)),
  ];
  const wrong: string[] = [];
  let found = 0;
  for (const id of ALL)
    for (const a of entries)
      for (const b of entries)
        for (const level of LEVELS)
          for (const pace of [null, 75, PACE, 170]) {
            const got = poolSubstitute(usual(id), [a, b], [], level, undefined, undefined, pace);
            if (!got) continue;
            found++;
            const say = (why: string) =>
              wrong.push(`${id} ${a.area} ${b.area} ${level} ${pace}: ${got.part} ${why}`);
            for (const { area, muscles, hurt } of [a, b])
              if (loadsArea(got.part, area, muscles, hurt)) say(`loads ${area}`);
            if (!(got.repeats >= 1)) say("has no repeats");
            const [now, was] = [got, usual(id)];
            if (now.meters && was.meters && now.repeats * now.meters > was.repeats * was.meters)
              say("has more meters");
            if (MEDLEYS.includes(id) && MEDLEYS.includes(got.part)) continue;
            for (const real of pace === null ? [90, PACE, 180] : [pace])
              if (secondsOf(now, real) > secondsOf(was, real) + 0.001) say("takes longer");
          }
  expect(wrong).toEqual([]);
  expect(found).toBeGreaterThan(10_000);
});

describe("what is affected", () => {
  const LEFT: [InjuryArea, Side] = ["shoulder", "left"];
  const at = comeback("shoulder", "left", 4);
  const loads = (id: PoolPartId, all: Affected[]) => loadedBy(id, all).length > 0;

  test("each injury and each area that hurts once", () => {
    const body = bodyWith([LEFT, ["knee", null]], ["front-delts", "side-delts", "lats"]);
    const [shoulder, knee] = body.injuries.map(({ id }) => id);
    expect(affected(body, at)).toEqual([
      {
        id: shoulder,
        area: "shoulder",
        side: "left",
        hurt: false,
        muscles: musclesOf("shoulder"),
        opened: ["arms", "front"],
      },
      { id: knee, area: "knee", side: null, hurt: false, muscles: musclesOf("knee"), opened: [] },
      {
        area: "shoulder",
        side: null,
        hurt: true,
        muscles: ["front-delts", "side-delts"],
        marks: ["m0", "m1"],
        opened: [],
      },
      { area: "lats", side: null, hurt: true, muscles: ["lats"], marks: ["m2"], opened: [] },
    ]);
  });

  test("a sore muscle isn't affected, nor anything after a break without an injury", () => {
    const body = bodyWith([], ["lats"]);
    const sore = { ...body, marks: body.marks.map((mark) => ({ ...mark, kind: "sore" as const })) };
    expect(affected(sore, comeback(null, null, 2))).toEqual([]);
  });

  test("the injury of the comeback counts when it isn't in the body", () => {
    expect(affected(NO_BODY, at)).toMatchObject([{ area: "shoulder", side: "left", hurt: false }]);
  });

  test("stage 4 of a left shoulder opens sprints and not butterfly", () => {
    const all = affected(bodyWith([LEFT]), at);
    expect(loads("sprint", all)).toBe(false);
    expect(loads("fly", all)).toBe(true);
    expect(loads("sprint", affected(bodyWith([LEFT]), comeback("shoulder", "left", 3)))).toBe(true);
  });

  test("a pain there or the other side closes it again", () => {
    expect(loads("sprint", affected(bodyWith([LEFT], ["front-delts"]), at))).toBe(true);
    const both = affected(bodyWith([LEFT, ["shoulder", "right"]]), at);
    expect(loadedBy("sprint", both)).toMatchObject([{ side: "right", opened: [] }]);
  });

  test("chest, abs and lats by the main muscles", () => {
    expect(loads("steady", hurts("chest"))).toBe(true);
    expect(loads("easy", hurts("lats"))).toBe(true);
    expect(loads("easy", hurts("chest"))).toBe(false);
    expect(loads("side", hurts("abs"))).toBe(true);
  });
});
