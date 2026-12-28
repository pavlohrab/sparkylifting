/** After "Too easy" the length goes up again, and after "Too hard" the normal workouts come back. */
import { sessionById } from "../../../src/cardio/core";
import { liveCardio } from "../../../src/cardio/services/live";
import { cardioStore } from "../../../src/cardio/services/store";
import type { CardioDeps } from "../../../src/cardio/services/types";
import type { Feel, Machine } from "../../../src/cardio/core";
import type { Mark } from "../../../src/core/body";
import { mockStore } from "../../../src/services/store/mockStore";

function setup(deps: CardioDeps = {}) {
  const store = cardioStore(mockStore());
  const clock = { now: new Date(2026, 0, 5, 10).getTime() };
  let n = 0;
  const cardio = liveCardio(store, { now: () => clock.now, newId: () => `c${++n}`, ...deps });
  const today = () => new Date(clock.now).toISOString().slice(0, 10);
  const later = (days: number) => (clock.now += days * 86_400_000);
  /** The minutes of the workout that the page of the machine suggests. */
  const suggested = async (m: Machine) =>
    sessionById((await cardio.suggest(today(), m)).first!).min;
  /** Does the suggested workout to its end, and gives what was saved. */
  async function train(m: Machine, feel: Feel, hurt?: string) {
    const { first } = await cardio.suggest(today(), m);
    const started = await cardio.start(first ? { id: first } : { machine: m }, today());
    if (started.state !== "started") throw new Error(started.state);
    const sec = (await cardio.running())!.running.planned;
    clock.now += sec * 1000;
    const done = await cardio.finish(started.uid, { feel, hurt });
    if (done.state !== "saved" || done.entry.kind === "timer") throw new Error(done.state);
    later(2);
    return done.entry;
  }
  return { store, cardio, clock, today, later, suggested, train };
}

const MACHINES = ["tread", "ellip", "row", "bike", "climb"] as const;

test.each(MACHINES)("six times Too easy on %s goes 10, 20, 30", async (m) => {
  const t = setup();
  const lengths: number[] = [];
  for (let i = 0; i < 6; i++)
    lengths.push(Math.round((await t.train(m, "easy")).planned / 600) * 10);
  expect(lengths).toEqual([10, 10, 20, 20, 30, 30]);
  expect(await t.suggested(m)).toBe(30);
});

test("six times Too easy in running goes on along the plan", async () => {
  const t = setup();
  const done: string[] = [];
  for (let i = 0; i < 6; i++) done.push((await t.train("run", "easy")).id);
  expect(done).toEqual(["run-1a", "run-1b", "run-1c", "run-2a", "run-2b", "run-2c"]);
});

test("after Too hard in week 1 of running two light ones bring the normal ones back", async () => {
  const t = setup();
  await t.train("run", "hard");
  const after = [];
  for (let i = 0; i < 4; i++) after.push((await t.train("run", "ok")).eased);
  expect(after).toEqual([true, true, false, false]);
});

test("a pain in between starts the count of light ones again", async () => {
  const t = setup();
  await t.train("run", "hard");
  await t.train("run", "ok");
  await t.train("run", "ok", "shoulder");
  // the shoulder is fine again, so only the count of light workouts is left
  for (const m of await t.store.list<Mark>("mark")) {
    const { change } = await t.store.read("mark", m.id);
    await t.store.write([
      { kind: "mark", id: m.id, value: { ...m, to: t.today() }, ifChange: change },
    ]);
  }
  const after = [];
  for (let i = 0; i < 4; i++) {
    const { id, eased } = await t.train("run", "ok");
    after.push(id === "run-brisk" ? id : eased);
  }
  // first the walk that follows a pain, which is not a workout of the plan
  expect(after).toEqual(["run-brisk", true, true, false]);
});

test("a pain stops the length from growing", async () => {
  const t = setup();
  await t.train("tread", "easy");
  await t.train("tread", "easy", "shoulder");
  await t.train("tread", "easy");
  expect(await t.suggested("tread")).toBe(10);
});

test("an eased workout between two does not break the row or set the length", async () => {
  const t = setup();
  await t.train("tread", "easy");
  const first = (await t.cardio.list())[0]!;
  await copy(t, first, { uid: "eased", eased: true, planned: 1800, feel: "hard" });
  expect(await t.suggested("tread")).toBe(10);
  await t.train("tread", "easy");
  expect(await t.suggested("tread")).toBe(20);
});

test("an area that hurts today stops the length from growing", async () => {
  const hurt: string[] = [];
  const t = setup({ facts: async () => ({ hurt }) });
  await t.train("bike", "easy");
  await t.train("bike", "easy");
  expect(await t.suggested("bike")).toBe(20);
  hurt.push("knee");
  expect((await t.cardio.suggest(t.today(), "bike")).first).toBe("bike-easy10");
});

test("a break of 10 days stops the length from growing", async () => {
  const t = setup();
  await t.train("tread", "easy");
  await t.train("tread", "easy");
  t.later(8);
  expect(await t.suggested("tread")).toBe(10);
});

