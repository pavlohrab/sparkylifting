import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import ts from "typescript";
import { byId } from "../src/catalog/types";
import { setsFor, startState } from "../src/core/programs";
import { routineExercise } from "../src/core/routineTypes";
import type { Routine } from "../src/core/routineTypes";
import { nextRoutine } from "../src/core/week";
import type { Plan } from "../src/core/week";
import { addLog } from "../src/log";
import { livePlan } from "../src/services/livePlan";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockPlan } from "../src/services/mockPlan";
import { mockServices } from "../src/services/mockServices";
import { READY_PLANS } from "../src/services/planTypes";
import type { PlanServices, ReadyPlan } from "../src/services/planTypes";
import type { RoutineServices } from "../src/services/routinesTypes";
import { mockStore } from "../src/services/store/mockStore";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createFileTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const today = "2026-12-28";
const routine = (id: string, name = id): Routine => ({
  id,
  name,
  folder: null,
  sport: "lift",
  exercises: [routineExercise(byId("plank")!)],
});
const old: Plan = {
  start: "2026-12-01",
  order: ["push", "pull", "legs"],
  daysPerWeek: 3,
  mode: "fixed",
  weekday: { push: 1, pull: 3, legs: 5 },
};
const inOrder: Plan = { ...old, mode: "in-order", weekday: {} };
const ready: ReadyPlan = {
  id: "two",
  name: "Two days",
  mode: "in-order",
  daysPerWeek: 2,
  routines: [
    {
      name: "One",
      exercises: [
        { id: "barbell-back-squat", sets: 5, repsMin: 3, repsMax: 3, program: { kind: "t1" } },
        { id: "plank", sets: 2, repsMin: 20, repsMax: 40, program: null },
      ],
    },
    {
      name: "Two",
      exercises: [{ id: "lat-pulldown", sets: 3, repsMin: 8, repsMax: 12, program: null }],
    },
  ],
};

let folder: string;
let db: Awaited<ReturnType<typeof createFileTestDb>>;
let store: LocalStore;
beforeEach(async () => {
  jest.mocked(addLog).mockClear();
  folder = mkdtempSync(join(tmpdir(), "plan-"));
  db = await createFileTestDb(join(folder, "store.db"));
  store = await openStore(db);
});
afterEach(() => {
  db.close();
  rmSync(folder, { recursive: true });
});

const dump = () => db.all("SELECT * FROM store_rows ORDER BY kind, id");
const failAfterCommit = () => {
  const transaction = db.transaction;
  jest.spyOn(db, "transaction").mockImplementationOnce(async (task) => {
    await transaction(task);
    throw new Error("could not close");
  });
};

describe("the ready plans", () => {
  const all = READY_PLANS.flatMap((plan) =>
    plan.routines.flatMap(({ name, exercises }) =>
      exercises.map((exercise) => ({ where: `${plan.name}, ${name}`, ...exercise })),
    ),
  );

  it("have only exercises of the catalog", () => {
    expect(all.length).toBeGreaterThan(100);
    expect(all.filter(({ id }) => !byId(id))).toEqual([]);
  });

  it("have their own id and name, because the name is the folder", () => {
    expect(new Set(READY_PLANS.map(({ id }) => id)).size).toBe(READY_PLANS.length);
    expect(new Set(READY_PLANS.map(({ name }) => name)).size).toBe(READY_PLANS.length);
  });

  it("have possible days, sets and reps, and no exercise twice in a workout", () => {
    for (const { daysPerWeek, routines } of READY_PLANS) {
      expect(daysPerWeek).toBeGreaterThanOrEqual(1);
      expect(daysPerWeek).toBeLessThanOrEqual(7);
      expect(routines.length).toBeGreaterThan(0);
      for (const { exercises } of routines) {
        expect(new Set(exercises.map(({ id }) => id)).size).toBe(exercises.length);
      }
    }
    expect(
      all.filter((one) => one.sets < 1 || one.repsMin < 1 || one.repsMax < one.repsMin),
    ).toEqual([]);
  });

  it("start with nothing that needs a pull-up or a dip", () => {
    const hard = /pull-up|chin-up|dip$|push-up|ab-wheel|hanging|inverted/;
    expect(all.filter(({ id }) => hard.test(id))).toEqual([]);
  });

  it("at home need dumbbells and a bench only", () => {
    const home = READY_PLANS.filter(({ name }) => name.endsWith("at home"));
    const gear = home.flatMap(({ routines }) =>
      routines.flatMap(({ exercises }) => exercises.flatMap(({ id }) => byId(id)!.equipment)),
    );
    expect([...new Set(gear)].sort()).toEqual(["adjustable-bench", "bench", "dumbbell"]);
  });

  it("have as many sets of a program lift as the program gives", () => {
    const lifts = all.filter(({ program }) => program);
    expect(new Set(lifts.map(({ program }) => program!.kind))).toEqual(
      new Set(["t1", "t2", "t3", "w531"]),
    );
    for (const { program, sets } of lifts) {
      expect(sets).toBe(setsFor(program!, startState(program!, 60)).length);
    }
  });
});

