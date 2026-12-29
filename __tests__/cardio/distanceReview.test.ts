/** What must not open a distance plan, and what must not make a run longer. */
import { door, fit, leadsTo, logSteps, next, PROGRAMS, sessionById } from "../../src/cardio/core";
import type { CardioEntry, Entry, Machine } from "../../src/cardio/core";
import { liveCardio } from "../../src/cardio/services/live";
import { cardioStore } from "../../src/cardio/services/store";
import type { DayFacts } from "../../src/cardio/services/types";
import { mockStore } from "../../src/services/store/mockStore";

type Part = { sec: number; machine?: Machine; run?: boolean; speed?: number; effort?: number };
const entry = (day: number, steps: Part[], more: Partial<CardioEntry> = {}): CardioEntry => {
  const done = steps.reduce((a, s) => a + s.sec, 0);
  return {
    id: "free",
    machine: "run",
    day,
    planned: done,
    done,
    steps: steps.map((s) => ({ effort: 2, run: true, ...s })),
    feel: "ok",
    free: true,
    ...more,
  };
};
const ran = (day: number, km: number, more: Partial<CardioEntry> = {}, v = 7) =>
  entry(day, [{ sec: Math.round((km / v) * 3600), speed: v }], { km, ...more });
const facts = (log: Entry[], today = 100) => ({ log, today, pace: 7, me: {} });
const habit = (far: number, weeks = 4, today = 100, v = 7) =>
  Array.from({ length: weeks * 3 }, (_, i) => {
    const n = weeks * 3 - 1 - i;
    return ran(today - 1 - Math.floor(n / 3) * 7 - (n % 3) * 2, n % 3 ? far * 0.7 : far, {}, v);
  });
const kmOf = (id: string, log: Entry[], more = {}) => {
  const out = fit(sessionById(id), { ...facts(log), ...more });
  if (out.closed) return 0;
  return logSteps(out.session, out.me).reduce((a, x) => a + (x.speed! * x.sec) / 3600, 0);
};
const isOpen = (id: string, log: Entry[], more = {}) => door(id, { ...facts(log), ...more })!.ok;

test("only running opens a door: no bike beside a minute of running, and no walk", () => {
  const ride = entry(98, [
    { sec: 3600, machine: "bike", run: false },
    { sec: 300, machine: "run" },
  ]);
  const walk = entry(98, [{ sec: 5400, machine: "run", run: false, speed: 5 }], { km: 7.5 });
  expect(isOpen("run-10", [ride])).toBe(false);
  expect(isOpen("run-10", [walk])).toBe(false);
  expect(isOpen("run-10", [entry(98, [{ sec: 3200, machine: "run" }])])).toBe(true);
});

test("a corrected time counts, not what the clock had", () => {
  const long = entry(98, [{ sec: 4 * 3600, machine: "run" }], { done: 1200, planned: 1200 });
  expect(isOpen("run-10", [long])).toBe(false);
});

test("a distance that nobody can run in that time is a slip of the finger", () => {
  expect(isOpen("run-10", [ran(98, 3, { km: 30 })])).toBe(false);
});

test("the easy pace comes from easy runs, not from the ones with hard parts", () => {
  const easy = habit(16, 10).concat(ran(70, 21.1));
  const hard = Array.from({ length: 40 }, (_, i) =>
    entry(60 + i, [{ sec: 1800, effort: 4, speed: 9 }], { km: 4.5, free: undefined, id: "x" }),
  );
  expect(isOpen("run-42", [...easy, ...hard])).toBe(false);
});

