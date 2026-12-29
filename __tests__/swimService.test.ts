import { byId } from "../src/catalog/types";
import { PARTS } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import { routineExercise, type Routine } from "../src/core/routineTypes";
import type { SwimRow } from "../src/core/swimNow";
import { liveBody } from "../src/services/liveBody";
import { liveSwims } from "../src/services/liveSwims";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const NOW = "2026-12-27T10:00:00.000Z";
const alarm = { set: jest.fn(), exact: jest.fn(), openExactSettings: jest.fn() };

/** What an injured shoulder gets before a comeback: the first stage, with its meters. */
const FIRST_STAGE: PoolPartId[] = ["easy", "backkick", "egg", "wallkick"];
const FIRST_METERS = 200;

const part = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});
const swimOf = (parts: PoolPart[], sport: "swim" | "polo" = "swim"): Routine => ({
  ...{ id: "s1", name: "Evening", folder: null, sport, place: "team", parts },
});
const hard = swimOf([
  part("easy", { repeats: 2, meters: 50 }),
  part("steady", { repeats: 4, meters: 50 }),
  part("fly", { repeats: 4, meters: 25 }),
  part("kick", { repeats: 4, meters: 50 }),
]);
const polo = swimOf([part("easy"), part("pass"), part("shoot"), part("egg")], "polo");

const lift: Routine = {
  ...{ id: "l1", name: "Upper", folder: null, sport: "lift" },
  exercises: [routineExercise(byId("barbell-bench-press")!)],
};

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

function services(on: LocalStore = store) {
  const body = liveBody(on, mockExercises());
  const workout = liveWorkout(on, body, alarm);
  return { body, workout, swims: liveSwims(on, body, workout) };
}
type Services = ReturnType<typeof services>;

const injure = ({ body }: Services) =>
  body.addInjury({
    area: "shoulder",
    side: "left",
    cleared: null,
    from: { day: TODAY, at: NOW },
  });
const heal = ({ body }: Services) => body.healed("shoulder", "left", { day: TODAY, at: NOW });

beforeEach(async () => {
  jest.useFakeTimers({ now: Date.parse(NOW) });
  db = createRawTestDb();
  store = await openStore(db);
  await services().swims.set({ level: 400 });
});
afterEach(() => {
  jest.useRealTimers();
  db.close();
});

async function started(routine: Routine = hard) {
  const all = services();
  expect(await all.swims.start(routine, TODAY, false)).toEqual({ state: "started" });
  return all;
}
const rowsOf = async ({ swims }: Services) => (await swims.running(TODAY))!;

const shown = (rows: SwimRow[]) => rows.map(({ now }) => now && { ...now });
const ids = (rows: SwimRow[]) => rows.flatMap(({ now }) => (now ? [now.part] : []));
const meters = (rows: SwimRow[]) =>
  rows.reduce((sum, { now }) => sum + (now ? now.repeats * (now.meters ?? 0) : 0), 0);
/** With every card ticked as far as it goes. */
const most = (rows: (SwimRow & { of: number })[]) =>
  rows.reduce((sum, { now, of }) => sum + (now ? of * (now.meters ?? 0) : 0), 0);

function expectFirstStage(rows: SwimRow[]) {
  expect(ids(rows).filter((id) => !FIRST_STAGE.includes(id))).toEqual([]);
  expect(meters(rows)).toBeLessThanOrEqual(FIRST_METERS);
}

