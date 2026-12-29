/** The distance plans against 5-race.md: the tables, the doors and the limits of a day. */
import {
  door,
  fit,
  logSteps,
  leadsTo,
  PROGRAMS,
  sessionById,
  SESSIONS,
} from "../../src/cardio/core";
import { liveCardio } from "../../src/cardio/services/live";
import { cardioStore } from "../../src/cardio/services/store";
import type { CardioEntry, Entry, Session } from "../../src/cardio/core";
import { mockStore } from "../../src/services/store/mockStore";

/* long run km and minutes of run B of every week, then the km of run A */
const TABLE: Record<string, [a: number, b: number, long: number][]> = {
  "run-10-start": [
    [4, 36, 5.5],
    [4, 36, 6],
    [4, 36, 6.5],
    [4, 43, 7],
    [5, 40, 7.5],
    [4, 25, 6],
    [5, 45, 8],
    [5, 45, 8.5],
    [6, 45, 9],
    [6, 45, 9.5],
    [5, 35, 6.5],
    [3, 27, 10],
  ],
  "run-10": [
    [4, 36, 6.5],
    [4, 43, 7],
    [5, 40, 7.5],
    [4, 25, 6],
    [5, 45, 8],
    [5, 45, 8.5],
    [6, 45, 9],
    [6, 45, 9.5],
    [5, 35, 6.5],
    [3, 27, 10],
  ],
  "run-21": [
    [5, 45, 11],
    [6, 47, 12],
    [6, 51, 13],
    [5, 30, 10],
    [7, 51, 14],
    [7, 57, 15],
    [8, 55, 16.5],
    [6, 30, 12],
    [8, 60, 18],
    [8, 55, 19.5],
    [6, 45, 12],
    [4, 33, 21.1],
  ],
  "run-42": [
    [7, 51, 16],
    [8, 51, 17.5],
    [8, 57, 19],
    [6, 35, 14],
    [8, 55, 20.5],
    [9, 60, 22],
    [9, 55, 24],
    [7, 35, 17],
    [10, 66, 26],
    [10, 55, 20],
    [10, 70, 28],
    [8, 35, 22],
    [10, 66, 30],
    [10, 55, 22],
    [10, 70, 32],
    [8, 51, 22],
    [6, 45, 14],
    [4, 33, 42.2],
  ],
};
const LIGHT: Record<string, number[]> = {
  "run-10": [4],
  "run-10-start": [6],
  "run-21": [4, 8],
  "run-42": [4, 8, 12],
};

const kmOf = (s: Session, v = 7) =>
  logSteps(s, { easyrun: v }).reduce((a, x) => a + (x.speed! * x.sec) / 3600, 0);

test.each(Object.keys(TABLE))("%s is the table of the notes", (id) => {
  const plan = PROGRAMS[id]!;
  expect(plan.weeks).toHaveLength(TABLE[id]!.length);
  plan.weeks.forEach((week, i) => {
    const [a, b, long] = TABLE[id]![i]!;
    const [run, hard, far] = week.s.map((x) => sessionById(x));
    expect(kmOf(run!)).toBeCloseTo(a, 1);
    expect(Math.round(hard!.min)).toBe(b);
    expect(kmOf(far!)).toBeCloseTo(long, 1);
    expect(far!.name).toBe(`Long run, ${long} km`);
    expect(!!week.light).toBe((LIGHT[id] ?? []).includes(i + 1));
  });
  expect(plan.rule.must).toBe(2);
});

test("no text of a distance plan speaks of a race", () => {
  const ids = Object.values(PROGRAMS).filter((p) => p.id in TABLE);
  const said = ids.flatMap((p) => [
    p.name,
    p.line,
    ...p.weeks.flatMap((w) => w.s.flatMap((s) => [SESSIONS[s]!.name, SESSIONS[s]!.line])),
  ]);
  expect(said.join(" ")).not.toMatch(/\brace/i);
});

/** A saved run of `km` kilometres on a day, at 7 km/h unless `v`. */
function ran(day: number, km: number, more: Partial<CardioEntry> = {}, v = 7): CardioEntry {
  const sec = Math.round((km / v) * 3600);
  return {
    id: "x",
    machine: "run",
    day,
    planned: sec,
    done: sec,
    steps: [{ sec, effort: 2, run: true, speed: v }],
    km,
    feel: "ok",
    ...more,
  };
}
const facts = (log: Entry[], today = 100) => ({ log, today, pace: 7, me: {} });
/** Three runs a week for `weeks` weeks before `today`, the longest `far` km. */
const habit = (far: number, weeks = 4, today = 100, v = 7) =>
  Array.from({ length: weeks * 3 }, (_, i) => {
    const n = weeks * 3 - 1 - i;
    const day = today - 1 - Math.floor(n / 3) * 7 - (n % 3) * 2;
    return ran(day, n % 3 === 0 ? far : far * 0.7, {}, v);
  });

