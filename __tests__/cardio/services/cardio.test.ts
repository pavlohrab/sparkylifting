import { liveCardio } from "../../../src/cardio/services/live";
import { cardioStore } from "../../../src/cardio/services/store";
import type { CardioDeps, SavedCardio } from "../../../src/cardio/services/types";
import { mockStore } from "../../../src/services/store/mockStore";

const DAY = "2026-12-28";

function setup(at = new Date(2026, 11, 28, 10).getTime(), deps: CardioDeps = {}) {
  const store = cardioStore(mockStore());
  const clock = { now: at };
  let n = 0;
  const open = () => liveCardio(store, { now: () => clock.now, newId: () => `c${++n}`, ...deps });
  const wait = (min: number) => (clock.now += min * 60_000);
  return { store, open, wait, clock };
}

async function started(t: ReturnType<typeof setup>, id = "tread-walk-10m") {
  const cardio = t.open();
  expect(await cardio.start({ id }, DAY)).toMatchObject({ state: "started" });
  return cardio;
}

test("closed in the middle, the clock goes on from the timestamps", async () => {
  const t = setup();
  await started(t);
  t.wait(4);
  const again = t.open();
  expect((await again.running())?.position).toBe(240);
  t.wait(600);
  const view = await t.open().running();
  expect(view?.over).toBe(true);
  expect(view?.done).toBe(view?.running.planned);
});

test("a pause over midnight counts no time, and the day is the day of the start", async () => {
  const t = setup(new Date(2026, 11, 28, 23, 50).getTime());
  const cardio = await started(t);
  t.wait(3);
  await cardio.pause();
  t.wait(30);
  expect((await t.open().running())?.position).toBe(180);
  await cardio.goOn();
  t.wait(1);
  const result = await cardio.finish("c1");
  expect(result).toMatchObject({ state: "saved", entry: { date: DAY, done: 240 } });
});

test("a skipped part and a harder speed count only what was done", async () => {
  const t = setup();
  const cardio = await started(t);
  t.wait(0.5);
  await cardio.skip();
  t.wait(1);
  const parts = (await cardio.running())?.parts;
  await cardio.change(1);
  expect((await cardio.running())?.parts).toBe(parts);
  t.wait(1);
  const result = await cardio.finish("c1");
  if (result.state !== "saved") throw new Error(result.state);
  const entry = result.entry as SavedCardio;
  expect(entry.done).toBe(150);
  expect(entry.steps.reduce((a, s) => a + s.sec, 0)).toBe(150);
  expect(entry.steps.at(-1)!.speed).toBeGreaterThan(entry.steps.at(-2)!.speed!);
});

test("finish twice saves once", async () => {
  const t = setup();
  const cardio = await started(t);
  t.wait(5);
  const both = await Promise.all([cardio.finish("c1"), t.open().finish("c1")]);
  expect(both.map((r) => r.state)).toEqual(["saved", "saved"]);
  expect(await cardio.list()).toHaveLength(1);
  expect(await cardio.running()).toBeNull();
});

test("two starts at once make one workout, and a lift blocks a start", async () => {
  const t = setup();
  const both = await Promise.all([
    t.open().start({ id: "tread-walk-10m" }, DAY),
    t.open().start({ id: "tread-walk-10m" }, DAY),
  ]);
  expect(both.map((r) => r.state).sort()).toEqual(["running", "started"]);
  const busy = setup(undefined, { other: { runningName: async () => "Push" } });
  expect(await busy.open().start({ id: "tread-walk-10m" }, DAY)).toEqual({
    state: "running",
    name: "Push",
  });
});

test("two changes of the person at once both stay", async () => {
  const t = setup();
  await Promise.all([t.open().setLevels({ bikeS: 6 }), t.open().setSettings({ coach: "talk" })]);
  expect(await t.open().you()).toMatchObject({ me: { bikeS: 6 }, settings: { coach: "talk" } });
});

test("delete and Undo give the level and the plan back", async () => {
  const t = setup();
  const cardio = t.open();
  await cardio.setLevels({ bikeS: 6 });
  await cardio.follow("bike-1");
  const before = await cardio.plan(DAY);
  await started(t, "bike-easy10");
  t.wait(20);
  await cardio.finish("c1", { feel: "hard" });
  expect((await cardio.you()).me.bikeS).toBe(5);
  const { undo } = await cardio.remove("c1");
  expect((await cardio.you()).me.bikeS).toBe(6);
  expect(await cardio.plan(DAY)).toEqual(before);
  expect(await cardio.list()).toEqual([]);
  await undo();
  await undo();
  expect((await cardio.you()).me.bikeS).toBe(5);
  expect(await cardio.list()).toHaveLength(1);
});

test("chest pain stays after discard and a restart, until a doctor says yes", async () => {
  const t = setup();
  const cardio = await started(t);
  t.wait(2);
  await cardio.chestPain();
  await cardio.discard();
  const later = t.open();
  expect(await later.today("2027-01-20", "tread")).toMatchObject({ state: "closed" });
  expect(await later.start({ id: "tread-walk-10m" }, "2027-01-20")).toMatchObject({
    state: "closed",
  });
  t.wait(1);
  await later.doctorSaidYes();
  expect(await later.start({ id: "tread-walk-10m" }, DAY)).toMatchObject({ state: "started" });
});

test("what hurt on Finish never writes over chest pain", async () => {
  const t = setup();
  const cardio = await started(t);
  t.wait(3);
  await cardio.chestPain();
  const result = await cardio.finish("c1", { hurt: "knee" });
  expect(result).toMatchObject({ entry: { hurt: "chest-pain" } });
});