describe("one of the two runs", () => {
  test("a swim can't start while a workout runs", async () => {
    const all = services();
    await all.workout.start(lift, TODAY, []);
    expect(await all.swims.start(hard, TODAY, false)).toEqual({ state: "running", name: "Upper" });
    expect(await all.swims.running(TODAY)).toBeNull();
  });

  test("a workout can't start while a swim runs", async () => {
    const all = await started();
    expect(await all.workout.start(lift, TODAY, [])).toEqual({
      state: "running",
      name: "Evening",
    });
    expect(all.workout.running()?.pool?.parts).toHaveLength(4);
  });

  test("a second swim says what runs, also after a restart", async () => {
    await started();
    const again = services(await openStore(db));
    expect(await again.swims.start(polo, TODAY, false)).toEqual({
      state: "running",
      name: "Evening",
    });
  });

  test("the row has no exercises and the plan as it is written", async () => {
    const all = await started();
    const row = all.workout.running()!;
    expect(row.session).toMatchObject({ name: "Evening", exercises: [], rest: null });
    expect(row.sport).toBe("swim");
    expect(row.pool).toMatchObject({ parts: (hard as { parts: PoolPart[] }).parts, done: {} });
  });

  test("a lift has no plan of a swim", async () => {
    const all = services();
    await all.workout.start(lift, TODAY, []);
    expect(all.workout.running()?.pool).toBeNull();
    expect(await all.swims.running(TODAY)).toBeNull();
  });

  test("a lift is no swim", async () => {
    await expect(services().swims.start(lift, TODAY, false)).rejects.toThrow("swim");
  });
});

describe("an injured shoulder", () => {
  test("shows and starts nothing but the first stage", async () => {
    for (const routine of [hard, polo] as Extract<Routine, { sport: "swim" | "polo" }>[]) {
      const all = services();
      await injure(all);
      const plan = { parts: routine.parts, place: "team" as const, noCornerFrom: null };
      const before = await all.swims.show({ ...plan, asPlanned: [], accepted: {} }, TODAY);
      await all.swims.start(routine, TODAY, false);
      const rows = await rowsOf(all);
      expectFirstStage(before);
      expectFirstStage(rows);
      expect(shown(rows)).toEqual(shown(before));
      expect(most(rows)).toBeLessThanOrEqual(FIRST_METERS);
      await all.workout.discard();
    }
  });

  test("Do as planned gives no butterfly, throw or shot", async () => {
    const all = services();
    await injure(all);
    await all.swims.start(polo, TODAY, false);
    for (let index = 0; index < 4; index++) await all.swims.keep(index);
    expectFirstStage(await rowsOf(all));
  });

  test("marked in the middle, the open parts change and the ticked one stays", async () => {
    const all = await started();
    await all.swims.tick(1, 4, TODAY);
    const before = await rowsOf(all);
    await injure(all);
    const after = await rowsOf(all);
    expect(after[1]!.now).toEqual(before[1]!.now);
    expect(after[1]!.ticked).toBe(4);
    const open = after.filter((_, i) => i !== 1);
    expect(ids(open).filter((id) => !FIRST_STAGE.includes(id))).toEqual([]);
    // What was swum counts, so nothing more is swum than the stage has left
    expect(meters(open)).toBe(0);

    await heal(all);
    expect(shown(await rowsOf(all))).toEqual(shown(before));
  });

  test("after some repeats, the rest of a forbidden part can't be ticked", async () => {
    const all = await started();
    await all.swims.tick(1, 1, TODAY);
    await injure(all);
    const rows = await rowsOf(all);
    expect(rows[1]).toMatchObject({ ticked: 1, of: 1, now: { part: "steady", repeats: 1 } });
    await all.swims.tick(1, 4, TODAY);
    expect(all.workout.running()!.pool!.done[1]!.repeats).toBe(1);
    expectFirstStage((await rowsOf(all)).filter((_, i) => i !== 1));

    await heal(all);
    expect((await rowsOf(all))[1]).toMatchObject({ ticked: 1, of: 4 });
  });

  test("a partly ticked part makes no other part longer", async () => {
    const half = part("easy", { repeats: 4, meters: 50 });
    const all = services();
    await injure(all);
    await all.swims.start(swimOf([half, half]), TODAY, false);
    const start = await rowsOf(all);
    expect(meters(start)).toBe(FIRST_METERS);
    await all.swims.tick(0, 1, TODAY);
    const rows = await rowsOf(all);
    expect(rows[1]!.now).toEqual(start[1]!.now);
    expect(rows[0]).toMatchObject({ ticked: 1, of: start[0]!.now!.repeats });
    await all.swims.tick(0, rows[0]!.of, TODAY);
    expect(meters(await rowsOf(all))).toBe(FIRST_METERS);
  });

  test("a tick is never more than the card has", async () => {
    const all = services();
    await injure(all);
    await all.swims.start(swimOf([part("easy", { repeats: 8, meters: 50 })]), TODAY, false);
    await all.swims.tick(0, 8, TODAY);
    const rows = await rowsOf(all);
    expect(meters(rows)).toBe(FIRST_METERS);
    expect(all.workout.running()!.pool!.done[0]!.repeats).toBe(4);
  });
});

