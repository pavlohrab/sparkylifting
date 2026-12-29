import { fitToLevel, loadsArea, PARTS, poolMinutes, type SwimLevel } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import type { InjuryArea } from "../src/core/body";

const ALL = Object.keys(PARTS) as PoolPartId[];
const LEVELS: SwimLevel[] = [25, 50, 100, 200, 400];
const words = (list: string) => list.trim().split(/\s+/) as PoolPartId[];

// Written by hand from the task, and never made from the tags.
const THROWS = words("fake pass easythrow shoot driveshot counter longpass oneone");
const CONTACT = words("press post oneone");
const EGGBEATER = words(`egg eggmove eggfwd egghands eggball eggwall lunge jump turn stopgo backpolo
  pickup fake pass easythrow shoot driveshot counter press post oneone kside kcorner khands`);

const SHOULDER = [
  ...words(`four fast back breast breastkick fly kick wallkick pull catchup single scull side egghands eggball eggwall
    scissor jump headup break sprint repeat turn stopgo backpolo roll zigzag dribble pickup kcorner
    khands medley medley2 strokes mednofly medfree mednobr mednoleg`),
  ...THROWS,
  ...CONTACT,
];
const NOT_SHOULDER = words(`easy steady backkick egg eggmove eggfwd lunge kside flykick`);
const BACK = [
  ...words(`back fly lunge scissor jump headup break dribble kcorner medley medley2 strokes flykick
    mednofly mednobr mednoleg`),
  ...THROWS,
  ...CONTACT,
];
const NOT_BACK = words("kick breastkick backkick wallkick breast backpolo medfree egg pull");
const LEGS = [
  ...EGGBEATER,
  ...words(`breast breastkick fly kick backkick wallkick side flykick lunge scissor medfree mednofly mednobr
    medley medley2 strokes`),
];
const NOT_LEGS = words("pull back mednoleg headup break sprint longpass dribble");

const CELLS: [InjuryArea, PoolPartId[], PoolPartId[]][] = [
  ["shoulder", SHOULDER, NOT_SHOULDER],
  ["arm", SHOULDER, NOT_SHOULDER],
  ["back", BACK, NOT_BACK],
  ["hip", LEGS, NOT_LEGS],
  ["knee", LEGS, NOT_LEGS],
  ["ankle", LEGS, NOT_LEGS],
];

describe("PARTS", () => {
  it("has 57 parts, each with a name, a text and a main muscle", () => {
    expect(ALL).toHaveLength(57);
    for (const id of ALL) {
      expect(PARTS[id].id).toBe(id);
      expect(PARTS[id].usual.part).toBe(id);
      expect(PARTS[id].name).not.toBe("");
      expect(PARTS[id].how).not.toBe("");
      expect(PARTS[id].main.length).toBeGreaterThan(0);
    }
  });
});

describe("loadsArea", () => {
  it.each(CELLS)("knows what loads the %s and what doesn't", (area, loaded, not) => {
    expect(loaded.filter((part) => !loadsArea(part, area))).toEqual([]);
    expect(not.filter((part) => loadsArea(part, area))).toEqual([]);
  });

  it.each(["shoulder", "arm"] as const)("leaves out every arm stroke for a hurting %s", (area) => {
    expect(loadsArea("easy", area, undefined, true)).toBe(true);
    expect(loadsArea("steady", area, undefined, true)).toBe(true);
  });

  it("counts the main muscles for the chest and the lats", () => {
    expect(loadsArea("steady", "chest")).toBe(true);
    expect(loadsArea("kick", "chest")).toBe(false);
    expect(loadsArea("easy", "lats", ["lats"])).toBe(true);
  });
});

const usual = (id: PoolPartId) => PARTS[id].usual;

describe("fitToLevel", () => {
  it.each(LEVELS)("keeps the medley at 100 m and one length of each stroke at %i", (level) => {
    expect(fitToLevel(usual("medley"), level).meters).toBe(100);
    expect(fitToLevel(usual("strokes"), level)).toMatchObject({ repeats: 4, meters: 25 });
  });

  it("gives the short medley to a person who can't swim 400 m", () => {
    expect(fitToLevel(usual("medley2"), 25)).toMatchObject({ part: "medley", repeats: 1 });
    expect(fitToLevel(usual("medley2"), 200)).toMatchObject({ part: "medley", meters: 100 });
    expect(fitToLevel(usual("medley2"), 400)).toEqual(usual("medley2"));
  });

  it("shortens the repeats of steady freestyle", () => {
    expect(fitToLevel(usual("steady"), 400)).toMatchObject({ repeats: 6, meters: 100 });
    expect(fitToLevel(usual("steady"), 25).meters).toBeLessThanOrEqual(25);
  });
});

describe("poolMinutes", () => {
  it("weights the seconds of staying up as hard work", () => {
    const egg: PoolPart = { part: "egg", repeats: 6, seconds: 30, restSeconds: 30 };
    const minutes = poolMinutes([egg], 120);
    expect(minutes.quads).toBeCloseTo(3.6);
    expect(minutes.calves).toBeCloseTo(1.44);
  });

  it("takes the time of a distance from the pace", () => {
    const steady: PoolPart = { part: "steady", repeats: 6, meters: 100, restSeconds: 20 };
    const minutes = poolMinutes([steady], 120);
    expect(minutes.lats).toBeCloseTo(7.2);
    expect(minutes.triceps).toBeCloseTo(7.2);
  });
});
