/** Cardio with the rest of the app: the copy, one workout at a time, the body. */
import { createRawTestDb } from "./helpers/testDb";
import { musclesOf } from "../src/core/body";
import type { Mark } from "../src/core/body";
import type { Routine } from "../src/core/routineTypes";
import { liveAppCardio } from "../src/services/cardioApp";
import { liveBody } from "../src/services/liveBody";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { readBackup, replaceAll, writeBackup } from "../src/services/store/backup";
import type { Backup } from "../src/services/store/backup";
import { mockStore } from "../src/services/store/mockStore";
import { openStore } from "../src/services/store/openStore";
import type { Kind, LocalStore } from "../src/services/store/storeTypes";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const today = () => {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 11, 28, 10) }));
afterEach(() => jest.useRealTimers());
const wait = (min: number) => jest.setSystemTime(Date.now() + min * 60_000);

function setup(store: LocalStore = mockStore()) {
  const body = liveBody(store, mockExercises());
  const workout = liveWorkout(store, body);
  return { store, body, workout, cardio: liveAppCardio(store, { body, workout }) };
}
type T = ReturnType<typeof setup>;

const lift: Routine = {
  ...{ id: "r1", name: "Push", folder: null, sport: "lift", exercises: [] },
};

async function doCardio(t: T, id = "tread-walk-20m", hurt?: string) {
  await t.cardio.start({ id }, today());
  wait(20);
  const run = (await t.cardio.running())!;
  await t.cardio.finish(run.running.uid, { feel: null, hurt: hurt ?? null });
  return run.running.uid;
}
const hurting = async ({ store }: T) =>
  (await store.list<Mark>("mark")).filter((m) => m.kind === "hurt" && !m.to).map((m) => m.muscle);

describe("the copy", () => {
  const dbs: ReturnType<typeof createRawTestDb>[] = [];
  const db = () => dbs[dbs.push(createRawTestDb()) - 1]!;
  afterEach(() => dbs.splice(0).forEach((d) => d.close()));
  const copyOf = async (store: LocalStore) => readBackup(await writeBackup(store, null)) as Backup;
  const row = (kind: string, id: string) => ({ kind: kind as Kind, id, value: { id } });

  test("has the cardio workouts but not the running one, and brings them back", async () => {
    const from = await openStore(db());
    await from.write([
      row("cardio", "c1"),
      row("cardio-you", "you"),
      row("cardio-running", "running"),
    ]);
    const copy = await copyOf(from);
    expect(copy.rows.map((r) => r.kind).sort()).toEqual(["cardio", "cardio-you"]);

    const on = db();
    const to = await openStore(on);
    await to.write([row("cardio", "old"), row("cardio-running", "running")]);
    await replaceAll(on, copy);
    const after = await openStore(on);
    expect(await after.list("cardio")).toEqual([{ id: "c1" }]);
    expect(await after.get("cardio-running" as Kind, "running")).not.toBeNull();
  });

  test("from before cardio leaves the cardio workouts where they are", async () => {
    const from = await openStore(db());
    await from.write([{ kind: "routine", id: "push", value: { id: "push" } }]);
    const on = db();
    const to = await openStore(on);
    await to.write([row("cardio", "c1"), row("cardio-you", "you"), row("routine", "other")]);
    await replaceAll(on, await copyOf(from));
    const after = await openStore(on);
    expect(await after.list("cardio")).toEqual([{ id: "c1" }]);
    expect(await after.get("cardio-you" as Kind, "you")).toEqual({ id: "you" });
    expect(await after.list("routine")).toEqual([{ id: "push" }]);
  });

  test("from before cardio leaves the routines of cardio too, and one with some brings its own", async () => {
    const from = await openStore(db());
    await from.write([{ kind: "routine", id: "push", value: { id: "push" } }]);
    const on = db();
    const to = await openStore(on);
    await to.write([
      row("cardio-routine", "easy"),
      row("cardio-draft", "new"),
      row("cardio", "c1"),
    ]);
    await replaceAll(on, await copyOf(from));
    const after = await openStore(on);
    expect(await after.list("cardio-routine")).toEqual([{ id: "easy" }]);
    expect(await after.list("cardio-draft")).toEqual([{ id: "new" }]);

    await from.write([row("cardio-routine", "easy"), row("cardio-routine", "long")]);
    await replaceAll(on, await copyOf(from));
    const last = await openStore(on);
    expect(await last.list("cardio-routine")).toEqual([{ id: "easy" }, { id: "long" }]);
    expect(await last.list("cardio-draft")).toEqual([]);
    expect(await last.list("cardio")).toEqual([{ id: "c1" }]);
  });

  test("keeps a row of a kind that a newer version added", async () => {
    const from = await openStore(db());
    await from.write([row("cardio-shoes", "s1")]);
    const on = db();
    await openStore(on);
    await replaceAll(on, await copyOf(from));
    const after = await openStore(on);
    expect(await after.list("cardio-shoes" as Kind)).toEqual([{ id: "s1" }]);
    expect(await after.list("workout")).toEqual([]);
  });
});

