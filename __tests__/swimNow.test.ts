import type { Muscle } from "../src/catalog/types";
import { limitsOf, rowsNow, type Stage, type StageNow, type StageRow } from "../src/core/allowed";
import { type Body, type InjuryArea, NO_BODY, type Side } from "../src/core/body";
import { EGG_HANDS_LOW, PARTS } from "../src/core/poolParts";
import { NEEDS } from "../src/core/poolPlace";
import { affected, loadedBy } from "../src/core/poolSubstitute";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import {
  type Swimmer,
  swimNow,
  type SwimPlan,
  type SwimRow,
  swimTitle,
  swum,
} from "../src/core/swimNow";

const ALL = Object.keys(PARTS) as PoolPartId[];
const AREAS: InjuryArea[] = ["shoulder", "arm", "back", "hip", "knee", "ankle", "head", "other"];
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
const at = (area: InjuryArea | null, stage: Stage, more: Partial<StageNow> = {}): StageNow => ({
  area,
  side: null,
  stage,
  throwStep: 0,
  goodThrowDays: 0,
  slowly: false,
  ...more,
});
const swimmer = (body: Body = NO_BODY, comeback: StageNow | null = null): Swimmer => ({
  body,
  comeback,
  rows: rowsNow(comeback, [], body),
  level: 400,
  pace: 118,
  poolMeters: 25,
});
const comeback = (area: InjuryArea, stage: Stage, more: Partial<StageNow> = {}): Swimmer =>
  swimmer(bodyWith([[area, more.side ?? null]]), at(area, stage, more));
const healed = (area: InjuryArea, stage: Stage, more: Partial<StageNow> = {}): Swimmer => {
  const row: StageRow = {
    at: at(area, stage, more),
    healed: true,
    begun: true,
    onlyThrows: false,
    swum: false,
  };
  return { ...swimmer(), rows: [row] };
};
const usual = (part: PoolPartId): PoolPart => ({ ...PARTS[part].usual });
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
const idsOf = (rows: SwimRow[]) => rows.map(({ now }) => now?.part ?? null);
const one = (part: PoolPartId | PoolPart, state: Swimmer, more: Partial<SwimPlan> = {}): SwimRow =>
  swimNow(planOf([part], more), state)[0]!;

const SHOULDER = swimmer(bodyWith([["shoulder", "left"]]));

describe("an injury and a pain", () => {
  it("changes butterfly and breaststroke with a left shoulder and a knee that hurts", () => {
    const rows = swimNow(
      planOf(["fly", "breast"]),
      swimmer(bodyWith([["shoulder", "left"]], ["quads"])),
    );
    // Row 1 has easy, backkick and egg, and the knee takes the last two
    expect(rows[0]!.now).toEqual({ part: "easy", repeats: 3, meters: 25, restSeconds: 30 });
    // 75 m and 4 x 50 m are more than the 200 m of row 1
    expect(rows[1]!.now).toEqual({ part: "easy", repeats: 2, meters: 50, restSeconds: 20 });
    const why = "It loads your left shoulder and legs, so you do easy freestyle today.";
    const cut = `${why} Not more than 200 m while you are injured.`;
    expect(rows.map((row) => row.why)).toEqual([why, cut]);
    expect(rows[0]!.loads.map(({ area }) => area)).toEqual(["shoulder", "knee"]);
  });

  it.each<[Muscle, PoolPartId, PoolPart, string]>([
    [
      "chest",
      "steady",
      { part: "backkick", repeats: 8, meters: 25, restSeconds: 30 },
      "It loads your chest, so you do kick on your back today.",
    ],
    [
      "abs",
      "side",
      { part: "scull", repeats: 3, meters: 25, restSeconds: 20 },
      "It loads your abs, so you do sculling today.",
    ],
    [
      "lats",
      "easy",
      { part: "backkick", repeats: 6, meters: 25, restSeconds: 30 },
      "It loads your back, so you do kick on your back today.",
    ],
  ])("changes with a hurting %s the part %s", (muscle, part, now, why) => {
    const row = one(part, swimmer(bodyWith([], [muscle])));
    expect(row).toMatchObject({ now, why });
  });

  it("names both sides, and the side for a pain in the injured place", () => {
    const both = swimmer(
      bodyWith([
        ["shoulder", "left"],
        ["shoulder", "right"],
      ]),
    );
    expect(one("fly", both).why).toBe("It loads both shoulders, so you do easy freestyle today.");
    const sore = swimmer(bodyWith([["shoulder", "left"]], ["front-delts"]));
    expect(one("fly", sore).why).toMatch(/^It loads your left shoulder[,.]/);
  });

  it("doesn't change the plan", () => {
    const plan = planOf(ALL, { noBall: true, noCornerFrom: 5, asPlanned: [6] });
    const before = structuredClone(plan);
    swimNow(plan, SHOULDER);
    expect(plan).toEqual(before);
  });

  it("ends the reason with what a lunge and a medley without a stroke are", () => {
    const pain = swimmer(bodyWith([], ["front-delts"]));
    const jump = one("jump", pain);
    expect(jump.why).toBe(
      "It loads your shoulders, so you do lunges in the water today. This is leg work.",
    );
    const back = swimmer(bodyWith([], ["lower-back"]));
    expect(one("medley", back).why).toBe(
      "It loads your back, so you do medley without butterfly and backstroke today. It doesn’t count as a medley.",
    );
  });
});

