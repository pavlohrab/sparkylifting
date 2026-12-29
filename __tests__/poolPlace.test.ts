import {
  insteadOf,
  lacking,
  NEEDS,
  publicForm,
  type Need,
  type Place,
} from "../src/core/poolPlace";
import { PARTS, type SwimLevel } from "../src/core/poolParts";
import type { PoolPartId } from "../src/core/poolTypes";

const ALL = Object.keys(PARTS) as PoolPartId[];
const day = (place: Place, noBall = false, corner = true) => ({ place, noBall, corner });
const form = (id: PoolPartId, pool = 25, level: SwimLevel = 100) =>
  publicForm(PARTS[id].usual, pool, level);

describe("lacking", () => {
  it("lacks the board, the ball and the partner in a public pool", () => {
    expect(lacking("kick", day("alone"))).toEqual(["board"]);
    expect(lacking("dribble", day("alone"))).toEqual(["ball"]);
    expect(lacking("press", day("alone"))).toEqual(["partner"]);
  });

  it("lacks nothing at a team training, and only the ball without one", () => {
    expect(ALL.filter((id) => lacking(id, day("team")).length)).toEqual([]);
    for (const id of ALL) {
      const ball: Need[] = NEEDS[id].includes("ball") ? ["ball"] : [];
      expect(lacking(id, day("team", true))).toEqual(ball);
    }
  });

  it("lacks deep water without the corner", () => {
    expect(lacking("egg", day("alone", false, false))).toEqual(["deep"]);
    expect(lacking("jump", day("alone", false, false))).toEqual(["deep"]);
  });
});

describe("publicForm", () => {
  it("swims a sprint as one whole length", () => {
    const sprint = form("sprint");
    expect(sprint.part.meters).toBe(25);
    expect(sprint.how).toContain("Wait for a gap.");
  });

  it("says how to end the lengths that could hit somebody", () => {
    for (const id of ["repeat", "break"] as const) {
      expect(form(id).how).toContain("Slow down for the last 5 m.");
    }
    expect(form("turn").how).toContain("Sit up for 3 seconds");
    for (const id of ["backkick", "backpolo"] as const) {
      expect(form(id).how).toContain("Roll onto your front before the wall.");
    }
  });

  it("keeps the deep parts and the jumps at the edge", () => {
    for (const id of ALL.filter((part) => NEEDS[part].includes("deep"))) {
      expect(form(id).how).toContain("Deep end, within reach of the edge. Hold it to rest.");
    }
    for (const id of ["jump", "lunge"] as const) {
      expect(form(id).how).toContain("An arm’s length from the wall.");
    }
  });

  it.each(["eggmove", "eggfwd"] as const)("holds %s at least 4 times 20 s", (id) => {
    for (const level of [100, 200, 400] as const) {
      const { part } = publicForm({ ...PARTS[id].usual, repeats: 2 }, 25, level);
      expect(part.repeats).toBeGreaterThanOrEqual(4);
      expect(part.seconds).toBeGreaterThanOrEqual(20);
      expect(part.meters).toBeUndefined();
    }
  });

  it("swims a form of 25 m as one length of a 50 m pool, with the fast part first", () => {
    const sprint = form("sprint", 50);
    expect(sprint.part.meters).toBe(50);
    expect(sprint.how).toMatch(/Sprint to about 15 m, then swim slowly/);
  });

  it("names the parts that have no buoy and no goal", () => {
    expect(form("pull").name).toBe("Arms only");
    expect(form("kside").name).toBe("Side steps");
  });

  it('never says "alone"', () => {
    const texts = ALL.flatMap((id) => [form(id).name, form(id).how]);
    expect(texts.filter((text) => /\balone\b/i.test(text))).toEqual([]);
  });
});

describe("insteadOf", () => {
  const LACKS: Need[][] = [["deep"], ["ball"], ["partner"], ["board"], ["room"], ["ball", "deep"]];

  it("has a row of needs for every part", () => {
    expect(Object.keys(NEEDS).sort()).toEqual([...ALL].sort());
  });

  it("gives only parts for the lane for a part that is done there", () => {
    for (const id of ALL.filter((part) => !NEEDS[part].includes("deep"))) {
      for (const lacks of LACKS) {
        expect(insteadOf(id, lacks).filter((other) => NEEDS[other].includes("deep"))).toEqual([]);
      }
    }
  });

  it("tries lunges for a shot and kicking at the wall for the eggbeater", () => {
    expect(insteadOf("shoot", ["ball"])[0]).toBe("lunge");
    expect(insteadOf("egg", ["deep"])[0]).toBe("wallkick");
  });
});