test("the door of Run 10 km is a run of 6 km in the last 30 days", () => {
  expect(door("run-10", facts([ran(80, 6)]))!.ok).toBe(true);
  expect(door("run-10", facts([ran(80, 5.5)]))!.ok).toBe(false);
  expect(door("run-10", facts([ran(60, 8)]))!.ok).toBe(false);
  expect(door("run-10", facts([ran(80, 8, { hurt: "knee" })]))!.ok).toBe(false);
  expect(leadsTo("run-10", facts([ran(80, 5.2)]))).toBe("run-10-start");
  expect(leadsTo("run-10", facts([ran(90, 4)]))).toBe("run-5k");
  expect(door("run-5k", facts([]))).toBeNull();
});

const day = (id: string, log: Entry[], today = 100) => {
  const out = fit(sessionById(id), facts(log, today));
  if (out.closed) throw new Error(out.closed);
  return out.session;
};

test("the long run is at most 10% over the longest of the last 30 days", () => {
  expect(kmOf(day("run-10-w7-c", habit(9)))).toBeCloseTo(9, 1);
  const short = day("run-10-w7-c", habit(6));
  expect(kmOf(short)).toBeCloseTo(6.6, 1);
  expect(short.name).toBe("Long run, 6.6 km");
});

test("the whole distance at the end needs the longest run before it", () => {
  expect(kmOf(day("run-10-w10-c", habit(9.5)))).toBeCloseTo(10, 1);
  expect(kmOf(day("run-10-w10-c", habit(8)))).toBeCloseTo(8.8, 1);
});

test("after a break the runs are shorter, and after 30 days the plan has ended", () => {
  const old = habit(8, 4, 91);
  const week = day("run-10-w6-c", old, 100);
  expect(kmOf(week)).toBeCloseTo(6, 1);
  expect(week.eased).toBe(true);
  const two = day("run-10-w6-c", habit(8, 4, 82), 100);
  expect(kmOf(two)).toBeCloseTo(4, 1);
  expect(fit(sessionById("run-10-w6-c"), facts(habit(8, 4, 60), 100))).toHaveProperty(
    "closed",
    expect.any(String),
  );
});

test("after a pain the first run is half, the long one three quarters", () => {
  const log: Entry[] = [...habit(8, 4, 95), ran(95, 3, { hurt: "knee" })];
  expect(kmOf(day("run-10-w7-a", log))).toBeCloseTo(2.8, 1);
  const back = [...log, ran(98, 5.5)];
  expect(kmOf(day("run-10-w7-c", back))).toBeCloseTo(6, 1);
});

test("in the first three weeks a week grows by a fifth at most", () => {
  /* 9 km the week before, 8.5 of them used in this one already */
  const mine = { id: "run-10-w1-a" };
  const log = [ran(88, 3), ran(90, 3), ran(92, 3), ran(95, 6, mine), ran(97, 2.5, mine)];
  expect(kmOf(day("run-10-w1-c", log))).toBeCloseTo(3, 1);
});

function person() {
  const clock = { day: 20_000, ms: 0 };
  let n = 0;
  const now = () => clock.day * 86_400_000 + 43_200_000 + clock.ms;
  const cardio = liveCardio(cardioStore(mockStore()), { now, newId: () => `c${++n}` });
  const today = () => new Date(clock.day * 86_400_000).toISOString().slice(0, 10);
  /** Starts, runs `part` of it and saves. */
  async function run(km?: number, part = 1) {
    const started = await cardio.start({ machine: "run" }, today());
    if (started.state !== "started") throw new Error(started.state);
    const { running } = (await cardio.running())!;
    clock.ms += running.planned * 1000 * part + 1000;
    await cardio.finish(started.uid, { feel: "ok", km });
    return running;
  }
  return { cardio, clock, today, run };
}

test("who follows Run 10 km from its door reaches 10 km in ten weeks", async () => {
  const p = person();
  const { cardio, clock } = p;
  /* one run of 6 km, typed in, opens the door */
  await cardio.follow("run-5k");
  await p.run(6);
  clock.day += 2;
  await cardio.follow("run-10");
  const longs: string[] = [];
  for (let i = 0; i < 30; i++) {
    const r = await p.run();
    if (r.session.name.startsWith("Long")) longs.push(r.session.name);
    clock.day += i % 3 === 2 ? 3 : 2;
  }
  expect(longs.at(-1)).toBe("Long run, 10 km");
  expect(await cardio.plan(p.today())).toMatchObject({ over: true });
});