describe("as planned", () => {
  /** The row after a yes to the question of this one. */
  const accepted = (row: SwimRow): Partial<SwimPlan> => ({ accepted: { 0: row.loads } });

  it("keeps butterfly with a shoulder that hurts after a yes, and not with an injury", () => {
    const pain = swimmer(bodyWith([], ["front-delts"]));
    const row = one("fly", pain);
    expect(row.now!.part).toBe("flykick");
    expect(row.ask).toBe("This loads your shoulders. Do it anyway?");
    expect(one("fly", pain, accepted(row))).toMatchObject({
      now: usual("fly"),
      why: "",
      ask: null,
    });
    expect(one("fly", SHOULDER, accepted(one("fly", SHOULDER))).now!.part).toBe("easy");
    expect(one("fly", SHOULDER).ask).toBeNull();
  });

  it("asks when only the injury closes the part", () => {
    // Row 3 has flykick, and the back opens its load in stage 4
    const back = comeback("back", 3);
    const row = one("flykick", back);
    expect(row.now!.part).not.toBe("flykick");
    expect(row.ask).toBe("This loads your back. Do it anyway?");
    expect(one("flykick", back, accepted(row))).toMatchObject({
      now: usual("flykick"),
      ask: null,
    });
    expect(one("fly", back).ask).toBeNull();
  });

  it("doesn't let an injury or a pain through with a yes for the pool", () => {
    const pool = { noBall: true, asPlanned: [0] };
    expect(one("dribble", swimmer(), pool).now!.part).toBe("dribble");
    const pain = one("dribble", swimmer(bodyWith([], ["front-delts"])), pool);
    expect(pain.now?.part).not.toBe("dribble");
    expect(pain.ask).toBe("This loads your shoulders. Do it anyway?");
    // Kicking on the back stays in row 1, so only the yes is missing
    const knee = one("backkick", swimmer(bodyWith([["knee", null]])), { asPlanned: [0] });
    expect(knee.now!.part).toBe("easy");
    expect(knee.ask).toBe("This loads your knee. Do it anyway?");
  });

  it("asks again for a load that came after the yes", () => {
    const state = (...hurting: Muscle[]) => swimmer(bodyWith([], hurting));
    const yes = accepted(one("fly", state("front-delts")));
    for (const later of [state("front-delts", "quads"), state("front-delts", "rotator-cuff")]) {
      const row = one("fly", later, yes);
      expect(row.now?.part).not.toBe("fly");
      expect(row.ask).toMatch(/^This loads your shoulders.*Do it anyway\?$/);
    }
    // Without the pain the yes changes nothing, and it is still there when the pain is back
    expect(one("fly", state(), yes)).toMatchObject({ now: usual("fly"), loads: [] });
    const left = { ...swimmer(bodyWith([["knee", "left"]])), rows: [] };
    const both = {
      ...left,
      body: bodyWith([
        ["knee", "left"],
        ["knee", "right"],
      ]),
    };
    expect(one("fly", both, accepted(one("fly", left))).ask).toBe(
      "This loads both knees. Do it anyway?",
    );
  });

  it("never sets aside a stage with a yes", () => {
    const yes = accepted(one("flykick", comeback("back", 3)));
    const row = one("flykick", comeback("back", 2), yes);
    expect(row).toMatchObject({ ask: null, why: "Not before stage 3." });
    expect(row.now?.part).not.toBe("flykick");
  });

  it("still needs the ball after a yes for the body", () => {
    const state = swimmer(bodyWith([], ["front-delts"]));
    const yes = accepted(one("dribble", state));
    const row = one("dribble", state, { ...yes, noBall: true });
    expect(row).toMatchObject({ ask: null, why: "There is no ball here." });
    expect(row.now?.part).not.toBe("dribble");
    expect(one("dribble", state, { ...yes, noBall: true, asPlanned: [0] }).now!.part).toBe(
      "dribble",
    );
  });

  it("never keeps a throw while an injury closes it", () => {
    // After the rows of a knee, a throw waits for nothing but the injured shoulder
    const state: Swimmer = { ...swimmer(bodyWith([["shoulder", "left"]])), rows: [] };
    expect(one("pass", state).ask).toBeNull();
    expect(one("pass", state, accepted(one("pass", state))).now!.part).not.toBe("pass");
    expect(one("fly", state).ask).toBe("This loads your left shoulder. Do it anyway?");
  });

  it("sets aside what changed today for the pool", () => {
    expect(idsOf(swimNow(planOf(["egg"], { noCornerFrom: 0 }), swimmer()))).toEqual(["wallkick"]);
    const kept = planOf(["egg"], { noCornerFrom: 0, asPlanned: [0] });
    expect(idsOf(swimNow(kept, swimmer()))).toEqual(["egg"]);
    expect(one("dribble", swimmer(), { noBall: true, asPlanned: [0] }).now!.part).toBe("dribble");
  });
});