describe("a yes counts for one injury", () => {
  const knee = ({ body }: Services, at: string) =>
    body.addInjury({ area: "knee", side: "left", cleared: null, from: { day: TODAY, at } });

  test("healed and marked again on the same side, it asks again", async () => {
    const all = services();
    await all.swims.start(swimOf([part("egg")]), TODAY, false);
    await knee(all, NOW);
    expect((await rowsOf(all))[0]!.ask).toContain("left knee");
    await all.swims.keep(0);
    expect((await rowsOf(all))[0]).toMatchObject({ ask: null, now: { part: "egg" } });
    await all.body.healed("knee", "left", { day: TODAY, at: NOW });
    await knee(all, "2026-12-27T11:00:00.000Z");
    const [again] = await rowsOf(all);
    expect(again!.ask).toContain("left knee");
    expect(again!.now?.part).not.toBe("egg");
  });

  test("a pain taken off and marked again asks again", async () => {
    const all = services();
    await all.swims.start(swimOf([part("egg")]), TODAY, false);
    const hurts = (at: string) => all.body.mark(["quads"], "hurt", { day: TODAY, at });
    await hurts(NOW);
    await all.swims.keep(0);
    expect((await rowsOf(all))[0]).toMatchObject({ ask: null, now: { part: "egg" } });
    await all.body.unmark(["quads"], { day: TODAY, at: NOW });
    await hurts("2026-12-27T11:00:00.000Z");
    expect((await rowsOf(all))[0]!.ask).toContain("legs");
  });

  test("what was swum and is closed now says so, so it is not shown as fine", async () => {
    const all = await started();
    await all.swims.tick(2, 4, TODAY);
    await all.swims.tick(2, 0, TODAY);
    expect((await rowsOf(all))[2]!.closed).toBeFalsy();
    await injure(all);
    expect((await rowsOf(all))[2]).toMatchObject({ ticked: 0, of: 4, closed: true });
  });
});

test("whatever is tapped, an injured shoulder gets no more, and no tick gets lost", async () => {
  // The same numbers in every run
  let seed = 7;
  const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  const all = services();
  await injure(all);
  await all.swims.set({ noBallOn: TODAY });
  for (const routine of [hard, polo, swimOf([part("easy"), part("easy"), part("egg")])]) {
    await all.swims.start(routine, TODAY, false);
    const ticks = new Map<number, number>();
    for (let step = 0; step < 40; step++) {
      const rows = await rowsOf(all);
      const index = next(rows.length);
      const action = next(4);
      if (action === 0) await all.swims.keep(index);
      else if (action === 1) await all.swims.notHere(index);
      else {
        const repeats = next(rows[index]!.of + 3);
        await all.swims.tick(index, repeats, TODAY);
        // A card without repeats today can't be ticked, and 0 takes a tick out
        if (rows[index]!.of > 0) ticks.set(index, Math.min(repeats, rows[index]!.of));
      }
      const after = await rowsOf(all);
      expectFirstStage(after);
      expect(most(after)).toBeLessThanOrEqual(FIRST_METERS);
      ticks.forEach((repeats, i) => expect(after[i]!.ticked).toBe(repeats));
    }
    await all.workout.discard();
  }
});