describe.each(["live", "mock"])("the %s plan", (kind) => {
  let plan: PlanServices;
  let routines: RoutineServices;
  beforeEach(async () => {
    const rows = kind === "live" ? store : mockStore();
    plan = kind === "live" ? livePlan(rows) : mockPlan({}, rows);
    routines = liveRoutines(rows);
    for (const id of ["push", "pull", "legs"]) await routines.save(routine(id));
  });
  const names = async () => (await routines.list()).map(({ name }) => name);

  it("is null before there is one", async () => {
    expect(await plan.read()).toBeNull();
    expect(await plan.choice(today)).toBeNull();
  });

  it("is kept as it was at the call", async () => {
    const given = structuredClone(old);
    const writing = plan.write(given);
    given.order.push("other");
    await writing;
    const read = await plan.read();
    expect(read).toEqual(old);
    read!.order.pop();
    expect(await plan.read()).toEqual(old);
  });

  it("starts a ready plan today, and keeps the old routines", async () => {
    await plan.write(old);
    const given = structuredClone(ready);
    const using = plan.use(given, today);
    given.routines.pop();
    await using;

    expect(await names()).toEqual(["legs", "One", "pull", "push", "Two"]);
    const added = (await routines.list()).filter(({ folder: name }) => name === "Two days");
    expect(await plan.read()).toEqual({
      start: today,
      order: added.map(({ id }) => id),
      daysPerWeek: 2,
      mode: "in-order",
      weekday: {},
    });
    const squat = routineExercise(byId("barbell-back-squat")!);
    const plank = routineExercise(byId("plank")!);
    expect(added[0]).toMatchObject({
      sport: "lift",
      exercises: [
        { ...squat, sets: 5, repsMin: 3, repsMax: 3, restSeconds: 180, program: { kind: "t1" } },
        { ...plank, sets: 2, repsMin: 20, repsMax: 40, timed: true },
      ],
    });
  });

  it("gives new ids each time", async () => {
    await plan.use(ready, today);
    await plan.use(ready, today);
    const ids = (await routines.list()).map(({ id }) => id);
    expect(new Set(ids).size).toBe(7);
  });

  it.each([
    ["an old plan", old],
    ["no plan", null],
  ])("is the same as before with undo, after %s", async (_what, before) => {
    if (before) await plan.write(before);
    const list = await routines.list();
    const { undo } = await plan.use(ready, today);
    await undo();
    expect(await plan.read()).toEqual(before);
    expect(await routines.list()).toEqual(list);
    await undo();
    expect(await plan.read()).toEqual(before);
  });

  it("keeps with undo a routine that was edited, and a newer plan", async () => {
    await plan.write(old);
    const first = await plan.use(ready, today);
    const [one, two] = (await plan.read())!.order;
    const edited = { ...routine(one!), name: "Mine" };
    await routines.save(edited);
    await first.undo();
    expect(await plan.read()).toEqual(old);
    expect(await names()).toEqual(["legs", "Mine", "pull", "push"]);
    expect((await routines.list()).some(({ id }) => id === two)).toBe(false);

    const second = await plan.use(ready, today);
    const changed = { ...(await plan.read())!, daysPerWeek: 4 };
    await plan.write(changed);
    await second.undo();
    expect(await plan.read()).toEqual(changed);
    expect(await names()).toEqual(["legs", "Mine", "One", "pull", "push", "Two"]);
  });

  it("refuses a ready plan with an unknown exercise", async () => {
    await plan.write(old);
    const wrong = structuredClone(ready);
    wrong.routines[1]!.exercises[0]!.id = "gone";
    await expect(plan.use(wrong, today)).rejects.toThrow("gone");
    expect(await plan.read()).toEqual(old);
    expect(await names()).toEqual(["legs", "pull", "push"]);
  });

  it("shows its first workout, also after another choice for today", async () => {
    await plan.write(old);
    await plan.chooseToday({ date: today, routineId: "legs" });
    const { undo } = await plan.use(ready, today);
    const now = (await plan.read())!;
    const list = await routines.list();
    expect(nextRoutine(now, [], today, await plan.choice(today), list)).toEqual({
      routineId: now.order[0],
      weekday: null,
    });
    await undo();
    expect(await plan.choice(today)).toEqual({ date: today, routineId: "legs" });
  });

  it("gives every routine a day on fixed days", async () => {
    await plan.write({ ...old, weekday: {} });
    expect((await plan.read())!.weekday).toEqual({ push: 1, pull: 3, legs: 5 });
    await plan.write({ ...old, weekday: { pull: 1 } });
    expect((await plan.read())!.weekday).toEqual({ push: 3, pull: 1, legs: 5 });

    await plan.use({ ...ready, mode: "fixed" }, today);
    const { order, weekday } = (await plan.read())!;
    expect(order.map((id) => weekday[id])).toEqual([1, 4]);
  });

  it("gives an eighth routine a day too", async () => {
    const order = ["a", "b", "c", "d", "e", "f", "g", "h"];
    await plan.write({ ...old, order, weekday: {} });
    const { weekday } = (await plan.read())!;
    expect(order.map((id) => weekday[id])).toEqual([1, 2, 3, 4, 5, 6, 0, 1]);
  });

  it.each([
    ["fixed", old],
    ["in order", inOrder],
  ])("loses a deleted routine %s, and gets it back in its place", async (_mode, before) => {
    await plan.write(before);
    const { undo } = await routines.remove("pull");
    expect((await plan.read())!.order).toEqual(["push", "legs"]);
    expect((await plan.read())!.weekday).not.toHaveProperty("pull");
    expect(await names()).toEqual(["legs", "push"]);
    await undo();
    expect(await plan.read()).toEqual(before);
    expect(await names()).toEqual(["legs", "pull", "push"]);
  });

  it.each([[[0, 1, 2]], [[2, 1, 0]], [[1, 2, 0]]])(
    "gets three deleted routines back in the order %j",
    async (turns) => {
      await plan.write(old);
      const undos = [];
      for (const id of old.order) undos.push((await routines.remove(id)).undo);
      expect((await plan.read())!.order).toEqual([]);
      for (const turn of turns) await undos[turn]!();
      expect(await plan.read()).toEqual(old);
    },
  );

  it("gets a routine that comes twice back in both places", async () => {
    const twice = { ...inOrder, order: ["push", "pull", "push", "legs"] };
    await plan.write(twice);
    const { undo } = await routines.remove("push");
    expect((await plan.read())!.order).toEqual(["pull", "legs"]);
    await undo();
    expect(await plan.read()).toEqual(twice);
  });

  it("keeps a change that came after the removal", async () => {
    await plan.write(old);
    const { undo } = await routines.remove("pull");
    await plan.write({ ...(await plan.read())!, daysPerWeek: 5 });
    await undo();
    expect(await plan.read()).toEqual({ ...old, daysPerWeek: 5 });
  });

  it("doesn't put a routine of the old plan into a new one", async () => {
    // Both start on the same day
    await plan.write({ ...old, start: today });
    const { undo } = await routines.remove("pull");
    await plan.use(ready, today);
    const now = await plan.read();
    await undo();
    expect(await plan.read()).toEqual(now);
    expect(await names()).toContain("pull");
  });

  it("gets a deleted routine back after an undo of a newer plan", async () => {
    await plan.write(old);
    const removed = await routines.remove("pull");
    const used = await plan.use(ready, today);
    await used.undo();
    await removed.undo();
    expect(await plan.read()).toEqual(old);
  });

  it("stays when a routine outside it is deleted", async () => {
    await plan.write({ ...inOrder, order: ["push"] });
    const { undo } = await routines.remove("legs");
    expect((await plan.read())!.order).toEqual(["push"]);
    await undo();
    expect((await plan.read())!.order).toEqual(["push"]);
  });

  it("stays the same with another choice for today, and undo takes it back", async () => {
    await plan.write(old);
    const given = { date: today, routineId: "legs" };
    const choosing = plan.chooseToday(given);
    given.routineId = "push";
    const { undo } = await choosing;
    expect(await plan.choice(today)).toEqual({ date: today, routineId: "legs" });
    expect(await plan.choice("2026-12-29")).toBeNull();
    expect(await plan.read()).toEqual(old);
    await undo();
    expect(await plan.choice(today)).toBeNull();
  });

  it("clears the choice, and undo brings it back", async () => {
    const none = await plan.chooseToday(null);
    await none.undo();
    expect(await plan.choice(today)).toBeNull();
    const legs = { date: today, routineId: "legs" };
    const first = await plan.chooseToday(legs);
    const { undo } = await plan.chooseToday(null);
    expect(await plan.choice(today)).toBeNull();
    await undo();
    expect(await plan.choice(today)).toEqual(legs);
    // The first one was followed by others
    await first.undo();
    expect(await plan.choice(today)).toEqual(legs);
  });

  it("takes changes at the same time one after another", async () => {
    await plan.write(old);
    const [, { undo }] = await Promise.all([routines.remove("pull"), plan.use(ready, today)]);
    await undo();
    expect((await plan.read())!.order).toContain("push");
    expect(await names()).toEqual(["legs", "push"]);
  });
});