test("a tapped length holds until the next saved workout there", async () => {
  const t = setup();
  await t.train("tread", "ok");
  await t.cardio.setLength("tread", 30);
  await t.train("bike", "ok");
  expect(await t.suggested("tread")).toBe(30);
  await t.cardio.start({ id: "tread-walk-10m" }, t.today());
  await t.cardio.discard();
  expect(await t.suggested("tread")).toBe(30);
  await t.train("tread", "ok");
  expect((await t.cardio.you()).len).toEqual({});
  await t.cardio.setLength("tread", 10);
  expect(await t.suggested("tread")).toBe(10);
});

test("a deleted workout does not bring a tapped length back, also after a pain", async () => {
  const t = setup();
  await t.train("tread", "ok");
  await t.cardio.setLength("tread", 30);
  const started = await t.cardio.start({ id: "tread-walk-10m" }, t.today());
  if (started.state !== "started") throw new Error(started.state);
  t.later(1);
  await t.cardio.finish(started.uid, { hurt: "knee" });
  expect(await t.suggested("tread")).toBe(10);
  await t.cardio.remove(started.uid);
  expect(await t.suggested("tread")).toBe(10);
});

/** A workout as the second phone would send it: written to the store, past the services. */
async function copy(
  t: ReturnType<typeof setup>,
  of: object,
  over: { uid: string; [key: string]: unknown },
) {
  const at = new Date(t.clock.now).toISOString();
  const value = { ...of, startedAt: at, finishedAt: at, date: t.today(), ...over };
  await t.store.write([{ kind: "cardio", id: over.uid, value, ifChange: 0 }]);
  t.later(1);
}

test("a tapped length is stored as a plain number", async () => {
  const t = setup();
  await t.cardio.setLength("tread", 30);
  expect((await t.cardio.you()).len).toEqual({ tread: 30 });
});

test("a workout from the second phone forgets the tapped length for good", async () => {
  const t = setup();
  const first = await t.train("tread", "ok");
  await t.cardio.setLength("tread", 30);
  t.later(1);
  await copy(t, first, { uid: "other" });
  expect(await t.suggested("tread")).toBe(10);
  const { change } = await t.store.read("cardio", "other");
  await t.store.write([{ kind: "cardio", id: "other", value: null, ifChange: change }]);
  expect(await t.suggested("tread")).toBe(10);
});

test("a workout from the second phone, deleted here before anything was read", async () => {
  const t = setup();
  const first = await t.train("tread", "ok");
  await t.cardio.setLength("tread", 30);
  t.later(1);
  await copy(t, first, { uid: "other" });
  await t.cardio.remove("other");
  expect(await t.suggested("tread")).toBe(10);
});

test("an older workout from the second phone leaves the tapped length", async () => {
  const t = setup();
  const first = await t.train("tread", "ok");
  const before = new Date(t.clock.now - 3_600_000).toISOString();
  await t.cardio.setLength("tread", 30);
  await copy(t, first, { uid: "other", startedAt: before, finishedAt: before });
  expect(await t.suggested("tread")).toBe(30);
});

test("Undo of a deleted workout leaves a length tapped since", async () => {
  const t = setup();
  const first = await t.train("tread", "ok");
  const taken = await t.cardio.remove(first.uid);
  await t.cardio.setLength("tread", 30);
  await taken.undo();
  expect(await t.suggested("tread")).toBe(30);
});

test("Undo of a deleted workout does not bring the tapped length back", async () => {
  const t = setup();
  const first = await t.train("tread", "ok");
  await t.cardio.setLength("tread", 30);
  t.later(1);
  await copy(t, first, { uid: "other" });
  const taken = await t.cardio.remove("other");
  await taken.undo();
  expect(await t.suggested("tread")).toBe(10);
});

/* a row as the stores before have it */
const old = async (t: ReturnType<typeof setup>, len: object) => {
  const { change } = await t.store.read("cardio-you", "you");
  await t.store.write([{ kind: "cardio-you", id: "you", value: { len }, ifChange: change }]);
};

test("a length saved with a count holds until the next workout there", async () => {
  const t = setup();
  await t.train("tread", "ok");
  await old(t, { tread: { len: 30, own: 1 } });
  expect(await t.suggested("tread")).toBe(30);
  await t.train("tread", "ok");
  expect((await t.cardio.you()).len).toEqual({});
});

test("a length saved with another count is not used", async () => {
  const t = setup();
  await t.train("tread", "ok");
  await old(t, { tread: { len: 30, own: 0 } });
  expect(await t.suggested("tread")).toBe(10);
});

/* without a time of the tap it is not known what came after it */
test.each([30, 10] as const)("a number of %i alone is never longer than the last", async (len) => {
  const t = setup();
  await t.train("tread", "ok", "shoulder");
  await old(t, { tread: len });
  expect(await t.suggested("tread")).toBe(10);
});

test("a number alone on a machine without workouts is taken", async () => {
  const t = setup();
  await old(t, { tread: 30 });
  expect(await t.suggested("tread")).toBe(30);
});