describe("ticks", () => {
  test("an untick takes it out", async () => {
    const all = await started();
    const before = await rowsOf(all);
    await all.swims.tick(3, 2, TODAY);
    await all.swims.tick(3, 0, TODAY);
    expect(all.workout.running()!.pool!.done).toEqual({});
    expect(await rowsOf(all)).toEqual(before);
  });

  test("two quick ticks are both kept", async () => {
    const all = await started();
    await Promise.all([all.swims.tick(0, 2, TODAY), all.swims.tick(3, 4, TODAY)]);
    const saved = (await services(await openStore(db)).workout.resume(), await rowsOf(all));
    expect(saved.map(({ ticked }) => ticked)).toEqual([2, 0, 0, 4]);
  });

  test("a part that went into a ticked card doesn't come back", async () => {
    const all = services();
    await injure(all);
    const legs = swimOf([part("kick", { repeats: 2 }), part("jump"), part("scissor")]);
    await all.swims.start(legs, TODAY, false);
    const rows = await rowsOf(all);
    const gone = rows.findIndex(({ joined }) => joined !== null);
    expect(gone).toBeGreaterThan(-1);
    const card = rows[gone]!.joined!;
    await all.swims.tick(card, rows[card]!.of, TODAY);
    await heal(all);
    expect((await rowsOf(all))[gone]).toMatchObject({ now: null, joined: card });
    await all.swims.tick(card, 0, TODAY);
    expect(all.workout.running()!.pool!.done).toEqual({});
  });

  test("survive a restart", async () => {
    const all = await started();
    await all.swims.tick(1, 3, TODAY);
    const before = await rowsOf(all);
    const again = services(await openStore(db));
    expect(await again.workout.resume()).toBe("resumed");
    expect(await rowsOf(again)).toEqual(before);
  });

  test("survive a stop between two writes", async () => {
    let writes = 0;
    const stopping: LocalStore = {
      ...store,
      write: async (changes) => {
        writes += 1;
        if (writes > 2) throw new Error("stopped");
        return store.write(changes);
      },
    };
    const all = services(stopping);
    await all.swims.start(hard, TODAY, false);
    await all.swims.tick(0, 2, TODAY);
    await all.swims.tick(1, 4, TODAY);
    const again = services(await openStore(db));
    expect(await again.workout.resume()).toBe("resumed");
    expect((await rowsOf(again)).map(({ ticked }) => ticked)).toEqual([2, 0, 0, 0]);
  });
});

describe("Not possible here", () => {
  const deep = swimOf([part("easy"), part("egg"), part("eggmove"), part("jump"), part("kside")]);

  test("changes the parts from this one on, never more than 50 m longer", async () => {
    for (let index = 0; index < 5; index++) {
      const all = await started(deep);
      const before = await rowsOf(all);
      const { undo } = await all.swims.notHere(index);
      const rows = await rowsOf(all);
      expect(meters(rows)).toBeLessThanOrEqual(meters(before) + 50);
      if (index === 1) expect(rows[1]!.now?.part).not.toBe("egg");
      await undo();
      expect(await rowsOf(all)).toEqual(before);
      await all.workout.discard();
    }
  });

  test("also takes back a part that was kept as planned", async () => {
    const all = await started(deep);
    await all.swims.notHere(1);
    await all.swims.keep(1);
    expect((await rowsOf(all))[1]!.now?.part).toBe("egg");
    await all.swims.notHere(1);
    expect((await rowsOf(all))[1]!.now?.part).not.toBe("egg");
  });
});