describe("the stages", () => {
  it("has no jump, sprint or shot with a knee and a shoulder in stage 3", () => {
    const both = bodyWith([
      ["knee", null],
      ["shoulder", "left"],
    ]);
    const knee = at("knee", 3);
    const row = (now: StageNow): StageRow => ({
      at: now,
      healed: false,
      begun: true,
      onlyThrows: false,
      swum: false,
    });
    const state = { ...swimmer(both, knee), rows: [row(knee), row(at("shoulder", 3))] };
    const ids = idsOf(swimNow(planOf(ALL), state));
    for (const id of ["jump", "sprint", "shoot", "fly"]) expect(ids).not.toContain(id);
    expect(ids).toContain("egg");
  });

  it("says why a part isn't in the row", () => {
    const row = one("four", comeback("head", 3));
    expect(row.why).toBe("Not before stage 5. Not more than 450 m in stage 3.");
    expect(row.now).toEqual({ part: "steady", repeats: 4, meters: 100, restSeconds: 20 });
    expect(row.name).toBe("Steady freestyle");
    expect(row.how).toBe("Swim every repeat at your steady pace.");
  });

  it("never shows a part that is loaded or not in the row", () => {
    for (const area of AREAS) {
      for (const stage of [1, 2, 3, 4, 5] as Stage[]) {
        for (const pain of [[], ["front-delts"], ["quads"]] as Muscle[][]) {
          for (const day of [{}, { place: "alone" }, { noCornerFrom: 0, noBall: true }] as const) {
            const state = swimmer(bodyWith([[area, null]], pain), at(area, stage));
            const all = affected(state.body, state.comeback);
            const limits = limitsOf(state.rows);
            const bad = swum(swimNow(planOf(ALL, day), state)).filter(
              (now) => loadedBy(now.part, all).length > 0 || limits.late(now),
            );
            expect(bad).toEqual([]);
          }
        }
      }
    }
  });

  it("does a jump and a lunge with the hands low, and says it for the eggbeater", () => {
    const lunge = one("lunge", comeback("shoulder", 4));
    expect(lunge.how).toBe(`${PARTS.lunge.how} Keep your hands low.`);
    expect(one("jump", healed("shoulder", 5, { throwStep: 1 })).how).toBe(
      "Push up as high as you can. Keep your hands low.",
    );
    expect(one("egg", SHOULDER).how).toBe(
      `Stay upright with your shoulders out of the water. ${EGG_HANDS_LOW}`,
    );
    expect(one("egg", swimmer()).how).toBe(PARTS.egg.how);
    expect(one("lunge", swimmer(bodyWith([], ["front-delts"]))).how).toMatch(/hands low\.$/);
    const over = comeback("shoulder", 5, { throwStep: 5, goodThrowDays: 2 });
    expect(one("egg", over).how).toBe(PARTS.egg.how);
  });

  it("isn't flat out in stage 4", () => {
    expect(one("sprint", comeback("head", 4)).how).toBe(
      "Start from floating, not from the wall. Swim fast, but not as fast as you can.",
    );
  });

  it("does an easy throw of the ladder with the injury of the comeback, and not with a pain", () => {
    const step: PoolPart = { ...usual("easythrow"), repeats: 4, step: true };
    const arm = comeback("shoulder", 4, { throwStep: 2 });
    expect(one(step, arm).now).toEqual(step);
    expect(one(step, arm).how).toBe("Easy throws from 5 m, half your strength.");
    expect(one("easythrow", arm).now!.part).not.toBe("easythrow");
    expect(one(step, comeback("shoulder", 4)).now!.part).not.toBe("easythrow");
    const pain = swimmer(bodyWith([["shoulder", null]], ["side-delts"]), arm.comeback);
    const sore = one(step, pain);
    expect(sore.now?.part).not.toBe("easythrow");
    // The shoulder is injured too, so there is no yes to this throw
    expect(sore.ask).toBeNull();
    expect(one(step, pain, { accepted: { 0: sore.loads } }).now?.part).not.toBe("easythrow");
    // The mark opens nothing else
    expect(one({ ...usual("fly"), step: true }, arm).now!.part).not.toBe("fly");
  });

  it("never throws harder than the step that counts now", () => {
    const harder: PoolPart = { ...usual("easythrow"), repeats: 4, reps: 8, step: true };
    for (const state of [
      comeback("shoulder", 4, { throwStep: 1 }),
      healed("arm", 5, { throwStep: 1 }),
    ]) {
      const row = one(harder, state);
      expect(row.now).toMatchObject({ part: "easythrow", repeats: 3, reps: 8, step: true });
      expect(row.how).toBe("Easy throws from 3 to 4 m, half your strength.");
      expect(row.why).toBe("Your next throws are 3 × 8 easy throws, 3 to 4 m.");
    }
    expect(one(harder, comeback("shoulder", 4, { throwStep: 4 }))).toMatchObject({
      now: harder,
      why: "",
    });
  });

  it("gives the next throwing step for the first throw after a healed shoulder", () => {
    const rows = swimNow(planOf(["pass", "shoot"]), healed("shoulder", 5, { throwStep: 2 }));
    expect(rows[0]!.now).toEqual({
      part: "easythrow",
      repeats: 4,
      seconds: 45,
      reps: 10,
      restSeconds: 60,
      step: true,
    });
    expect(rows[0]!.how).toBe("Easy throws from 5 m, half your strength.");
    expect(rows[1]!.now!.part).toBe("egg");
    // Shots wait for the last stage
    const early = one("shoot", healed("shoulder", 4, { throwStep: 5 }));
    expect(early.now).toMatchObject({ part: "easythrow", repeats: 4, reps: 8, step: true });
    expect(early.how).toBe("Throws from 8 to 10 m, harder, but not your hardest.");
  });
});

