/** Kick like in breaststroke, holding a board. */
import { ALLOWED, rowsNow } from "../src/core/allowed";
import { dayBefore, NO_BODY } from "../src/core/body";
import { poolKcal } from "../src/core/poolCalories";
import { intensityOf, loadsArea, PARTS } from "../src/core/poolParts";
import { insteadOf, lacking, publicForm } from "../src/core/poolPlace";
import { poolPartOf } from "../src/core/poolSession";
import { swimNow } from "../src/core/swimNow";
import { howOf, MOVES } from "../src/ui/pool/how";

const LEGS: string[] = ["knee", "hip", "ankle"];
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

test.each(["knee", "hip", "ankle", "shoulder", "arm", "back"] as const)(
  "with an injury of the %s it is never open where the legs of breaststroke are closed",
  (area) => {
    const injury = { id: "i", area, side: "left" as const, cleared: null };
    for (let ago = 0; ago < 200; ago += 5) {
      const from = {
        day: dayBefore("2026-12-29", ago),
        at: `${dayBefore("2026-12-29", ago)}T08:00:00.000Z`,
      };
      const body = { ...NO_BODY, injuries: [{ ...injury, from, to: null }] };
      const isOpen = (part: "breast" | "breastkick") => {
        const plan = {
          parts: [{ ...PARTS[part].usual }],
          place: "team" as const,
          noBall: false,
          easy: false,
        };
        const more = { noCornerFrom: null, asPlanned: [], accepted: {}, done: {} };
        const state = { body, comeback: null, rows: rowsNow(null, [], body), level: 400 as const };
        const [row] = swimNow({ ...plan, ...more }, { ...state, pace: 120, poolMeters: 25 });
        return row!.now?.part === part;
      };
      if (LEGS.includes(area)) expect(isOpen("breastkick")).toBe(isOpen("breast"));
      else if (area !== "back") expect(isOpen("breastkick")).toBe(false);
    }
  },
);

test("a groin that hurts closes it, as it closes breaststroke", () => {
  const from = { day: "2026-12-29", at: "2026-12-29T08:00:00.000Z" };
  const marks = [{ id: "m", muscle: "adductors" as const, kind: "hurt" as const, from, to: null }];
  const body = { ...NO_BODY, marks };
  for (const part of ["breast", "breastkick"] as const) {
    const plan = {
      parts: [{ ...PARTS[part].usual }],
      place: "team" as const,
      noBall: false,
      easy: false,
    };
    const more = { noCornerFrom: null, asPlanned: [], accepted: {}, done: {} };
    const state = { body, comeback: null, rows: rowsNow(null, [], body), level: 400 as const };
    const [row] = swimNow({ ...plan, ...more }, { ...state, pace: 120, poolMeters: 25 });
    expect(row!.now?.part).not.toBe(part);
  }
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
