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
  await cardio.setHealth({});
  expect(await cardio.start({ id }, DAY)).toMatchObject({ state: "started" });
  await cardio.startNow();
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
  await t.open().setHealth({});
  const both = await Promise.all([
    t.open().start({ id: "tread-walk-10m" }, DAY),
    t.open().start({ id: "tread-walk-10m" }, DAY),
  ]);
  expect(both.map((r) => r.state).sort()).toEqual(["running", "started"]);
  const busy = setup(undefined, { other: { runningName: async () => "Push" } });
  await busy.open().setHealth({});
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