describe("in the middle of a swim", () => {
  const plan = planOf(["easy", "kick", "fly", "pull"]);
  const before = swimNow(plan, swimmer());
  const done = { 0: { ...before[0]!, repeats: 1 }, 1: { ...before[1]!, repeats: 4 } };
  const running = { ...plan, done };

  it("changes only the open parts after a shoulder injury, and back", () => {
    const rows = swimNow(running, SHOULDER);
    // The finished 400 m are more than the 200 m of row 1
    expect(idsOf(rows)).toEqual(["easy", "kick", null, null]);
    expect(rows[0]).toMatchObject(before[0]!);
    expect(rows[1]!.now).toEqual({ ...usual("kick"), repeats: 4 });
    expect(idsOf(swimNow(running, swimmer()))).toEqual(["easy", "kick", "fly", "pull"]);
  });

  it("follows a lower stage", () => {
    const open = planOf(["four", "four"]);
    const first = { ...swimNow(open, comeback("head", 5))[0]!, repeats: 1 };
    expect(idsOf(swimNow({ ...open, done: { 0: first } }, comeback("head", 5)))).toEqual([
      "four",
      "four",
    ]);
    expect(idsOf(swimNow({ ...open, done: { 0: first } }, comeback("head", 4)))).toEqual([
      "four",
      "steady",
    ]);
  });

  it("joins nothing to a finished part", () => {
    const open = planOf(["egg", "egg"], { noCornerFrom: 0 });
    const first = { ...swimNow(open, swimmer())[0]!, repeats: 6 };
    const rows = swimNow({ ...open, done: { 0: first } }, swimmer());
    expect(rows[0]!.now).toEqual({ ...usual("wallkick"), repeats: 6 });
    expect(rows[1]).toMatchObject({ now: usual("wallkick"), joined: null });
  });
});

