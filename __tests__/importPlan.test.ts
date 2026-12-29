import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { byId } from "../src/catalog/types";
import type { PlanDraft } from "../src/core/planFile";
import { routineExercise, type Routine } from "../src/core/routineTypes";
import type { Plan } from "../src/core/week";
import { livePlan } from "../src/services/livePlan";
import { liveRoutines } from "../src/services/liveRoutines";
import type { PlanServices } from "../src/services/planTypes";
import type { RoutineServices } from "../src/services/routinesTypes";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createFileTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const today = "2026-12-28";
const lift = (id: string): Routine => ({
  id,
  name: id,
  folder: null,
  sport: "lift",
  exercises: [routineExercise(byId("plank")!)],
});
const swim: Routine = { id: "swim", name: "swim", folder: null, sport: "swim", parts: [] };
const four = [lift("upper"), lift("lower"), swim, lift("arms")];
const old: Plan = {
  start: "2026-12-01",
  order: ["push", "pull"],
  daysPerWeek: 2,
  mode: "fixed",
  weekday: { push: 1, pull: 3 },
};
const draft = (mode: Plan["mode"], sessions: [string, number | null][]): PlanDraft => ({
  name: "Winter",
  note: "",
  mode,
  sessions: sessions.map(([routineId, weekday]) => ({ routineId, weekday })),
});
const weekly = draft("fixed", [
  ["lower", 2],
  ["upper", 0],
  ["swim", 4],
  ["arms", 6],
]);

let folder: string;
let db: Awaited<ReturnType<typeof createFileTestDb>>;
let store: LocalStore;
let plan: PlanServices;
let routines: RoutineServices;
const realFetch = globalThis.fetch;
const fetch = jest.fn();
beforeEach(async () => {
  globalThis.fetch = fetch;
  folder = mkdtempSync(join(tmpdir(), "import-"));
  db = await createFileTestDb(join(folder, "store.db"));
  store = await openStore(db);
  plan = livePlan(store);
  routines = liveRoutines(store);
  await routines.save(lift("push"));
  await routines.save(lift("pull"));
  await plan.write(old);
});
afterEach(() => {
  db.close();
  rmSync(folder, { recursive: true });
  globalThis.fetch = realFetch;
  expect(fetch).not.toHaveBeenCalled();
});

const dump = () => db.all("SELECT * FROM store_rows ORDER BY kind, id");
const ids = async () => (await routines.list()).map(({ id }) => id).sort();
const all = ["arms", "lower", "pull", "push", "swim", "upper"];

it("saves the routines and the plan, and keeps the old routines", async () => {
  const before = await routines.list();
  const given = structuredClone(four);
  const using = plan.bringIn(given, weekly, today);
  given.pop();
  await using;

  expect(await plan.read()).toEqual({
    start: today,
    order: ["lower", "upper", "swim", "arms"],
    daysPerWeek: 4,
    mode: "fixed",
    weekday: { lower: 2, upper: 0, swim: 4, arms: 6 },
  });
  const now = await routines.list();
  expect(now).toHaveLength(6);
  expect(now).toEqual(
    expect.arrayContaining([...before, ...four.map((one) => ({ ...one, folder: "Winter" }))]),
  );
});

it("changes nothing when any part of the write fails", async () => {
  await plan.chooseToday({ date: today, routineId: "pull" });
  const before = await dump();
  const { transaction } = db;
  let isSaved = false;
  let failures = 0;
  for (let after = 0; !isSaved; after++) {
    jest.spyOn(db, "transaction").mockImplementationOnce((task) =>
      transaction(async (tx) => {
        let left = after;
        return task({
          ...tx,
          run: async (sql, params) => {
            if (left === 0) throw new Error("disk full");
            left -= 1;
            return tx.run(sql, params);
          },
        });
      }),
    );
    try {
      await plan.bringIn(four, weekly, today);
      isSaved = true;
    } catch (error) {
      expect(String(error)).toContain("disk full");
      expect(await dump()).toEqual(before);
      failures += 1;
    }
  }
  // The plan, four routines and the choice for today
  expect(failures).toBeGreaterThanOrEqual(6);
  expect(await ids()).toEqual(all);
});

it.each([
  ["an old plan", old],
  ["no plan", null],
])("is the same as before with undo, after %s", async (_what, before) => {
  if (!before) await store.write([{ kind: "plan", id: "current", value: null }]);
  const choice = { date: today, routineId: "pull" };
  await plan.chooseToday(choice);
  const list = await routines.list();
  const { undo } = await plan.bringIn(four, weekly, today);
  expect(await plan.choice(today)).toBeNull();
  expect(await undo()).toBe(true);
  // A second tap on Undo
  expect(await undo()).toBe(true);
  expect(await plan.read()).toEqual(before);
  expect(await routines.list()).toEqual(list);
  expect(await plan.choice(today)).toEqual(choice);
});

it("undoes all or nothing", async () => {
  const { undo } = await plan.bringIn(four, weekly, today);
  const before = await dump();
  const { transaction } = db;
  jest.spyOn(db, "transaction").mockImplementationOnce((task) =>
    transaction(async (tx) => {
      await task(tx);
      throw new Error("disk full");
    }),
  );
  await expect(undo()).rejects.toThrow("disk full");
  expect(await dump()).toEqual(before);
  await undo();
  expect(await plan.read()).toEqual(old);
  expect(await ids()).toEqual(["pull", "push"]);
});

