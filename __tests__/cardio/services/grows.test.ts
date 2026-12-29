/** Without a plan a finished workout that felt right lets the next one grow by the ladder. */
import type { Feel, Machine } from "../../../src/cardio/core";
import { liveCardio } from "../../../src/cardio/services/live";
import { cardioStore } from "../../../src/cardio/services/store";
import type { CardioDeps } from "../../../src/cardio/services/types";
import { mockStore } from "../../../src/services/store/mockStore";

function person(deps: CardioDeps = {}) {
  const clock = { now: Date.UTC(2026, 0, 5, 10) };
  let n = 0;
  const cardio = liveCardio(cardioStore(mockStore()), {
    now: () => clock.now,
    newId: () => `c${++n}`,
    ...deps,
  });
  const today = () => new Date(clock.now).toISOString().slice(0, 10);
  const later = (days: number) => (clock.now += days * 86_400_000);
  async function offer(m: Machine = "tread") {
    const got = await cardio.today(today(), m);
    if (got.state !== "offer") throw new Error(got.state);
    return { min: Math.round(got.min), why: got.why };
  }
  async function finish(uid: string, sec: number, feel: Feel | null, hurt?: string) {
    clock.now += sec * 1000;
    await cardio.finish(uid, { feel, hurt });
  }
  return {
    ...{ cardio, clock, today, later, offer },
    async train(feel: Feel | null = "ok", m: Machine = "tread", part = 1, hurt?: string) {
      const before = await offer(m);
      // What the page of the machine starts by its name is never locked
      const { first } = await cardio.suggest(today(), m);
      expect(await cardio.locked(today(), first ? [first] : [])).toEqual([]);
      const started = await cardio.start({ machine: m }, today());
      if (started.state !== "started") throw new Error(started.state);
      const { planned } = (await cardio.running())!.running;
      await finish(started.uid, planned * part, feel, hurt);
      return before.min;
    },
    async empty(minutes: number, feel: Feel | null = "ok", m: Machine = "tread") {
      const started = await cardio.start({ empty: m }, today());
      if (started.state !== "started") throw new Error(started.state);
      await finish(started.uid, minutes * 60, feel);
    },
  };
}

type Person = ReturnType<typeof person>;
const DAYS = [2, 2, 3];
/** Three walks a week. */
async function weeks(p: Person, n: number, walk: (i: number) => Promise<number>) {
  const out: number[] = [];
  for (let i = 0; i < n * 3; i++) {
    out.push(await walk(i));
    p.later(DAYS[i % 3]!);
  }
  return Array.from({ length: n }, (_, w) => out.slice(w * 3, w * 3 + 3).join(" "));
}

describe("twelve weeks of walking without a plan", () => {
  test.each(["ok", null] as const)("feel %s: 20 minutes in 4 weeks, 39 in 12", async (feel) => {
    const p = person();
    const rows = await weeks(p, 12, () => p.train(feel));
    expect(rows.slice(0, 4)).toEqual(["10 10 12", "12 14 14", "16 16 18", "18 20 20"]);
    expect(rows[11]).toContain("39");
  });

  test("sometimes Too hard: it never grows right after one", async () => {
    const p = person();
    const feels = (i: number): Feel => (i % 5 === 4 ? "hard" : "ok");
    const mins: number[] = [];
    await weeks(p, 12, async (i) => (mins.push(await p.train(feels(i))), mins[i]!));
    for (let i = 1; i < mins.length; i++) {
      if (feels(i - 1) === "hard") expect(mins[i]!).toBeLessThanOrEqual(mins[i - 1]!);
    }
  });

  test("14 days off: not longer than before, and it comes back", async () => {
    const p = person();
    const mins: number[] = [];
    await weeks(p, 12, async (i) => {
      if (i === 12) p.later(12);
      mins.push(await p.train("ok"));
      return mins[i]!;
    });
    expect(mins[12]!).toBeLessThanOrEqual(mins[11]!);
    expect(mins[13]!).toBeGreaterThanOrEqual(mins[11]!);
  });

  test("a pain in week 5: nothing longer while it hurts", async () => {
    const hurt: string[] = [];
    const p = person({ facts: async () => ({ hurt, marks: [] }) });
    const mins: number[] = [];
    await weeks(p, 12, async (i) => {
      if (i === 14) hurt.length = 0;
      const min = await p.train("ok", "tread", 1, i === 12 ? "knee" : undefined);
      if (i === 12) hurt.push("knee");
      mins.push(min);
      return min;
    });
    for (const i of [13, 14, 15]) expect(mins[i]!).toBeLessThanOrEqual(mins[12]!);
    expect(mins[35]!).toBeGreaterThan(mins[12]!);
  });
});