test("the door says the one thing that is missing", () => {
  const line = (id: string, log: Entry[], more = {}) => door(id, { ...facts(log), ...more })!.line;
  expect(line("run-21", habit(9))).toBe("You need a run of 10 km in the last 30 days.");
  expect(line("run-21", [ran(98, 11)])).toBe("You need six runs in the last 14 days.");
  const half = ran(70, 21.1, {}, 8);
  const ready = [...habit(16, 10, 100, 8), half];
  expect(line("run-42", habit(16, 10, 100, 8))).toBe("You need to have run 21 km once.");
  expect(line("run-42", [...habit(15, 10, 100, 8), ran(60, 21.1, {}, 8)])).toBe(
    "You need a run of 16 km in the last 30 days.",
  );
  expect(line("run-42", [...habit(16, 4, 100, 8), half])).toBe(
    "You need three runs a week in 6 of the last 10 weeks.",
  );
  expect(line("run-42", [...habit(16, 10), ran(70, 21.1)])).toBe(
    "You need an easy pace of 8:00 per km or faster.",
  );
  const untyped = ready.map((e) => ({ ...e, km: undefined }));
  expect(line("run-42", untyped)).toBe(
    "Type in the distance of your easy runs, so that we know your pace.",
  );
  expect(isOpen("run-42", ready)).toBe(true);
});

test("Run 42 km waits for 3 months after an injury of a leg or the back, not of a shoulder", () => {
  const ready = [...habit(16, 10, 100, 8), ran(70, 21.1, {}, 8)];
  const hurt = (area: string, day: number | null) => ({ injuries: [{ area, day }] });
  expect(isOpen("run-42", ready, hurt("knee", 20))).toBe(false);
  expect(isOpen("run-42", ready, hurt("ankle", null))).toBe(false);
  expect(isOpen("run-42", ready, hurt("knee", 5))).toBe(true);
  expect(isOpen("run-42", ready, hurt("shoulder", null))).toBe(true);
  expect(door("run-42", { ...facts(ready), ...hurt("knee", 20) })!.line).toBe(
    "This plan opens 3 months after your knee injury has healed.",
  );
  expect(isOpen("run-21", ready, hurt("knee", 20))).toBe(true);
});

test("who can't run 30 minutes yet is led to the plan from zero", () => {
  expect(leadsTo("run-10", facts([]))).toBe("run");
  expect(leadsTo("run-42", facts([ran(98, 2)]))).toBe("run");
  expect(leadsTo("run-10", facts([ran(98, 4)]))).toBe("run-5k");
  expect(leadsTo("run-10", facts([ran(75, 4)]))).toBe("run");
});

test("one short run after 30 days off does not bring the plan back", () => {
  const log = [...habit(9, 6, 50), ran(98, 1)];
  expect(fit(sessionById("run-10-w7-b"), facts(log)).closed).toBeTruthy();
  /* who runs the distance of the door again goes on */
  expect(fit(sessionById("run-10-w1-b"), facts([...log, ran(99, 6)])).closed).toBeUndefined();
});

test("the run with harder parts is held to the longest run too", () => {
  const log = [...habit(8, 4, 95), ran(94, 3, { hurt: "knee" }), ran(97, 2.8)];
  expect(kmOf("run-10-w7-b", log)).toBeLessThanOrEqual(1.1 * 2.8 + 0.05);
  expect(kmOf("run-42-w15-b", habit(4))).toBeLessThanOrEqual(4.45);
});

test("a pain that was said outside of cardio makes the way back as well", () => {
  const log = habit(8);
  const healed = [{ area: "knee", day: 100 }];
  expect(kmOf("run-10-w7-a", log, { healed })).toBeCloseTo(2.8, 1);
  expect(kmOf("run-10-w7-a", log, { healed: [{ area: "shoulder", day: 100 }] })).toBeCloseTo(6, 1);
});

test("a plan that lay for 30 days starts again at week 1", () => {
  const mine = (day: number, id: string) => ran(day, 6, { id, free: undefined });
  const log = [
    ...["a", "b", "c"].map((x, i) => mine(20 + 2 * i, `run-10-w1-${x}`)),
    ...["a", "b", "c"].map((x, i) => mine(27 + 2 * i, `run-10-w2-${x}`)),
    ...Array.from({ length: 20 }, (_, i) => ran(33 + 3 * i, 6)),
  ];
  expect(next({ id: "run-10" }, log.slice(0, 7), 33).week).toBe(3);
  expect(next({ id: "run-10" }, log, 93).week).toBe(1);
  expect(next({ id: "run-10" }, [...log, mine(93, "run-10-w1-a")], 95)).toMatchObject({
    week: 1,
    index: 1,
  });
});

