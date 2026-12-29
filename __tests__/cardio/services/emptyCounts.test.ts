/** An empty workout counts for what comes next, and what comes next says why. */
import { sessionById } from "../../../src/cardio/core";
import type { Feel, Machine } from "../../../src/cardio/core";
import { liveCardio } from "../../../src/cardio/services/live";
import { forRules } from "../../../src/cardio/services/record";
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
  async function save(uid: string, sec: number, feel: Feel | null, hurt?: string) {
    clock.now += sec * 1000;
    const done = await cardio.finish(uid, { feel, hurt });
    later(2);
    return done;
  }
  return {
    ...{ cardio, clock, today, later },
    async empty(m: Machine, minutes: number, feel: Feel | null = "ok", hurt?: string) {
      const started = await cardio.start({ empty: m }, today());
      if (started.state !== "started") throw new Error(started.state);
      return save(started.uid, minutes * 60, feel, hurt);
    },
    async train(m: Machine, feel: Feel | null = "ok", part = 1) {
      const started = await cardio.start({ machine: m }, today());
      if (started.state !== "started") throw new Error(started.state);
      const { notch, planned, session } = (await cardio.running())!.running;
      await save(started.uid, planned * part, feel);
      return { notch, id: session.id };
    },
    minutes: async (m: Machine) =>
      Math.round(sessionById((await cardio.suggest(today(), m)).first!).min),
    async offer(m?: Machine) {
      const offer = await cardio.today(today(), m);
      if (offer.state !== "offer") throw new Error(offer.state);
      return { min: offer.min, line: offer.line, why: offer.why };
    },
  };
}

describe("an empty workout and the next length", () => {
  test("next time is as long as was done, rounded down", async () => {
    const p = person();
    await p.empty("tread", 27);
    expect(await p.minutes("tread")).toBe(20);
    await p.empty("tread", 34);
    expect(await p.minutes("tread")).toBe(30);
  });

  test("a shorter one, one under 10 minutes and one that was too hard change nothing", async () => {
    const p = person();
    await p.empty("bike", 22);
    await p.empty("bike", 12);
    await p.empty("bike", 40, "hard");
    await p.empty("row", 9);
    expect([await p.minutes("bike"), await p.minutes("row")]).toEqual([20, 10]);
    expect((await p.cardio.suggest(p.today(), "row")).first).toBe("row-r1");
  });

  test("a corrected time counts, and not the clock", async () => {
    const p = person();
    const done = await p.empty("bike", 34);
    if (done.state !== "saved") throw new Error(done.state);
    await p.cardio.setMinutes(done.entry.uid, 21);
    expect(await p.minutes("bike")).toBe(20);
    const corrected = { ...done.entry, done: 660 };
    expect(forRules([corrected])).toMatchObject([{ machine: "bike", done: 660, planned: 660 }]);
  });

  test("each machine of it counts with its own minutes", async () => {
    const p = person();
    await p.cardio.start({ empty: "bike" }, p.today());
    p.clock.now += 21 * 60_000;
    await p.cardio.addPart("ellip", null);
    await p.cardio.nextPart();
    p.clock.now += 11 * 60_000;
    await p.cardio.finish((await p.cardio.running())!.running.uid, { feel: "ok" });
    p.later(2);
    expect([await p.minutes("bike"), await p.minutes("ellip")]).toEqual([20, 10]);
  });

  test("a short one after a long break doesn't bring the old length back", async () => {
    const p = person();
    await p.empty("bike", 30);
    p.later(70);
    await p.empty("bike", 10);
    expect(await p.minutes("bike")).toBe(10);
  });

  test("one with a pain gives no length", async () => {
    const p = person();
    await p.empty("bike", 30, "ok", "shoulder");
    expect(await p.minutes("bike")).toBe(10);
  });

  test("a pain keeps the length from before it", async () => {
    const hurt: string[] = [];
    const p = person({ facts: async () => ({ hurt }) });
    await p.train("tread");
    await p.empty("tread", 30);
    expect((await p.offer("tread")).min).toBe(30);
    hurt.push("knee");
    expect((await p.offer("tread")).min).toBe(10);
  });

  test("it moves no level of a machine", async () => {
    const p = person();
    await p.cardio.setLevels({ knob: false, bikeS: 5 });
    await p.train("bike", "easy");
    await p.empty("bike", 20, "easy");
    await p.empty("bike", 20, "hard");
    expect((await p.cardio.you()).me.bikeS).toBe(5);
  });
});