describe("one workout at a time", () => {
  test("cardio stops a lift and an empty swim, also after the app was killed", async () => {
    const t = setup();
    await t.cardio.start({ id: "tread-walk-20m" }, today());
    const again = setup(t.store);
    expect(await again.workout.start(lift, today(), [])).toMatchObject({ state: "running" });
    expect(
      await again.workout.begin({ session: { id: "s", name: "Swim" }, pool: {} } as never),
    ).toMatchObject({ state: "running" });
    await again.cardio.discard();
    expect(await again.workout.start(lift, today(), [])).toEqual({ state: "started" });
  });

  test("a lift stops cardio, also after the app was killed", async () => {
    const t = setup();
    await t.workout.start(lift, today(), []);
    const again = setup(t.store);
    expect(await again.cardio.start({ machine: "tread" }, today())).toEqual({
      state: "running",
      name: "Push",
    });
  });

  test("a finished cardio workout is neither a lift nor a swim", async () => {
    const t = setup();
    await doCardio(t);
    expect(await t.store.list("workout")).toEqual([]);
    expect(await t.store.get("running", "current")).toBeNull();
    expect(await t.store.list("cardio")).toHaveLength(1);
  });
});

describe("the body", () => {
  test("delete takes back what the pain marked, and Undo marks it again", async () => {
    const t = setup();
    const uid = await doCardio(t, "tread-walk-20m", "shoulder");
    expect(await hurting(t)).toContain("front-delts");
    const undo = await t.cardio.remove(uid);
    expect(await hurting(t)).toEqual([]);
    await undo.undo();
    expect(await hurting(t)).toContain("front-delts");
    expect(await t.cardio.list()).toHaveLength(1);
  });

  test("delete takes back a pain told in the middle too", async () => {
    const t = setup();
    await t.cardio.start({ id: "tread-walk-20m" }, today());
    wait(3);
    await t.cardio.hurt("knee", "little");
    wait(10);
    const uid = (await t.cardio.running())!.running.uid;
    await t.cardio.finish(uid);
    await t.cardio.remove(uid);
    expect(await hurting(t)).toEqual([]);
  });

  test("delete leaves a mark that something else set, before or after", async () => {
    const t = setup();
    const now = { day: today(), at: new Date().toISOString() };
    await t.body.mark(["front-delts"], "hurt", now);
    const uid = await doCardio(t, "tread-walk-20m", "shoulder");
    await t.cardio.remove(uid);
    expect(await hurting(t)).toEqual(["front-delts"]);

    const later = await doCardio(t, "tread-walk-20m", "knee");
    wait(1);
    await t.cardio.start({ id: "tread-walk-10m" }, today());
    await t.cardio.hurt("knee", "little");
    await t.cardio.discard();
    await t.cardio.remove(later);
    expect(await hurting(t)).toEqual(expect.arrayContaining(["quads", "hamstrings"]));
  });

  test("a pain stays from the next day on", async () => {
    const t = setup();
    const uid = await doCardio(t, "tread-walk-20m", "knee");
    wait(24 * 60);
    await t.cardio.remove(uid);
    expect(await hurting(t)).toContain("quads");
  });

  test("hard cardio leaves the legs not rested, and an easy walk does not", async () => {
    const t = setup();
    await doCardio(t, "tread-walk-20m");
    expect((await t.body.read("2026-12-29")).tired).toEqual({});
    const hard = setup();
    await hard.store.write([
      {
        kind: "cardio",
        id: "h",
        value: {
          ...{ uid: "h", id: "bike-x", name: "Hard bike", machine: "bike", date: today() },
          ...{ day: Date.parse(today()) / 86_400_000, feel: "hard", done: 1800 },
          steps: [{ sec: 1800, effort: 4 }],
        },
      },
    ]);
    const { tired } = await hard.body.read(today());
    expect(tired.quads).toEqual({ daysLeft: expect.any(Number), from: "Hard bike" });
    expect(tired.chest).toBeUndefined();
  });

  test("cardio sees an injury and a leg day of the app", async () => {
    const t = setup();
    await t.body.addInjury({
      ...{ area: "knee", side: "left", cleared: null },
      from: { day: today(), at: new Date().toISOString() },
    });
    expect(await t.cardio.today(today(), "row")).toMatchObject({
      line: "Your knee is injured, so no rowing today.",
    });
  });

  test("a routine that an injury moves to another machine isn't called after the routine", async () => {
    const t = setup();
    await t.body.addInjury({
      ...{ area: "shoulder", side: "right", cleared: null },
      from: { day: today(), at: new Date().toISOString() },
    });
    await t.cardio.start({ machine: "row", name: "My row" }, today());
    const { session } = (await t.cardio.running())!.running;
    expect(session.machine).toBe("tread");
    expect(session.name).not.toBe("My row");
  });

  test("the name of a routine stays after a little hurt", async () => {
    const t = setup();
    await t.cardio.start({ machine: "tread", name: "My run" }, today());
    wait(2);
    await t.cardio.hurt("knee", "little");
    const { running } = (await t.cardio.running())!;
    expect(running.eased).toBe(true);
    expect(running.session.name).toBe("My run");
  });

  const moment = () => ({ day: today(), at: new Date().toISOString() });
  const DAY = 24 * 60;
  const bike = async (t: T) => {
    const offer = await t.cardio.today(today(), "bike");
    return "min" in offer! ? offer.min : 0;
  };
  /* a few rides, so that the machine isn't new */
  async function rider() {
    const t = setup();
    await doCardio(t, "bike-easy20");
    wait(DAY);
    await doCardio(t, "bike-easy20");
    wait(DAY);
    return { t, full: await bike(t) };
  }

  test("a healed knee starts cardio lower, and Undo of healed needs no repair", async () => {
    const { t, full } = await rider();
    await t.body.addInjury({ area: "knee", side: "left", cleared: null, from: moment() });
    wait(DAY);
    const injured = await bike(t);
    const undo = await t.body.healed("knee", "left", moment());
    wait(DAY);
    expect(await bike(t)).toBeLessThan(full);
    await undo.undo();
    expect(await bike(t)).toBe(injured);
  });

  test("a pain from lifting that is over starts cardio lower too", async () => {
    const { t, full } = await rider();
    await t.body.mark(["quads"], "hurt", moment());
    wait(DAY);
    await t.body.unmark(["quads"], moment());
    wait(DAY);
    expect(await bike(t)).toBeLessThan(full);
  });

  test("the mark of a pain from cardio doesn't count a second time", async () => {
    const { t, full } = await rider();
    await doCardio(t, "bike-easy20", "knee");
    for (const days of [20, 20, 17]) {
      wait(days * DAY);
      await doCardio(t, "bike-easy20");
    }
    await t.body.unmark(["quads", "hamstrings"], moment());
    wait(DAY);
    expect(await bike(t)).toBe(full);
  });

  test("but it counts when lifting said it too", async () => {
    const { t, full } = await rider();
    await doCardio(t, "bike-easy20", "knee");
    for (const days of [20, 20, 17]) {
      wait(days * DAY);
      await doCardio(t, "bike-easy20");
    }
    await t.store.write(
      ["quads"].map((m) => ({ kind: "setting" as Kind, id: `said-hurts-${m}`, value: today() })),
    );
    await t.body.unmark(["quads", "hamstrings"], moment());
    wait(DAY);
    expect(await bike(t)).toBeLessThan(full);
  });
});