test("an old record without the new fields is read, counted and changed", async () => {
  const t = setup();
  const old = {
    uid: "old",
    id: "tread-walk-10m",
    machine: "tread",
    date: DAY,
    steps: [{ sec: 600, effort: 3 }],
  };
  await t.store.write([{ kind: "cardio", id: "old", value: old, ifChange: 0 }]);
  await t.store.write([{ kind: "cardio-you", id: "you", value: { me: {} }, ifChange: 0 }]);
  const cardio = t.open();
  expect((await cardio.you()).settings.coach).toBe("min");
  expect(await cardio.get("old")).toMatchObject({ done: 600, planned: 600 });
  expect(Object.keys(await cardio.muscleMinutes(DAY, DAY)).length).toBeGreaterThan(0);
  expect(await cardio.calories("old", 70)).toBeGreaterThan(0);
  const { undo } = await cardio.setMinutes("old", 5);
  expect(await cardio.get("old")).toMatchObject({ done: 300 });
  await undo();
  expect(await cardio.get("old")).toMatchObject({ done: 600 });
});

test("a changed feel moves the level, and Undo moves it back", async () => {
  const t = setup();
  const cardio = t.open();
  await cardio.setLevels({ bikeS: 6 });
  await started(t, "bike-easy10");
  t.wait(20);
  await cardio.finish("c1", { feel: "ok" });
  const { undo } = (await cardio.setFeel("c1", "hard"))!;
  expect((await cardio.you()).me.bikeS).toBe(5);
  await undo();
  expect((await cardio.you()).me.bikeS).toBe(6);
});

describe("a typed time at Finish", () => {
  const entryOf = async (t: ReturnType<typeof setup>, said: object) => {
    const result = await t.open().finish("c1", said);
    if (result.state !== "saved") throw new Error(result.state);
    return result.entry as SavedCardio;
  };
  const sum = (steps: { sec: number }[]) => steps.reduce((a, s) => a + s.sec, 0);

  test("saves a run that was done without the phone", async () => {
    const t = setup();
    await t.open().start({ empty: "run" }, DAY);
    const entry = await entryOf(t, { minutes: 30, km: 5 });
    expect(entry).toMatchObject({ done: 1800, planned: 1800, km: 5, date: DAY });
    expect(entry.steps).toHaveLength(1);
    expect(entry.steps[0]).toMatchObject({ machine: "run", sec: 1800 });
    // It was over when it was saved, so it began before that and never ends later than now
    expect(Date.parse(entry.finishedAt!)).toBe(t.clock.now);
    expect(Date.parse(entry.startedAt)).toBe(t.clock.now - 1_800_000);
  });

  test("is forgotten when the workout goes on, and the other answers stay", async () => {
    const t = setup();
    const cardio = t.open();
    await cardio.start({ empty: "run" }, DAY);
    t.wait(5);
    await cardio.pause();
    await cardio.say({ feel: "easy", answer: { chosen: {} }, minutes: 8 });
    expect((await cardio.running())!.running.atFinish).toMatchObject({ minutes: 8 });
    await cardio.goOn();
    const { atFinish } = (await cardio.running())!.running;
    expect(atFinish).toEqual({ feel: "easy", answer: { chosen: {} } });
  });

  test("without one a workout under a minute is still not saved", async () => {
    const t = setup();
    await t.open().start({ empty: "run" }, DAY);
    expect(await t.open().finish("c1")).toEqual({ state: "short" });
  });

  test("gives the difference to the last part, and takes from the end when it is shorter", async () => {
    const two = async (minutes: number) => {
      const t = setup();
      const cardio = t.open();
      await cardio.start({ empty: "tread" }, DAY);
      await cardio.addPart("bike", null);
      t.wait(10);
      await cardio.nextPart();
      t.wait(5);
      const { steps, done } = await entryOf(t, { minutes });
      expect(sum(steps)).toBe(done);
      return steps.map(({ machine, sec }) => [machine, sec]);
    };
    expect(await two(40)).toEqual([
      ["tread", 600],
      ["bike", 1800],
    ]);
    expect(await two(12)).toEqual([
      ["tread", 600],
      ["bike", 120],
    ]);
    expect(await two(6)).toEqual([["tread", 360]]);
  });

  test("of a guided workout it is as long as a change in Workouts would make it", async () => {
    const t = setup();
    const cardio = await started(t, "tread-walk-20m");
    t.wait(20);
    const whole = await entryOf(t, {});
    await cardio.setMinutes("c1", 8);
    const changed = (await cardio.get("c1")) as SavedCardio;
    const other = setup();
    await started(other, "tread-walk-20m");
    const entry = await entryOf(other, { minutes: 8 });
    expect(entry.steps).toEqual(changed.steps);
    expect(entry).toMatchObject({ done: 480, planned: whole.planned });
  });

  test("a workout of a plan counts once, and only when it was long enough", async () => {
    for (const [minutes, done] of [
      [5, 0],
      [20, 1],
      [600, 1],
    ] as const) {
      const t = setup();
      const cardio = t.open();
      await cardio.follow("walk");
      await cardio.start({ machine: "tread" }, DAY);
      await entryOf(t, { minutes });
      const plan = (await cardio.plan(DAY))!;
      expect(plan.week).toBe(1);
      expect(plan.workouts.filter((one) => one.done)).toHaveLength(done);
    }
  });

  test.each([0, -5, Number.NaN, 0.4])("%s is no time", async (minutes) => {
    const t = setup();
    await t.open().start({ empty: "run" }, DAY);
    expect(await t.open().finish("c1", { minutes })).toEqual({ state: "short" });
  });
});