test("the door of Run 21 km is 10 km and three runs a week, and it offers the way there", () => {
  expect(door("run-21", facts(habit(10)))!.ok).toBe(true);
  expect(door("run-21", facts(habit(9)))!.ok).toBe(false);
  const twice = [ran(88, 10), ran(91, 6), ran(94, 6), ran(98, 6)];
  expect(door("run-21", facts(twice))!.ok).toBe(false);
  expect(leadsTo("run-21", facts(twice))).toBe("run-21-start");
  expect(leadsTo("run-21", facts(habit(8)))).toBe("run-10-late");
  expect(leadsTo("run-21", facts(habit(6)))).toBe("run-10");
  expect(leadsTo("run-21", facts(habit(5)))).toBe("run-10-start");
  expect(leadsTo("run-21", facts([]))).toBe("run");
});

test("the door of Run 42 km", () => {
  const ready = [...habit(16, 10, 100, 8), ran(70, 21.1, {}, 8)];
  expect(door("run-42", facts(ready))!.ok).toBe(true);
  /* a slower easy pace, a pace that nobody typed, no 21 km, too short a long run, too few weeks */
  const slow = [...habit(16, 10, 100, 7), ran(70, 21.1)];
  const untyped = ready.map((e) => ({ ...e, km: undefined }));
  const noHalf = habit(16, 10, 100, 8);
  const short = [...habit(15, 10, 100, 8), ran(60, 21.1, {}, 8)];
  const seldom = [...habit(16, 4, 100, 8), ran(70, 21.1, {}, 8)];
  for (const log of [slow, untyped, noHalf, short, seldom])
    expect(door("run-42", facts(log))!.ok).toBe(false);
  expect(leadsTo("run-42", facts(habit(12, 4, 100, 8)))).toBe("run-21");
  expect(leadsTo("run-42", facts(habit(8)))).toBe("run-10-late");
});

test("the long run stops at 3 hours 30, and the whole 42 km waits for the longest before it", () => {
  const fast = habit(30, 6, 100, 8);
  const at = (id: string, log: Entry[]) => kmOf(day(id, log), 8);
  expect(at("run-42-w15-c", fast)).toBeCloseTo(27.9, 1);
  expect(at("run-42-w18-c", fast)).toBeCloseTo(42.2, 1);
  expect(at("run-42-w18-c", habit(20, 6, 100, 8))).toBeCloseTo(22, 1);
});

/** The longest run of the 30 days before. */
const before = (log: CardioEntry[], at: number) =>
  Math.max(0, ...log.filter((e) => at - e.day <= 30).map((e) => e.km!));

test.each(["run-10", "run-21", "run-42"])(
  "a year of %s with missed weeks never goes over what the notes allow",
  (id) => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const plan = PROGRAMS[id]!;
    const log: CardioEntry[] = habit(id === "run-10" ? 6 : id === "run-21" ? 10 : 21, 8, 100, 8);
    let week = 0;
    let checked = 0;
    for (let today = 100; today < 465; today++) {
      if (today % 7 === 0 && random() < 0.2) today += 7 * Math.ceil(random() * 3);
      if (![1, 3, 5].includes(today % 7)) continue;
      const slot = [1, 3, 5].indexOf(today % 7);
      const sid = plan.weeks[week]!.s[slot]!;
      if (slot === 2) week = (week + 1) % plan.weeks.length;
      const out = fit(sessionById(sid), { log, today, me: {} });
      if (out.closed || slot === 1) continue;
      const km = kmOf(out.session, out.me.easyrun);
      const whole = slot === 2 && sid.startsWith(`${id}-w${plan.weeks.length}-`) && km > 9.9;
      const far = before(log, today);
      if (!whole) {
        expect(km).toBeLessThanOrEqual(1.1 * far + 0.05);
        expect((km / out.me.easyrun!) * 60).toBeLessThanOrEqual(211);
      }
      expect(km).toBeLessThanOrEqual(kmOf(sessionById(sid)) + 0.05);
      log.push(ran(today, km, {}, out.me.easyrun));
      checked++;
    }
    expect(checked).toBeGreaterThan(50);
  },
);

test("a run of 90 minutes or more says to take food along", () => {
  const out = fit(sessionById("run-42-w15-c"), {
    log: habit(30, 6, 100, 8),
    today: 100,
    me: {},
  });
  expect(out.why).toBeTruthy();
  const short = fit(sessionById("run-10-w7-c"), { log: habit(9), today: 100, me: {} });
  expect(short.why).toBe("");
});