describe("Do as planned", () => {
  test("keeps a part without the ball, and an undo takes it back", async () => {
    const all = services();
    await all.swims.set({ noBallOn: TODAY });
    await all.swims.start(polo, TODAY, false);
    expect((await rowsOf(all))[1]!.now?.part).not.toBe("pass");
    const { undo } = await all.swims.keep(1);
    expect((await rowsOf(all))[1]!.now?.part).toBe("pass");
    await undo();
    expect((await rowsOf(all))[1]!.now?.part).not.toBe("pass");
  });

  test("says yes to the question, and a later injury still closes the part", async () => {
    const all = services();
    await all.body.mark(["quads"], "hurt", { day: TODAY, at: NOW });
    await all.swims.start(hard, TODAY, false);
    expect((await rowsOf(all))[3]!.ask).toMatch("Do it anyway?");
    await all.swims.keep(3);
    expect((await rowsOf(all))[3]!.now?.part).toBe("kick");
    await injure(all);
    expectFirstStage(await rowsOf(all));
  });

  test("a tap without the ball doesn't let a later injury through", async () => {
    const all = services();
    await all.swims.set({ noBallOn: TODAY });
    await all.swims.start(polo, TODAY, false);
    await all.swims.keep(1);
    await injure(all);
    expectFirstStage(await rowsOf(all));
  });

  test("a ticked part takes no choice", async () => {
    const all = services();
    await all.body.mark(["quads"], "hurt", { day: TODAY, at: NOW });
    await all.swims.start(hard, TODAY, false);
    await all.swims.tick(3, 1, TODAY);
    await all.swims.keep(3);
    expect(all.workout.running()!.pool!.accepted).toEqual({});
  });

  test("discarding forgets the choices", async () => {
    const all = services();
    await all.swims.set({ noBallOn: TODAY });
    await all.swims.start(polo, TODAY, false);
    const before = await rowsOf(all);
    await all.swims.keep(1);
    await all.swims.notHere(0);
    await all.swims.tick(0, 1, TODAY);
    await all.workout.discard();
    await all.swims.start(polo, TODAY, false);
    expect(await rowsOf(all)).toEqual(before);
    expect(all.workout.running()!.pool).toMatchObject({
      ...{ asPlanned: [], accepted: {}, done: {}, noCornerFrom: null },
    });
  });
});

test("a one-off swim of backstroke is backstroke in the log", async () => {
  const all = services();
  await all.swims.start(swimOf([part("back")]), TODAY, false);
  expect(all.workout.running()).toMatchObject({ routineId: null, sport: "swim" });
  await all.swims.tick(0, 1, TODAY);
  expect(all.workout.running()!.pool!.done[0]!.now?.part).toBe("back");
});

test("only the easy parts today", async () => {
  const all = services();
  await all.swims.start(hard, TODAY, true);
  expect(ids(await rowsOf(all))).toEqual(["easy"]);
});

test("a swim with no part left doesn't start", async () => {
  const all = services();
  expect(await all.swims.start(swimOf([part("fly")]), TODAY, true)).toEqual({
    state: "left-out",
    items: [],
  });
  expect(all.workout.running()).toBeNull();
});