test("a pain from lifting that is over by itself opens the machine again", async () => {
  const t = setup();
  const at = { day: today(), at: new Date().toISOString() };
  await t.body.mark(musclesOf("shoulder"), "hurt", at);
  const line = "Your shoulder hurts, so no rowing today.";
  expect(await t.cardio.today(today(), "row")).toMatchObject({
    session: { machine: "tread" },
    line,
  });
  wait(23 * 24 * 60);
  // Nothing was written, so the mark is still open in the store
  expect(await hurting(t)).toContain("front-delts");
  expect(await t.cardio.today(today(), "row")).toMatchObject({ session: { machine: "row" } });
});

describe("one rule for a pain in lifting and cardio", () => {
  const DAY = 24 * 60;
  const moment = () => ({ day: today(), at: new Date().toISOString() });
  const marked = async (t: T) => (await t.body.read(today())).marks.map((m) => m.muscle);

  test("a pain in cardio is marked again after the old one ended by itself", async () => {
    const t = setup();
    await t.body.mark(["quads"], "hurt", moment());
    wait(30 * DAY);
    expect(await marked(t)).toEqual([]);
    await doCardio(t, "bike-easy20", "knee");
    wait(DAY);
    expect(await marked(t)).toContain("quads");
  });

  test("a pain that is said again in cardio lasts from then on", async () => {
    const t = setup();
    await doCardio(t, "bike-easy20", "knee");
    wait(19 * DAY);
    await doCardio(t, "bike-easy20", "knee");
    wait(3 * DAY);
    expect(await marked(t)).toContain("quads");
  });

  test("two good rides without pain end it for the muscles they train", async () => {
    const t = setup();
    await doCardio(t, "bike-easy20", "knee");
    for (let ride = 0; ride < 2; ride++) {
      wait(DAY);
      await doCardio(t, "bike-easy20");
    }
    expect(await marked(t)).toEqual(["hamstrings"]);
  });

  test("a walk is too light to end it", async () => {
    const t = setup();
    await doCardio(t, "bike-easy20", "knee");
    for (let walk = 0; walk < 3; walk++) {
      wait(DAY);
      await doCardio(t);
    }
    expect(await marked(t)).toContain("quads");
  });

  test("a knee that the workout doesn't keep still gets the way back", async () => {
    const t = setup();
    for (let ride = 0; ride < 3; ride++) {
      await doCardio(t, "bike-easy30");
      wait(DAY);
    }
    const full = async () => {
      const offer = await t.cardio.today(today(), "bike");
      return offer.state === "offer" ? offer.min : 0;
    };
    const before = await full();
    await t.cardio.start({ id: "bike-easy30" }, today());
    wait(10);
    await t.cardio.hurt("knee", "little");
    wait(25);
    const run = (await t.cardio.running())!;
    await t.cardio.finish(run.running.uid, { feel: null, hurt: "shoulder" });
    wait(DAY);
    await t.body.unmark(musclesOf("knee"), moment());
    await t.body.unmark(musclesOf("shoulder"), moment());
    wait(DAY);
    expect(await full()).toBeLessThan(before);
  });
});