describe("the pool", () => {
  it("joins two parts that become the same one", () => {
    const rows = swimNow(planOf(["egg", "eggmove", "lunge"], { noCornerFrom: 0 }), swimmer());
    // 1.6 times the usual 6
    expect(rows[0]!.now).toEqual({ part: "wallkick", repeats: 10, seconds: 20, restSeconds: 30 });
    expect(rows[1]).toMatchObject({ now: null, joined: 0 });
    expect(rows[2]!.now!.part).toBe("sprint");
    expect(rows[0]!.why).toBe(
      "You stay in the lane today. The rest is left out, because 10 times is the most for one part.",
    );
  });

  it("gives no two cards of the same part without the corner", () => {
    const ids = swum(swimNow(planOf(ALL, { noCornerFrom: 0 }), swimmer())).map(({ part }) => part);
    const apart = ids.filter((id) => id !== "easy" && !id.startsWith("med"));
    expect(new Set(apart).size).toBe(apart.length);
    expect(ids.filter((id) => NEEDS[id].includes("deep"))).toEqual([]);
  });

  it("keeps the corner for the parts before", () => {
    const rows = swimNow(planOf(["egg", "eggfwd"], { noCornerFrom: 1 }), swimmer());
    expect(idsOf(rows)).toEqual(["egg", "wallkick"]);
  });

  it("leaves no part with a ball without one", () => {
    const rows = swimNow(planOf(ALL, { noBall: true }), swimmer());
    expect(swum(rows).filter(({ part }) => PARTS[part].ball)).toEqual([]);
    const throws = rows[ALL.indexOf("easythrow")]!;
    expect(throws).toMatchObject({ now: null, lacks: ["ball"], why: "Throws need a ball." });
    expect(one("dribble", swimmer(), { noBall: true }).why).toBe("There is no ball here.");
  });

  it("goes by seconds at the edge of a public pool, and never longer than the plan", () => {
    const now = one("eggmove", swimmer(), { place: "alone" });
    expect(now.now).toEqual({ part: "eggmove", repeats: 6, seconds: 30, restSeconds: 30 });
    expect(now.how).toMatch(/^Stay at the edge\. Move one meter to the side and back\./);
    // 5 x 20 s with a partner are 100 s
    expect(one("post", swimmer(), { place: "alone" }).now).toEqual({
      part: "eggfwd",
      repeats: 3,
      seconds: 30,
      restSeconds: 30,
    });
  });

  it("shows a part that is in no row in no stage", () => {
    const id = "madeup" as PoolPartId;
    PARTS[id] = { ...PARTS.easy, id, loads: [], main: [], usual: { ...usual("easy"), part: id } };
    NEEDS[id] = [];
    try {
      expect(one(id, swimmer()).now!.part).toBe(id);
      for (const stage of [1, 2, 3, 4, 5] as Stage[]) {
        const row = one(id, comeback("head", stage));
        expect(row.now?.part).not.toBe(id);
        expect(row.why).toBe("Not yet.");
      }
    } finally {
      delete (PARTS as Partial<typeof PARTS>)[id];
      delete (NEEDS as Partial<typeof NEEDS>)[id];
    }
  });
});

describe("an easy swim", () => {
  it("keeps only the easy parts", () => {
    const rows = swimNow(planOf(["easy", "fly", "backkick", "egg"], { easy: true }), swimmer());
    expect(idsOf(rows)).toEqual(["easy", null, "backkick", "egg"]);
    expect(rows[1]!.why).toBe("Only the easy parts today.");
  });

  it("gives a row with a reason for each part when nothing is left", () => {
    const all: Muscle[] = ["front-delts", "quads", "lats"];
    const rows = swimNow(planOf(["easy", "fly", "egg"]), swimmer(bodyWith([], all)));
    expect(idsOf(rows)).toEqual([null, null, null]);
    expect(rows.every(({ why }) => why !== "")).toBe(true);
    expect(swum(rows)).toEqual([]);
    expect(swimTitle(rows, "Swim A", swimmer())).toEqual({ title: "Swim A", small: null });
  });

  it("has its own title in stage 1", () => {
    const plan = planOf(["easy", "fly"]);
    const rows = swimNow(plan, SHOULDER);
    expect(swimTitle(rows, "Swim A", SHOULDER)).toEqual({ title: "Easy swim", small: "Swim A" });
    const third = comeback("shoulder", 3);
    expect(swimTitle(rows, "Swim A", third)).toEqual({ title: "Swim A", small: null });
    const well = swimNow(plan, swimmer());
    expect(swimTitle(well, "Swim A", swimmer())).toEqual({ title: "Swim A", small: null });
  });
});

it("is fast with all 56 parts", () => {
  const plan = planOf(ALL, { noCornerFrom: 0, noBall: true });
  const state = comeback("shoulder", 4);
  for (let i = 0; i < 20; i++) swimNow(plan, state);
  const times = Array.from({ length: 5 }, () => {
    const start = performance.now();
    swimNow(plan, state);
    return performance.now() - start;
  });
  // 20 ms is the goal. A busy machine gets more, and only the best call counts
  expect(Math.min(...times)).toBeLessThan(100);
});