describe("what is swum stays swum", () => {
  const lower = async (all: Services, to: number) => {
    await all.swims.tick(1, to, TODAY);
    return (await rowsOf(all))[1]!;
  };
  const hurtArm = ({ body }: Services) =>
    body.mark(["front-delts"], "hurt", { day: TODAY, at: NOW });

  test.each([
    ["an injury", 1, injure],
    ["an injury", 0, injure],
    ["a pain", 1, hurtArm],
    ["a pain", 0, hurtArm],
  ])("lowered after %s to %i, it can be ticked up again and no higher", async (_, low, mark) => {
    const all = await started();
    await all.swims.tick(1, 3, TODAY);
    await mark(all);
    const card = await lower(all, low);
    expect(card).toMatchObject({ ticked: low, of: 3, ask: null, now: { part: "steady" } });
    expect(card.now!.repeats).toBe(low);
    await all.swims.keep(1);
    expect(all.workout.running()!.pool!.accepted).toEqual({});
    const open = (await rowsOf(all)).filter((_, i) => i !== 1);
    if (mark === injure) expectFirstStage(open);
    else expect(ids(open)).not.toContain("steady");
    const again = services(await openStore(db));
    await again.workout.resume();
    await again.swims.tick(1, 9, TODAY);
    expect((await rowsOf(again))[1]).toMatchObject({ ticked: 3, of: 3 });
    expect(again.workout.running()!.pool!.done[1]).toMatchObject({ repeats: 3 });
  });

  test("an untick without a mark opens the part as before", async () => {
    const all = await started();
    const before = await rowsOf(all);
    await all.swims.tick(1, 2, TODAY);
    await all.swims.tick(1, 0, TODAY);
    expect(await rowsOf(all)).toEqual(before);
    await injure(all);
    expect((await rowsOf(all))[1]).toMatchObject({ ticked: 0, of: 2, now: { part: "steady" } });
    await heal(all);
    expect(await rowsOf(all)).toEqual(before);
  });

  test("a part that went into the card goes back into it", async () => {
    const all = services();
    await injure(all);
    const legs = swimOf([part("kick", { repeats: 2 }), part("jump"), part("scissor")]);
    await all.swims.start(legs, TODAY, false);
    const rows = await rowsOf(all);
    const gone = rows.findIndex(({ joined }) => joined !== null);
    const card = rows[gone]!.joined!;
    await all.swims.tick(card, rows[card]!.of, TODAY);
    await all.body.mark(["quads"], "hurt", { day: TODAY, at: NOW });
    await all.swims.tick(card, 0, TODAY);
    const after = await rowsOf(all);
    expect(after[card]).toMatchObject({ ticked: 0, of: rows[card]!.of });
    expect(after[gone]).toMatchObject({ now: null, joined: card });
    await all.swims.tick(card, rows[card]!.of, TODAY);
    expect(all.workout.running()!.pool!.done[gone]).toMatchObject({ repeats: 0, joined: card });
  });
});

test("a running row from before this task is a lift", async () => {
  const all = services();
  await all.workout.start(lift, TODAY, []);
  const row = await store.row("running", "current");
  const { pool: _, ...old } = row!.value as Record<string, unknown>;
  await store.write([{ kind: "running", id: "current", value: old }]);
  const again = services(await openStore(db));
  expect(await again.workout.resume()).toBe("resumed");
  expect(await again.swims.running(TODAY)).toBeNull();
  await again.swims.tick(0, 1, TODAY);
  expect(await again.swims.start(hard, TODAY, false)).toEqual({ state: "running", name: "Upper" });
});

test.each([
  ["two swims", "swim", "swim"],
  ["a swim and a workout", "swim", "lift"],
  ["a workout and a swim", "lift", "swim"],
])("of %s started at the same moment only one runs", async (_, first, second) => {
  const all = services();
  const start = (sport: string) =>
    sport === "lift" ? all.workout.start(lift, TODAY, []) : all.swims.start(hard, TODAY, false);
  const results = await Promise.all([start(first), start(second)]);
  expect(results.map(({ state }) => state).sort()).toEqual(["running", "started"]);
});

test("a swim that starts while one is discarded starts", async () => {
  const all = await started();
  const [, result] = await Promise.all([
    all.workout.discard(),
    all.swims.start(polo, TODAY, false),
  ]);
  expect(result).toEqual({ state: "started" });
});

test("No ball today counts on that day only", async () => {
  const all = services();
  await all.swims.set({ noBallOn: "2026-12-26" });
  await all.swims.start(polo, TODAY, false);
  expect((await rowsOf(all))[1]!.now?.part).toBe("pass");
});