describe("what grows and what doesn't", () => {
  test("it says why, once it is longer", async () => {
    const p = person();
    await p.train();
    p.later(2);
    expect((await p.offer()).why).toBe("");
    await p.train();
    p.later(2);
    expect(await p.offer()).toEqual({
      min: 12,
      why: "You finished everything, so it gets 2 minutes longer.",
    });
  });

  test("a tapped length wins, and a shorter one that was tapped stays", async () => {
    const p = person();
    for (let i = 0; i < 12; i++) {
      await p.train();
      p.later(2);
    }
    await p.cardio.setLength("tread", 30);
    expect((await p.offer()).min).toBe(30);
    await p.cardio.setLength("tread", 10);
    await p.train("hard");
    p.later(2);
    expect((await p.offer()).min).toBe(10);
  });

  test("a stop never lets it grow", async () => {
    const p = person();
    for (let i = 0; i < 8; i++) {
      await p.train("ok", "tread", i % 2 ? 0.5 : 1);
      p.later(2);
    }
    expect((await p.offer()).min).toBe(10);
  });

  test("a hard one that was picked, longer than 30, gives no more than 30", async () => {
    const p = person();
    const started = await p.cardio.start({ id: "tread-steady45" }, p.today());
    if (started.state !== "started") throw new Error(started.state);
    p.clock.now += 45 * 60_000;
    await p.cardio.finish(started.uid, { feel: "hard" });
    p.later(2);
    expect((await p.offer()).min).toBeLessThanOrEqual(30);
  });

  test("an empty workout counts as before, and gives no second step that day", async () => {
    const p = person();
    await p.empty(27);
    p.later(2);
    expect((await p.offer()).min).toBe(26);
    await p.empty(35);
    await p.train("easy");
    p.later(2);
    expect((await p.offer()).min).toBe(30);
  });

  test.each(["bike", "ellip", "row", "climb"] as const)(
    "%s: twelve weeks start every time and never shrink",
    async (m) => {
      const p = person();
      const mins: number[] = [];
      await weeks(p, 12, async () => {
        mins.push(await p.train("ok", m));
        return mins.at(-1)!;
      });
      expect(mins).toEqual([...mins].sort((a, b) => a - b));
    },
  );

  test("the other machines grow by their own ladder", async () => {
    const p = person();
    for (const m of ["bike", "ellip", "row", "climb"] as const) {
      for (let i = 0; i < 2; i++) {
        await p.train("ok", m);
        p.later(2);
      }
      expect([m, (await p.offer(m)).min > 10]).toEqual([m, true]);
    }
  });
});