test("the mock starts with what it gets, and mockServices share their routines", async () => {
  const choice = { date: today, routineId: "push" };
  const plan = mockPlan({ plan: old, choice });
  expect(await plan.read()).toEqual(old);
  expect(await plan.choice(today)).toEqual(choice);

  const services = mockServices();
  await services.plan.use(ready, today);
  const [first] = await services.routines.list();
  await services.routines.remove(first!.id);
  expect((await services.plan.read())!.order).toHaveLength(1);
});

describe("in a file", () => {
  it("the plan and the choice are there after opening again", async () => {
    await livePlan(store).write(old);
    await livePlan(store).chooseToday({ date: today, routineId: "legs" });
    const again = await openStore(db);
    expect(await livePlan(again).read()).toEqual(old);
    expect(await livePlan(again).choice(today)).toEqual({ date: today, routineId: "legs" });
    expect(await again.row("plan", "current")).toMatchObject({ value: old });
    expect(await again.row("setting", "choice-today")).not.toBeNull();
  });

  it("a write that fails changes nothing", async () => {
    await livePlan(store).write(old);
    await liveRoutines(store).save(routine("pull"));
    const before = await dump();
    const run = db.transaction;
    const cut = (after: number) =>
      jest.spyOn(db, "transaction").mockImplementationOnce((task) =>
        run(async (tx) => {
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
    for (const after of [0, 1, 2]) {
      cut(after);
      await expect(livePlan(store).use(ready, today)).rejects.toThrow("disk full");
      expect(await dump()).toEqual(before);
    }
    for (const after of [0, 1]) {
      cut(after);
      await expect(liveRoutines(store).remove("pull")).rejects.toThrow("disk full");
      expect(await dump()).toEqual(before);
    }
  });

  it("an error after the COMMIT counts as saved, each time", async () => {
    const plan = livePlan(store);
    const routines = liveRoutines(store);
    failAfterCommit();
    await plan.write(old);
    await routines.save(routine("pull"));
    const list = await routines.list();

    failAfterCommit();
    const used = await plan.use(ready, today);
    expect(await routines.list()).toHaveLength(3);
    failAfterCommit();
    await used.undo();
    expect(await plan.read()).toEqual(old);
    expect(await routines.list()).toEqual(list);

    failAfterCommit();
    const removed = await routines.remove("pull");
    expect((await plan.read())!.order).toEqual(["push", "legs"]);
    failAfterCommit();
    await removed.undo();
    expect(await plan.read()).toEqual(old);
    expect(await routines.list()).toEqual(list);

    failAfterCommit();
    const chosen = await plan.chooseToday({ date: today, routineId: "pull" });
    failAfterCommit();
    await chosen.undo();
    expect(await plan.choice(today)).toBeNull();
  });

  it.each([
    ["no order", { ...old, order: undefined }],
    ["an unknown mode", { ...old, mode: "often" }],
    ["a day that isn't there", { ...old, weekday: { push: 9 } }],
    ["no days a week", { ...old, daysPerWeek: 0 }],
  ])("a plan with %s is no plan, and hides no routine", async (_what, value) => {
    await store.write([{ kind: "plan", id: "current", value }]);
    const routines = liveRoutines(store);
    await routines.save(routine("push"));
    expect(await livePlan(store).read()).toBeNull();
    expect(addLog).toHaveBeenCalledWith("[Lifting] Could not read the plan", "ERROR");
    const { undo } = await routines.remove("push");
    await undo();
    expect(await routines.list()).toHaveLength(1);
    await livePlan(store).write(old);
    expect(await livePlan(store).read()).toEqual(old);
  });

  it("a broken choice is none", async () => {
    await store.write([{ kind: "setting", id: "choice-today", value: { date: today } }]);
    expect(await livePlan(store).choice(today)).toBeNull();
  });

  it("a plan that isn't JSON is copied before a new one replaces it", async () => {
    await livePlan(store).write(old);
    await db.run("UPDATE store_rows SET value = '{damaged' WHERE kind = 'plan'");
    const routines = liveRoutines(store);
    await routines.save(routine("push"));
    await (await routines.remove("push")).undo();
    expect(await livePlan(store).read()).toBeNull();
    const { undo } = await livePlan(store).use(ready, today);
    expect((await livePlan(store).read())!.start).toBe(today);
    expect(await store.list("snapshot")).toMatchObject([{ kind: "plan", text: "{damaged" }]);
    await undo();
    expect(await livePlan(store).read()).toBeNull();
    expect((await routines.list()).map(({ id }) => id)).toEqual(["push"]);
  });
});

describe("a phone that stops", () => {
  let built: string;

  /** Puts a file and all that it imports into `built` as JavaScript, for a process without Jest. */
  function build(file: string) {
    const root = join(__dirname, "..");
    const target = join(built, relative(root, file).replace(/\.ts$/, ".js"));
    if (existsSync(target)) return;
    mkdirSync(dirname(target), { recursive: true });
    if (file.endsWith(".json")) {
      copyFileSync(file, target);
      return;
    }
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    });
    writeFileSync(target, outputText);
    for (const [, from] of outputText.matchAll(/require\("(\.[^"]+)"\)/g)) {
      const path = join(dirname(file), from!);
      build(path.endsWith(".json") ? path : `${path}.ts`);
    }
  }

  beforeAll(() => {
    built = mkdtempSync(join(tmpdir(), "kill-plan-"));
    build(join(__dirname, "helpers/killPlanAt.ts"));
    const crypto = join(built, "node_modules/expo-crypto");
    mkdirSync(crypto, { recursive: true });
    writeFileSync(
      join(crypto, "index.js"),
      'exports.randomUUID = () => require("node:crypto").randomUUID();',
    );
  });
  afterAll(() => rmSync(built, { recursive: true }));

  /** The names in the plan and all names, without the new ids. */
  async function seen(from: LocalStore) {
    const list = await liveRoutines(from).list();
    const plan = await livePlan(from).read();
    const order = plan?.order.map((id) => list.find((one) => one.id === id)?.name ?? "missing");
    return { start: plan?.start, order, all: list.map(({ name }) => name) };
  }

  const before = { start: old.start, order: old.order, all: ["legs", "pull", "push"] };
  const used = { start: today, order: ["One", "Two"], all: ["legs", "One", "pull", "push", "Two"] };
  const removed = { start: old.start, order: ["push", "legs"], all: ["legs", "push"] };

  it.each([
    ["use", before, used],
    ["undo use", used, before],
    ["remove", before, removed],
    ["undo remove", removed, before],
  ])(
    "at any step of %s has all of the old or all of the new",
    async (action, first, last) => {
      const found: string[] = [];
      for (let at = 1; ; at++) {
        const path = join(folder, `${at}.db`);
        const own = await createFileTestDb(path);
        const start = await openStore(own);
        for (const id of old.order) await liveRoutines(start).save(routine(id));
        await livePlan(start).write(old);
        const { signal, status, stderr } = spawnSync(
          process.execPath,
          [join(built, "__tests__/helpers/killPlanAt.js"), path, action, String(at)],
          { encoding: "utf8" },
        );
        const now = await seen(await openStore(own));
        own.close();
        if (signal === null) {
          expect([status, stderr]).toEqual([0, ""]);
          expect(now).toEqual(last);
          break;
        }
        expect(signal).toBe("SIGKILL");
        expect([first, last]).toContainEqual(now);
        found.push(JSON.stringify(now) === JSON.stringify(first) ? "old" : "new");
      }
      // Killed on both sides of the COMMIT, and never back to the old ones after the new ones.
      expect(found.join(" ")).toMatch(/^(old ){5,}new( new)*$/);
    },
    60_000,
  );
});