test("an undo from a discarded swim leaves the next one alone", async () => {
  const all = await started();
  const { undo } = await all.swims.notHere(2);
  await all.workout.discard();
  await all.swims.start(hard, TODAY, false);
  await all.swims.notHere(2);
  await undo();
  expect(all.workout.running()!.pool!.noCornerFrom).toBe(2);
});

test("Not possible here further down keeps the earlier one", async () => {
  const all = await started();
  await all.swims.notHere(1);
  await all.swims.notHere(3);
  expect(all.workout.running()!.pool!.noCornerFrom).toBe(1);
});

test("an injury after a yes needs a second one, also after a restart", async () => {
  const all = services();
  const injureArea = (on: Services, area: "knee" | "back") =>
    on.body.addInjury({ area, side: null, cleared: null, from: { day: TODAY, at: NOW } });
  await all.body.mark(["quads"], "hurt", { day: TODAY, at: NOW });
  await all.swims.start(hard, TODAY, false);
  await all.swims.keep(3);
  await injureArea(all, "knee");
  const again = services(await openStore(db));
  await again.workout.resume();
  await again.swims.notHere(0);
  expect((await rowsOf(again))[3]!.now?.part).not.toBe("kick");
});

describe("the amounts of a ticked part", () => {
  const meters100 = (old: PoolPart): PoolPart => ({ ...old, meters: 100, intensity: 100 });
  const meters25 = (old: PoolPart): PoolPart => ({ ...old, meters: 25, intensity: 50 });

  test("are corrected both ways, survive a restart, and go with the tick", async () => {
    const all = await started();
    const before = (await rowsOf(all))[1]!.now;
    await all.swims.tick(1, 4, TODAY);
    await all.swims.correctPart(1, meters25, TODAY);
    await all.swims.correctPart(1, meters100, TODAY);
    const again = services();
    await again.workout.resume();
    const [, card] = await rowsOf(again);
    expect(card).toMatchObject({ ticked: 4, of: 4, now: { meters: 100, intensity: 100 } });
    await again.swims.tick(1, 0, TODAY);
    expect((await rowsOf(again))[1]).toMatchObject({ ticked: 0, of: 4, now: before });
    await again.swims.tick(1, 4, TODAY);
    expect((await rowsOf(again))[1]!.now).toEqual(before);
  });

  test("of a part with some repeats done are shown as they were corrected", async () => {
    const all = await started();
    await all.swims.tick(1, 1, TODAY);
    await all.swims.correctPart(1, (old) => ({ ...old, intensity: 90, restSeconds: 60 }), TODAY);
    expect((await rowsOf(all))[1]).toMatchObject({
      ...{ ticked: 1, of: 4 },
      now: { intensity: 90, restSeconds: 60 },
    });
  });

  test("get no more than was ticked with an injury, and open nothing", async () => {
    const all = await started();
    await all.swims.tick(1, 1, TODAY);
    const { meters: far, intensity } = (await rowsOf(all))[1]!.now!;
    await injure(all);
    await all.swims.correctPart(1, meters25, TODAY);
    expect((await rowsOf(all))[1]!.now).toMatchObject({ meters: 25, intensity: 50 });
    await all.swims.correctPart(1, meters100, TODAY);
    const rows = await rowsOf(all);
    expect(all.workout.running()!.pool!.done[1]!.now).toMatchObject({ meters: far });
    expect(all.workout.running()!.pool!.done[1]!.now!.intensity).toBe(intensity ?? 70);
    expect(rows[1]!.ticked).toBe(1);
    await all.swims.tick(1, 4, TODAY);
    expect((await rowsOf(all))[1]!.ticked).toBe(1);
    expectFirstStage((await rowsOf(all)).filter((_, i) => i !== 1));
  });

  test("of an open part stay with changePart", async () => {
    const all = await started();
    const before = await rowsOf(all);
    await all.swims.correctPart(1, meters25, TODAY);
    expect(await rowsOf(all)).toEqual(before);
  });
});
