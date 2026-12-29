/** Kick like in breaststroke, holding a board. */
import { ALLOWED } from "../src/core/allowed";
import { poolKcal } from "../src/core/poolCalories";
import { intensityOf, loadsArea, PARTS } from "../src/core/poolParts";
import { insteadOf, lacking, publicForm } from "../src/core/poolPlace";
import { poolPartOf } from "../src/core/poolSession";
import { howOf, MOVES } from "../src/ui/pool/how";

const usual = () => ({ ...PARTS.breastkick.usual });

test("it is a part of its own, with a board", () => {
  expect(PARTS.breastkick.name).toBe("Breaststroke kick");
  expect(PARTS.breastkick.group).toBe(PARTS.kick.group);
  expect(PARTS.breastkick.main).toEqual(["quads", "adductors"]);
  expect(intensityOf(usual())).toBe(60);
  expect(poolPartOf("pool:breastkick")).toBe("breastkick");
  const day = { place: "alone" as const, noBall: false, corner: true };
  expect(lacking("breastkick", day)).toEqual(lacking("kick", day));
});

test.each(["shoulder", "arm", "knee", "hip", "ankle"] as const)(
  "it is not for a hurt %s",
  (area) => {
    expect(loadsArea("breastkick", area)).toBe(true);
  },
);

test("the legs open in the stage of breaststroke, and the board in the stage of kicking", () => {
  expect(loadsArea("breastkick", "knee", undefined, false, ["breastkick"])).toBe(false);
  expect(loadsArea("breastkick", "shoulder", undefined, false, ["front"])).toBe(false);
  const rows = (id: "breast" | "breastkick") =>
    ALLOWED.findIndex((row) => row.parts.includes(id) || row.legs.includes(id));
  expect(rows("breastkick")).toBe(rows("breast"));
});

test("a hurt shoulder gets the kick on the back, and so does a pool without boards", () => {
  expect(insteadOf("breastkick", ["board"])[0]).toBe("backkick");
});

test("its meters cost what breaststroke costs", () => {
  const swum = (part: "breast" | "breastkick") =>
    poolKcal([{ ...usual(), part, intensity: 70, done: 4 }], null, 70);
  expect(swum("breastkick")).toBe(swum("breast"));
});

test("alone it keeps its name", () => {
  expect(publicForm(usual(), 25, 400).name).toBe("Breaststroke kick");
});

test("the drawing has the legs of breaststroke and the arms on the board", () => {
  const { move, still } = howOf("breastkick", {});
  expect(move).toBe("breastkick");
  for (const t of [0, still, 0.62]) {
    const pose = MOVES.breastkick(t);
    expect(pose.board).toBe(true);
    expect([pose.l1, pose.l2]).toEqual([MOVES.breast(t).l1, MOVES.breast(t).l2]);
    expect(pose.a1).toEqual(MOVES.kick(t).a1);
  }
  // The still picture has the knees bent
  expect(MOVES.breastkick(still).l1[0]).toBeLessThan(150);
  expect(howOf("breastkick", { lowHands: true, alone: true }).move).toBe("breastkick");
});
