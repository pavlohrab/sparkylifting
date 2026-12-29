/** A plan takes one step a day, as in the pool and in lifting. Every workout is saved all the same. */
import { PROGRAMS, sessionById } from "../../../src/cardio/core";
import type { Feel } from "../../../src/cardio/core";
import { liveCardio } from "../../../src/cardio/services/live";
import { cardioStore } from "../../../src/cardio/services/store";
import { mockStore } from "../../../src/services/store/mockStore";

const DAY = 86_400_000;

function person(plan?: string) {
  const clock = { now: Date.UTC(2026, 0, 5, 7) };
  let n = 0;
  const cardio = liveCardio(cardioStore(mockStore()), {
    now: () => clock.now,
    newId: () => `c${++n}`,
  });
  const today = () => new Date(clock.now).toISOString().slice(0, 10);
  const ready = plan ? cardio.follow(plan) : Promise.resolve();
  return {
    ...{ cardio, clock, today },
    /** Saves a workout with its time typed at Finish, as after a day without the phone. */
    async typed(id: string, minutes = Math.round(sessionById(id).min), feel: Feel = "ok") {
      await ready;
      const started = await cardio.start({ id }, today());
      if (started.state !== "started") throw new Error(started.state);
      const done = await cardio.finish(started.uid, { minutes, feel });
      if (done.state !== "saved") throw new Error(done.state);
      clock.now += 60_000;
      return done.entry;
    },
    async plan() {
      const { week, workouts, next } = (await cardio.plan(today()))!;
      return { week, done: workouts.map((one) => one.done), next };
    },
  };
}
const weekOf = (plan: string, week = 1) => PROGRAMS[plan]!.weeks[week - 1]!.s;

test.each(["walk", "run"])("a week of %s can't be typed in on one day", async (plan) => {
  const p = person(plan);
  const ids = weekOf(plan);
  for (const id of ids) await p.typed(id);
  expect(await p.plan()).toMatchObject({ week: 1, done: [true, false, false] });
  // Each of them is in the log with its calories
  const log = await p.cardio.list();
  expect(log).toHaveLength(3);
  for (const { uid } of log) expect(await p.cardio.calories(uid, 70)).toBeGreaterThan(0);
  p.clock.now += DAY;
  await p.typed(ids[1]!);
  p.clock.now += DAY;
  await p.typed(ids[2]!);
  expect((await p.plan()).week).toBe(2);
});

test("the last one of a week and the first of the next are two days as well", async () => {
  const p = person("walk");
  for (const id of weekOf("walk")) {
    p.clock.now += DAY;
    await p.typed(id);
  }
  await p.typed(weekOf("walk", 2)[0]!);
  expect(await p.plan()).toMatchObject({ week: 2, done: [false, false, false] });
});

test("one that was stopped early doesn't take the day", async () => {
  const p = person("walk");
  const [first] = weekOf("walk");
  await p.typed(first!, 3);
  await p.typed(first!);
  expect((await p.plan()).done).toEqual([true, false, false]);
});

test("one that was too hard counts on any day, so it gets lighter", async () => {
  const p = person("walk");
  const [first, second] = weekOf("walk");
  await p.typed(first!);
  await p.typed(second!, undefined, "hard");
  p.clock.now += DAY;
  const offer = await p.cardio.today(p.today(), "tread");
  expect(offer).toMatchObject({ state: "offer", eased: true });
});

test("the next day says why the same workout comes again", async () => {
  const p = person("walk");
  const [first, second] = weekOf("walk");
  await p.typed(first!);
  await p.typed(second!);
  p.clock.now += DAY;
  const offer = await p.cardio.today(p.today(), "tread");
  expect(offer).toMatchObject({ asked: second, why: "Your plan takes one workout a day." });
});

test("a finished plan that is taken again starts again", async () => {
  const p = person("walk");
  for (const { s } of PROGRAMS["walk"]!.weeks)
    for (const id of s) {
      await p.typed(id);
      p.clock.now += 2 * DAY;
    }
  expect((await p.cardio.plan(p.today()))!.over).toBe(true);
  await p.cardio.stopPlan();
  await p.cardio.follow("walk");
  expect(await p.cardio.plan(p.today())).toMatchObject({ over: false, week: 1 });
});
