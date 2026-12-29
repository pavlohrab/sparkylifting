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
    async empty(minutes: number, feel: Feel | null = "ok") {
      const started = await cardio.start({ empty: "tread" }, today());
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
    console.log(String(feel), rows);
    expect(rows.slice(0, 4)).toEqual(["10 10 12", "12 14 14", "16 16 18", "18 20 20"]);
    expect(rows[11]).toContain("39");
  });

  test("sometimes Too hard: it never grows right after one", async () => {
    const p = person();
    const feels = (i: number): Feel => (i % 5 === 4 ? "hard" : "ok");
    const mins: number[] = [];
    const rows = await weeks(p, 12, async (i) => (mins.push(await p.train(feels(i))), mins[i]!));
    console.log("hard", rows);
    for (let i = 1; i < mins.length; i++) {
      if (feels(i - 1) === "hard") expect(mins[i]!).toBeLessThanOrEqual(mins[i - 1]!);
    }
  });

  test("14 days off: not longer than before, and it comes back", async () => {
    const p = person();
    const mins: number[] = [];
    const rows = await weeks(p, 12, async (i) => {
      if (i === 12) p.later(12);
      mins.push(await p.train("ok"));
      return mins[i]!;
    });
    console.log("break", rows);
    expect(mins[12]!).toBeLessThanOrEqual(mins[11]!);
    expect(mins[13]!).toBeGreaterThanOrEqual(mins[11]!);
  });

  test("a pain in week 5: nothing longer while it hurts", async () => {
    const hurt: string[] = [];
    const p = person({ facts: async () => ({ hurt, marks: [] }) });
    const mins: number[] = [];
    const rows = await weeks(p, 12, async (i) => {
      if (i === 14) hurt.length = 0;
      const min = await p.train("ok", "tread", 1, i === 12 ? "knee" : undefined);
      if (i === 12) hurt.push("knee");
      mins.push(min);
      return min;
    });
    console.log("pain", rows);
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
      const rows = await weeks(p, 12, async () => {
        mins.push(await p.train("ok", m));
        return mins.at(-1)!;
      });
      console.log(m, rows);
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