describe("an empty workout and the plan", () => {
  test("it is no break for the plan", async () => {
    const p = person();
    await p.cardio.follow("bike-1");
    for (let i = 0; i < 4; i++) await p.train("bike");
    const before = await p.cardio.plan(p.today());
    for (let i = 0; i < 12; i++) await p.empty("bike", 20);
    expect(await p.cardio.plan(p.today())).toEqual(before);
    expect(await p.offer("bike")).toMatchObject({ line: "", why: "" });
  });

  test("but after a break it doesn't bring the old week back", async () => {
    const p = person();
    await p.cardio.follow("bike-1");
    for (let i = 0; i < 10; i++) await p.train("bike");
    expect((await p.cardio.plan(p.today()))!.week).toBeGreaterThan(3);
    p.later(60);
    await p.empty("bike", 10);
    expect((await p.cardio.plan(p.today()))!.week).toBe(1);
  });

  test("after a pain the way back stays as it was", async () => {
    const p = person();
    const once = async () => {
      const { cardio, clock, today, later } = p;
      await cardio.setLength("bike", 30);
      const started = await cardio.start({ machine: "bike" }, today());
      if (started.state !== "started") throw new Error(started.state);
      clock.now += 1800_000;
      await cardio.finish(started.uid, { feel: "ok", hurt: "other" });
      later(8);
    };
    await p.train("bike");
    await once();
    const before = (await p.offer("bike")).min;
    await p.empty("bike", 12);
    await p.empty("bike", 12);
    expect((await p.offer("bike")).min).toBe(before);
  });

  test("it is the cardio of today, as a planned one is", async () => {
    const p = person();
    await p.empty("bike", 20);
    p.later(-2);
    expect(await p.cardio.today(p.today())).toEqual({ state: "done" });
  });
});

describe("the reason of what comes next", () => {
  test("longer after Too easy twice", async () => {
    const p = person();
    await p.train("tread", "easy");
    expect((await p.offer("tread")).why).toBe("");
    await p.train("tread", "easy");
    expect(await p.offer("tread")).toEqual({
      ...{ min: 20, line: "", why: "Longer, because it was too easy twice." },
    });
  });

  test("a length that somebody tapped has no reason", async () => {
    const p = person();
    await p.train("tread", "easy");
    await p.train("tread", "easy");
    await p.cardio.setLength("tread", 30);
    expect(await p.offer("tread")).toMatchObject({ min: 30, why: "" });
  });

  test("lighter after Too hard, and shorter after it twice", async () => {
    const p = person();
    await p.cardio.setLength("tread", 30);
    await p.train("tread", "hard");
    expect(await p.offer("tread")).toMatchObject({
      ...{ min: 30, why: "That was too hard, so it gets a little lighter." },
    });
    expect((await p.train("tread", "hard")).notch).toBe(-1);
    expect(await p.offer("tread")).toMatchObject({
      ...{ min: 20, why: "It was too hard twice, so it gets shorter." },
    });
  });

  test("a bike with a knob can't get lighter, so nothing is said", async () => {
    const p = person();
    await p.cardio.setLength("bike", 20);
    await p.train("bike", "hard");
    expect(await p.offer("bike")).toMatchObject({ min: 20, why: "" });
  });

  test("a plan says why a workout comes again and why a week does", async () => {
    const p = person();
    await p.cardio.follow("walk");
    for (let i = 0; i < 3; i++) await p.train("tread");
    await p.train("tread", "ok", 0.5);
    expect((await p.offer("tread")).why).toBe("You stopped early, so repeat it.");
    await p.train("tread", "hard");
    expect((await p.offer("tread")).why).toBe("That was too hard, so it gets a little lighter.");
    await p.train("tread", "hard");
    expect((await p.offer("tread")).why).toBe("It was too hard twice, so we go one week back.");
  });

  test("a week lower after a break says so, and week 1 says nothing", async () => {
    const p = person();
    await p.cardio.follow("walk");
    await p.train("tread");
    p.later(10);
    expect((await p.offer("tread")).why).toBe("");
    for (let i = 0; i < 3; i++) await p.train("tread");
    p.later(10);
    expect((await p.offer("tread")).why).toBe("Lighter, because your last time was 12 days ago.");
  });
});