function person(given?: DayFacts) {
  const clock = { day: 20_000, ms: 0 };
  let n = 0;
  const now = () => clock.day * 86_400_000 + 43_200_000 + clock.ms;
  const cardio = liveCardio(cardioStore(mockStore()), {
    now,
    newId: () => `c${++n}`,
    ...(given && { facts: async () => given }),
  });
  const today = () => new Date(clock.day * 86_400_000).toISOString().slice(0, 10);
  return { cardio, clock, today };
}

test("the page of a plan learns what is missing and where to go", async () => {
  const p = person({ injuries: [{ area: "knee", day: null }] });
  const doors = await p.cardio.doors(p.today());
  expect(doors["run-10"]).toMatchObject({ ok: false, lead: "run" });
  expect(doors["run-42"]!.line).toMatch(/knee/);
  expect(doors["run-5k"]).toBeUndefined();
});

test("food stands also beside the reason of a shorter long run", () => {
  const out = fit(sessionById("run-42-w15-c"), facts(habit(20)));
  expect(out.why).toMatch(/longest run/);
  expect(out.why).toMatch(/food and drink/);
});

/** Follows a plan from its door, with runs on the given days of the week. */
async function follows(id: string, v: number, before: number[][], days: number[]) {
  const p = person();
  const { cardio, clock } = p;
  const start = clock.day;
  const run = async (what: { machine: "run" } | { empty: "run" }, km?: number) => {
    const s = await cardio.start(what, p.today());
    if (s.state !== "started") throw new Error(JSON.stringify(s));
    const r = (await cardio.running())!.running;
    clock.ms += km ? (km / v) * 3_600_000 : r.planned * 1000 + 1000;
    await cardio.finish(s.uid, { feel: "ok", km });
    clock.ms = 0;
    return r.session.name;
  };
  for (const [w, week] of before.entries())
    for (const [i, km] of week.entries()) {
      clock.day = start + 7 * w + [0, 2, 5][i]!;
      await run({ empty: "run" }, km);
    }
  clock.day = start + 7 * before.length;
  expect((await cardio.doors(p.today()))[id]).toMatchObject({ ok: true });
  await cardio.follow(id);
  const said: string[] = [];
  const first = clock.day;
  for (let i = 0; i < 3 * PROGRAMS[id]!.weeks.length; i++) {
    clock.day = first + 7 * Math.floor(i / 3) + days[i % 3]!;
    said.push(await run({ machine: "run" }));
  }
  return said.filter((x) => x.startsWith("Long")).map((x) => Number(/[\d.]+/.exec(x)![0]));
}

test("who follows Run 21 km gets every long run of it, also with the days moved by one", async () => {
  const list = [11, 12, 13, 10, 14, 15, 16.5, 12, 18, 19.5, 12, 21.1];
  const usual = [
    [5, 5, 9],
    [5, 5, 10],
    [5, 5, 10],
  ];
  expect(await follows("run-21", 7, usual, [0, 2, 5])).toEqual(list);
  expect(await follows("run-21", 7, usual, [0, 2, 4])).toEqual(list);
});

test("who follows Run 42 km at 7:30 per km ends with the whole of it", async () => {
  const usual = [...Array(7).fill([6, 6, 12]), [7, 7, 21.1], [6, 6, 14], [7, 7, 16]];
  const far = await follows("run-42", 8, usual, [0, 2, 5]);
  expect(far.slice(0, 8)).toEqual([16, 17.5, 19, 14, 20.5, 22, 24, 17]);
  expect(Math.max(...far.slice(0, -1))).toBe(27.9);
  expect(far.at(-1)).toBe(42.2);
});