it.each([
  ["no plan", null],
  ["a plan without a day", draft("fixed", [])],
])("keeps the old plan with %s in the file", async (_what, none) => {
  const choice = { date: today, routineId: "pull" };
  await plan.chooseToday(choice);
  const { undo } = await plan.bringIn(four, none, today);
  expect(await plan.read()).toEqual(old);
  expect(await plan.choice(today)).toEqual(choice);
  expect(await ids()).toEqual(all);
  expect(await undo()).toBe(true);
  expect(await plan.read()).toEqual(old);
  expect(await ids()).toEqual(["pull", "push"]);
});

it.each([
  ["a plan", weekly],
  ["no plan", null],
])("has four routines after two taps with %s, and either undo works", async (_what, given) => {
  for (const which of [0, 1]) {
    const both = await Promise.all([
      plan.bringIn(four, given, today),
      plan.bringIn(four, given, today),
    ]);
    expect(await ids()).toEqual(all);
    await both[which]!.undo();
    expect(await plan.read()).toEqual(old);
    expect(await ids()).toEqual(["pull", "push"]);
  }
});

it("goes in again after an undo, and keeps an edited routine", async () => {
  const first = await plan.bringIn(four, weekly, today);
  const mine: Routine = { ...lift("arms"), name: "Mine", folder: "Winter" };
  await routines.save(mine);
  await first.undo();
  expect(await plan.read()).toEqual(old);
  expect(await ids()).toEqual(["arms", "pull", "push"]);

  const second = await plan.bringIn(four, weekly, today);
  expect(await ids()).toEqual(all);
  const list = await routines.list();
  expect(list.find(({ id }) => id === "arms")).toEqual(mine);
  expect(new Set(list.map((one) => one.folder))).toEqual(new Set([null, "Winter"]));
  await second.undo();
  expect(await plan.read()).toEqual(old);
  expect(await ids()).toEqual(["arms", "pull", "push"]);
});

it("keeps a workout and a newer plan with undo", async () => {
  const { undo } = await plan.bringIn(four, weekly, today);
  const workout = { id: "w", date: today, routineId: "upper" };
  await store.write([{ kind: "workout", id: "w", value: workout }]);
  const newer = {
    ...(await plan.read())!,
    order: ["upper", "push"],
    weekday: { upper: 1, push: 2 },
  };
  await plan.write(newer);
  expect(await undo()).toBe(false);
  expect(await store.get("workout", "w")).toEqual(workout);
  expect(await plan.read()).toEqual(newer);
  expect(await ids()).toEqual(["pull", "push", "upper"]);
});

it("says with undo that the old plan stays away after a routine was deleted", async () => {
  const { undo } = await plan.bringIn(four, weekly, today);
  await routines.remove("arms");
  const now = await plan.read();
  expect(await undo()).toBe(false);
  expect(await plan.read()).toEqual(now);
});

it("keeps both days of a routine as two routines", async () => {
  const twice = draft("fixed", [
    ["upper", 1],
    ["lower", 2],
    ["upper", 4],
    ["upper", 4],
  ]);
  const { undo } = await plan.bringIn([four[0]!, four[1]!], twice, today);
  await plan.bringIn([four[0]!, four[1]!], twice, today);
  const now = (await plan.read())!;
  const copy = now.order[2]!;
  expect(now.order).toEqual(["upper", "lower", copy]);
  expect(now.weekday).toEqual({ upper: 1, lower: 2, [copy]: 4 });
  expect(now.daysPerWeek).toBe(3);
  expect(await ids()).toEqual(["lower", "pull", "push", "upper", copy].sort());
  const upper: Routine = { ...four[0]!, folder: "Winter" };
  expect(await store.get("routine", copy)).toEqual({ ...upper, id: copy });

  await routines.save({ ...upper, id: copy, name: "Thursday" });
  expect(await store.get("routine", "upper")).toEqual(upper);
  await undo();
  expect(await plan.read()).toEqual(old);
  expect(await ids()).toEqual(["pull", "push", copy].sort());
});

it("goes in order with one routine many times, at most seven days a week", async () => {
  const order = ["upper", "lower", "upper", "lower", "upper", "lower", "upper", "arms"];
  const sessions = order.map((id): [string, null] => [id, null]);
  await plan.bringIn(four, draft("in-order", sessions), today);
  expect(await plan.read()).toEqual({
    start: today,
    order,
    daysPerWeek: 7,
    mode: "in-order",
    weekday: {},
  });
  expect(await ids()).toEqual(all);
});

it("has a folder of its own when there is one with the name", async () => {
  await routines.save({ ...lift("push"), folder: "Winter" });
  await plan.bringIn(four, weekly, today);
  expect((await store.get<Routine>("routine", "upper"))!.folder).toBe("Winter 2");
});

it("keeps the days a week and the folders that a copied plan says", async () => {
  const given = [{ ...lift("upper"), folder: "Mine" }, lift("lower")];
  const copied: PlanDraft = {
    ...draft("in-order", [
      ["upper", null],
      ["lower", null],
    ]),
    daysPerWeek: 3,
    keepsFolders: true,
  };
  await plan.bringIn(given, copied, today);
  expect(await plan.read()).toMatchObject({ daysPerWeek: 3 });
  expect(await routines.list()).toEqual(expect.arrayContaining(given));
});