describe("nothing jumps", () => {
  /** Finished workouts, two days apart. */
  async function go(p: Person, n: number, m: Machine = "tread") {
    for (let i = 0; i < n; i++) {
      await p.train("ok", m);
      p.later(2);
    }
  }

  test("half, three quarters and all of it after a pain, and only then longer", async () => {
    const hurt: string[] = [];
    const p = person({ facts: async () => ({ hurt, marks: [] }) });
    await go(p, 9);
    expect(await p.train("ok", "tread", 1, "knee")).toBe(18);
    hurt.push("knee");
    p.later(2);
    expect((await p.offer()).min).toBe(18);
    hurt.length = 0;
    const mins: number[] = [];
    for (let i = 0; i < 4; i++) {
      mins.push(await p.train());
      p.later(2);
    }
    expect(mins).toEqual([9, 14, 18, 18]);
    expect((await p.offer()).why).toBe("You finished everything, so it gets 2 minutes longer.");
  });

  test("while it hurts it is not longer than the one that hurt", async () => {
    const hurt: string[] = [];
    const p = person({ facts: async () => ({ hurt, marks: [] }) });
    await go(p, 9);
    await p.train("ok", "tread", 1, "knee");
    p.later(2);
    expect(await p.train("ok", "tread", 1, "knee")).toBe(9);
    hurt.push("knee");
    p.later(2);
    expect((await p.offer()).min).toBe(9);
  });

  test("still hurting after five weeks off, it is as short as after any break", async () => {
    const hurt: string[] = [];
    const p = person({ facts: async () => ({ hurt, marks: [] }) });
    await go(p, 9);
    await p.train("ok", "tread", 1, "knee");
    hurt.push("knee");
    p.later(35);
    expect((await p.offer()).min).toBe(10);
  });

  test("the short ones of the way back give no step, also at 10 minutes", async () => {
    const p = person({ facts: async () => ({ hurt: [], marks: [] }) });
    await p.train("ok", "tread", 1, "knee");
    p.later(2);
    const mins: number[] = [];
    for (let i = 0; i < 4; i++) {
      mins.push(await p.train());
      p.later(2);
    }
    expect(mins).toEqual([5, 8, 10, 10]);
  });

  test("the walk in place of a hurting rower is not longer than the row", async () => {
    const hurt: string[] = [];
    const p = person({ facts: async () => ({ hurt, marks: [] }) });
    await go(p, 5, "row");
    hurt.push("back");
    const got = await p.cardio.today(p.today(), "row");
    expect(got).toMatchObject({ state: "offer", min: 12, session: { machine: "tread" } });
  });

  test("two weeks off: the last minutes again. Five weeks: 60% and on from there", async () => {
    const p = person();
    await go(p, 13);
    p.later(12);
    expect((await p.offer()).min).toBe(20);
    const q = person();
    await go(q, 12);
    q.later(33);
    const mins: number[] = [];
    for (let i = 0; i < 3; i++) {
      mins.push(await q.train());
      q.later(2);
    }
    expect(mins).toEqual([12, 12, 14]);
  });

  test("one shorter workout is for that day, the second one is the new length", async () => {
    const p = person();
    await go(p, 9);
    await p.cardio.setLength("tread", 10);
    await go(p, 1);
    expect(await p.offer()).toEqual({ min: 18, why: "" });
    await p.cardio.setLength("tread", 10);
    await go(p, 1);
    expect((await p.offer()).min).toBe(10);
  });

  test("Too hard is heard at every length, also at 20 minutes", async () => {
    const p = person();
    await go(p, 13);
    await p.cardio.setLength("tread", 20);
    await p.train("hard");
    p.later(2);
    expect(await p.offer()).toEqual({
      ...{ min: 20, why: "That was too hard, so it gets a little lighter." },
    });
  });

  test("a new step that was too hard doesn't say that it gets longer", async () => {
    const p = person();
    await go(p, 4);
    expect(await p.train("hard")).toBe(14);
    p.later(2);
    expect(await p.offer()).toEqual({
      ...{ min: 14, why: "That was too hard, so it gets a little lighter." },
    });
  });

  test("Too easy after Just right doesn't stop the step", async () => {
    const p = person();
    await p.train("ok");
    p.later(2);
    await p.train("easy");
    p.later(2);
    expect((await p.offer()).min).toBe(12);
  });

  test("a day gives one step at most", async () => {
    const p = person();
    for (let i = 0; i < 4; i++) await p.train("easy");
    expect((await p.offer()).min).toBe(10);
    p.later(1);
    for (let i = 0; i < 4; i++) await p.train("easy");
    expect((await p.offer()).min).toBe(20);
  });

  test("a longer walk stays an easy one, and a ride grows by small steps", async () => {
    const p = person();
    await p.cardio.setLength("tread", 20);
    await p.train();
    p.later(8);
    await p.train();
    p.later(2);
    const walk = await p.cardio.today(p.today(), "tread");
    if (walk.state !== "offer") throw new Error(walk.state);
    expect(walk.min).toBe(22);
    expect(Math.max(...walk.session.steps.map((s) => s.effort))).toBe(2);
    await p.cardio.setLength("bike", 20);
    await p.train("ok", "bike");
    p.later(8);
    await p.train("ok", "bike");
    p.later(2);
    expect((await p.offer("bike")).min).toBe(22);
  });

  test("a rower ends at 42 minutes", async () => {
    const p = person();
    for (let i = 0; i < 70; i++) {
      await p.train("ok", "row");
      p.later(3);
    }
    expect(await p.offer("row")).toEqual({ min: 42, why: "" });
  });

  test("empty workouts count as planned ones do, and a wrong time stays harmless", async () => {
    const p = person();
    await p.empty(20);
    p.later(8);
    await p.empty(20);
    p.later(2);
    expect((await p.offer()).min).toBe(22);
    await p.empty(300);
    p.later(2);
    expect(await p.offer()).toEqual({ min: 30, why: "" });
  });

  test("the suggested length comes back after a tap", async () => {
    const p = person();
    await go(p, 2);
    const own = await p.offer();
    await p.cardio.setLength("tread", 30);
    expect((await p.cardio.suggest(p.today(), "tread")).length).toBe(12);
    await p.cardio.setLength("tread", null);
    expect(await p.offer()).toEqual(own);
  });
});
