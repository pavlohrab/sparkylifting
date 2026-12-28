/** What a person gets from the services, where they once differed from the mock. */
import { planIds, script, SESSIONS, stepValues } from "../../../src/cardio/core";
import { liveCardio } from "../../../src/cardio/services/live";
import { cardioStore } from "../../../src/cardio/services/store";
import type { CardioDeps, RunView } from "../../../src/cardio/services/types";
import { mockStore } from "../../../src/services/store/mockStore";

function person(deps: CardioDeps = {}) {
  const clock = { day: 20_000, ms: 0 };
  let n = 0;
  const now = () => clock.day * 86_400_000 + 43_200_000 + clock.ms;
  const cardio = liveCardio(cardioStore(mockStore()), { now, newId: () => `c${++n}`, ...deps });
  const today = () => new Date(clock.day * 86_400_000).toISOString().slice(0, 10);
  /** Starts, runs to the end and saves. */
  async function done(what: Parameters<typeof cardio.start>[0], feel: "ok" | "hard" = "ok") {
    const started = await cardio.start(what, today());
    if (started.state !== "started") throw new Error(started.state);
    const { running } = (await cardio.running())!;
    clock.ms += running.planned * 1000 + 1000;
    await cardio.finish(started.uid, { feel });
    return running.session.id;
  }
  return { cardio, clock, today, done };
}

const numbers = ({ running }: RunView) =>
  running.steps.map((s) => stepValues(s, running.session, running.me).map((v) => v.big));

test("Easier and then Harder gives the numbers from before", async () => {
  for (const id of ["walk-w1-c", "row-r3"]) {
    const p = person();
    await p.cardio.follow("walk");
    expect(await p.cardio.start({ id }, p.today())).toMatchObject({ state: "started" });
    const before = numbers((await p.cardio.running())!);
    for (const by of [-1, -1, -1, 1, 1, 1] as const) await p.cardio.change(by);
    expect(numbers((await p.cardio.running())!)).toEqual(before);
  }
});

test("after Too hard the same workout starts one notch lighter", async () => {
  const p = person();
  await p.cardio.follow("walk");
  await p.done({ machine: "tread" });
  p.clock.day += 2;
  await p.done({ machine: "tread" });
  p.clock.day += 2;
  await p.done({ machine: "tread" }, "hard");
  p.clock.day += 2;
  await p.cardio.start({ machine: "tread" }, p.today());
  expect((await p.cardio.running())!.running.notch).toBe(-1);
});

test("a machine that a pain closes suggests nothing in its place", async () => {
  const p = person({ facts: async () => ({ hurt: ["knee"] }) });
  await p.cardio.follow("run-5k");
  expect(await p.cardio.suggest(p.today(), "run")).toMatchObject({ first: null, more: [] });
});

test("of two workouts on one day the later one sets the length", async () => {
  const p = person();
  await p.done({ id: "ellip-first10" });
  await p.done({ id: "ellip-easy20" });
  p.clock.day += 2;
  expect((await p.cardio.suggest(p.today(), "ellip")).first).toBe("ellip-easy20");
});

test("a workout that was too hard is not ticked in the plan", async () => {
  const p = person();
  await p.cardio.follow("walk");
  const id = await p.done({ machine: "tread" }, "hard");
  const view = (await p.cardio.plan(p.today()))!;
  expect(view.workouts.find((w) => w.id === id)).toEqual({ id, done: false });
  p.clock.day += 2;
  const next = await p.done({ machine: "tread" });
  const later = (await p.cardio.plan(p.today()))!;
  expect(later.workouts.find((w) => w.id === next)?.done).toBe(true);
});

test("a finished plan names the next one, and all of it is open", async () => {
  const p = person();
  await p.cardio.follow("ellip-1");
  for (let i = 0; i < 60; i++) {
    const view = (await p.cardio.plan(p.today()))!;
    if (view.over) break;
    await p.done({ machine: "ellip" });
    p.clock.day += i % 3 === 2 ? 3 : 2;
  }
  expect(await p.cardio.plan(p.today())).toMatchObject({ over: true, then: "ellip-2" });
  expect(await p.cardio.locked(p.today(), planIds("ellip-2"))).toEqual([]);
});

test("a treadmill that stops below 8% is never told 8%", () => {
  const said = script(SESSIONS.stairs!, { me: { maxInc: 4 } });
  expect(said.map((l) => l.text).join(" ")).not.toMatch(/[5-9]%/);
});