test("a run that got a step lighter says the kilometres that it has now", async () => {
  const { cardio, clock, today } = person();
  const run = async (
    what: { machine: "run" } | { empty: "run" },
    feel: "ok" | "hard",
    km?: number,
  ) => {
    const s = await cardio.start(what, today());
    if (s.state !== "started") throw new Error(s.state);
    const r = (await cardio.running())!.running;
    clock.ms += km ? (km / 7) * 3_600_000 : r.planned * 1000 + 1000;
    await cardio.finish(s.uid, { feel, km });
    clock.day += 2;
    clock.ms = 0;
    return r;
  };
  await run({ empty: "run" }, "ok", 6);
  await run({ empty: "run" }, "ok", 6);
  await cardio.follow("run-10");
  await run({ machine: "run" }, "hard");
  const next = await run({ machine: "run" }, "ok");
  const km = logSteps({ ...next.session, steps: next.steps }, next.me).reduce(
    (a, x) => a + (x.speed! * x.sec) / 3600,
    0,
  );
  expect(km).toBeLessThan(3.9);
  expect(Number(/[\d.]+/.exec(next.session.name)![0])).toBeCloseTo(km, 0.5);
});

test("a second run of a distance plan on one day doesn't count, also when both were shortened", () => {
  /* half of the time of the list, as planned that day */
  const half = (day: number, x: string) => {
    const id = `run-10-w1-${x}`;
    const sec = Math.round((sessionById(id).min * 60) / 2);
    return entry(day, [{ sec, speed: 7 }], { id, free: undefined });
  };
  const same = next({ id: "run-10" }, [half(90, "a"), half(92, "b"), half(92, "c")], 93);
  expect(same).toMatchObject({ week: 1, id: "run-10-w1-c" });
  const two = next({ id: "run-10" }, [half(90, "a"), half(92, "b"), half(94, "c")], 95);
  expect(two.week).toBe(2);
});

test("a time typed on Finish opens a door as a run by the clock does", async () => {
  const { cardio, clock, today } = person();
  const s = await cardio.start({ empty: "run" }, today());
  if (s.state !== "started") throw new Error(s.state);
  clock.ms += 5000;
  await cardio.finish(s.uid, { minutes: 55, feel: "ok" });
  expect((await cardio.doors(today()))["run-10"]).toMatchObject({ ok: true });
});

test("under 7.5 km/h the 42 km are not offered as a whole", () => {
  const at = (v: number) => kmOf("run-42-w18-c", habit(3.5 * v, 6, 100, v));
  expect(at(6.5)).toBeLessThan(23);
  expect(at(8)).toBeCloseTo(42.2, 1);
});

test("a run that was stopped three times is shorter, and its name too", async () => {
  const { cardio, clock, today } = person();
  for (let i = 0; i < 6; i++) {
    const s = await cardio.start({ empty: "run" }, today());
    if (s.state !== "started") throw new Error(s.state);
    clock.ms += (6 / 7) * 3_600_000;
    await cardio.finish(s.uid, { feel: "ok", km: 6 });
    clock.day += 2;
    clock.ms = 0;
    if (i === 5) await cardio.follow("run-10");
  }
  for (let i = 0; i < 3; i++) {
    const s = await cardio.start({ machine: "run" }, today());
    if (s.state !== "started") throw new Error(s.state);
    clock.ms += 600_000;
    await cardio.finish(s.uid, { feel: "ok" });
    clock.day += 2;
    clock.ms = 0;
  }
  const offer = await cardio.today(today(), "run");
  expect(offer).toMatchObject({ state: "offer", session: { name: "Easy run, 2.8 km" } });
});

test("after the whole 21 km nobody runs for a week, after 42 km for two", () => {
  const did = (id: string, day: number) => [
    ...habit(16),
    ran(day, id.startsWith("run-42") ? 42.2 : 21.1, { id, free: undefined }),
  ];
  const shut = (log: Entry[], id = "run-easy-45m") => fit(sessionById(id), facts(log)).closed;
  expect(shut(did("run-21-w12-c", 94))).toMatch(/a week/);
  expect(shut(did("run-21-w12-c", 93))).toBeUndefined();
  expect(shut(did("run-42-w18-c", 87))).toMatch(/two weeks/);
  expect(shut(did("run-42-w18-c", 86))).toBeUndefined();
  expect(shut(did("run-21-w10-c", 98))).toBeUndefined();
  /* walking stays open */
  expect(shut(did("run-42-w18-c", 98), "run-brisk")).toBeUndefined();
});
