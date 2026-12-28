import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { byId } from "../src/catalog/types";
import { routineExercise } from "../src/core/routineTypes";
import type { OwnExercise, Routine, RoutineExercise } from "../src/core/routineTypes";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockRoutines } from "../src/services/mockRoutines";
import type { Db } from "../src/services/store/db";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createFileTestDb, createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

type LiftRoutine = Extract<Routine, { sport: "lift" }>;

const press: RoutineExercise = {
  ...routineExercise(byId("barbell-bench-press")!),
  sets: 5,
  repsMin: 4,
  repsMax: 6,
  restSeconds: 200,
  stepKg: 1.25,
  supersetGroup: 1,
  program: { kind: "w531", back: "fsl" },
};
const plank = routineExercise(byId("plank")!);

const lift = (id: string, name: string, exercises = [press]): LiftRoutine => ({
  id,
  name,
  folder: "Winter",
  sport: "lift",
  exercises,
});
const pushDay = lift("a", "Push");
const swim: Routine = {
  id: "s",
  name: "Swim",
  folder: null,
  sport: "swim",
  parts: [{ part: "easy", repeats: 4, meters: 50, restSeconds: 20 }],
};

const own: OwnExercise = {
  id: "6f1c1d5e-2b7a-4c39-9a54-0d8e7f3b2a10",
  name: "Plate raise",
  muscles: { main: ["front-delts"], helping: [] },
  equipment: ["weight-plate"],
  metric: "weight",
};

let folder: string;
let db: Awaited<ReturnType<typeof createFileTestDb>>;
let store: LocalStore;

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "routine-"));
  db = await createFileTestDb(join(folder, "store.db"));
  store = await openStore(db);
});
afterEach(() => {
  db.close();
  rmSync(folder, { recursive: true });
});

/** As after a new start of the app. */
const reopened = async () => liveRoutines(await openStore(db));

const exercisesOf = async (id: string) => {
  const found = (await (await reopened()).list()).find((routine) => routine.id === id);
  return (found as LiftRoutine | undefined)?.exercises;
};

const dump = () => db.all("SELECT * FROM store_rows ORDER BY kind, id");

/** Puts text that isn't JSON into a row. */
const damage = (kind: string, id: string) =>
  db.run("UPDATE store_rows SET value = ? WHERE kind = ? AND id = ?", ["{damaged", kind, id]);

describe.each([
  ["live", () => liveRoutines(store)],
  ["mock", () => mockRoutines()],
])("the %s routines", (_name, make) => {
  it("have one routine for two saves with the same id", async () => {
    const routines = make();
    await routines.save(pushDay);
    await routines.save({ ...pushDay, name: "Chest" });
    expect(await routines.list()).toEqual([{ ...pushDay, name: "Chest" }]);
  });

  it("are sorted by name", async () => {
    const routines = make();
    await routines.save(lift("a", "Push"));
    await routines.save(lift("b", "legs"));
    await routines.save(lift("c", "Back"));
    expect((await routines.list()).map(({ name }) => name)).toEqual(["Back", "legs", "Push"]);
  });

  it("lose a removed routine, and get it back with undo", async () => {
    const routines = make();
    await routines.save(pushDay);
    const { undo } = await routines.remove("a");
    expect(await routines.list()).toEqual([]);
    await undo();
    expect(await routines.list()).toEqual([pushDay]);
  });

  it("change nothing for a removal of an unknown id", async () => {
    const routines = make();
    await routines.save(pushDay);
    const { undo } = await routines.remove("b");
    await undo();
    expect(await routines.list()).toEqual([pushDay]);
  });

  it("keep what was saved after a removal, also with undo", async () => {
    const routines = make();
    await routines.save(pushDay);
    const { undo } = await routines.remove("a");
    await routines.save({ ...pushDay, name: "New" });
    await undo();
    expect(await routines.list()).toEqual([{ ...pushDay, name: "New" }]);
  });

  it("keep one draft outside the list, until its routine is saved", async () => {
    const routines = make();
    expect(await routines.draft()).toBeNull();
    await routines.keepDraft(lift("b", "Old draft"));
    await routines.keepDraft(pushDay);
    expect(await routines.draft()).toEqual(pushDay);
    expect(await routines.list()).toEqual([]);

    await routines.save(lift("b", "Other"));
    expect(await routines.draft()).toEqual(pushDay);
    await routines.save(pushDay);
    expect(await routines.draft()).toBeNull();
  });

  it("forget the draft", async () => {
    const routines = make();
    await routines.keepDraft(pushDay);
    expect(await routines.draft()).toEqual(pushDay);
    await routines.keepDraft(null);
    expect(await routines.draft()).toBeNull();
  });

  it("forget a draft that was still being written at the save", async () => {
    const routines = make();
    await Promise.all([routines.keepDraft(pushDay), routines.save(pushDay)]);
    expect(await routines.draft()).toBeNull();
    expect(await routines.list()).toEqual([pushDay]);
  });

  it("refuse a pool routine", async () => {
    const routines = make();
    await expect(routines.save(swim)).rejects.toThrow("swim");
    expect(await routines.list()).toEqual([]);
  });
});

describe("after a new start", () => {
  it("a routine is the same", async () => {
    await liveRoutines(store).save(pushDay);
    expect(await (await reopened()).list()).toEqual([pushDay]);
    expect(await store.row("routine", "a")).toMatchObject({ value: pushDay });
  });

  it("the draft is the same", async () => {
    await liveRoutines(store).keepDraft(pushDay);
    expect(await (await reopened()).draft()).toEqual(pushDay);
    expect(await store.get("setting", "draft")).toEqual(pushDay);
  });

  it("a removed routine stays away, and one that came back stays", async () => {
    const routines = liveRoutines(store);
    await routines.save(pushDay);
    const { undo } = await routines.remove("a");
    expect(await (await reopened()).list()).toEqual([]);
    await undo();
    expect(await (await reopened()).list()).toEqual([pushDay]);
  });
});

describe("the exercises", () => {
  const writeOwn = (value: OwnExercise | null) =>
    store.write([{ kind: "own-exercise", id: own.id, value }]);
  const withOwn = lift("a", "Raise", [routineExercise(own)]);

  it("of the person come back with their id and muscles", async () => {
    await writeOwn(own);
    await liveRoutines(store).save(withOwn);
    expect(await exercisesOf("a")).toMatchObject([
      { ownId: own.id, catalogId: null, muscles: { main: ["front-delts"], helping: [] } },
    ]);
  });

  it("follow a change of the own exercise, in the draft too", async () => {
    await writeOwn(own);
    await liveRoutines(store).save(withOwn);
    await liveRoutines(store).keepDraft({ ...withOwn, id: "b" });
    await writeOwn({ ...own, muscles: null });
    expect(await exercisesOf("a")).toMatchObject([{ muscles: null }]);
    expect(await (await reopened()).draft()).toMatchObject({ exercises: [{ muscles: null }] });
  });

  it("follow the catalog, and keep their weight step", async () => {
    const wrong = { ...press, muscles: { main: ["neck" as const], helping: [] } };
    await liveRoutines(store).save(lift("a", "Push", [wrong]));
    expect(await exercisesOf("a")).toEqual([press]);
  });

  it("keep the saved muscles when nothing has the exercise", async () => {
    const gone = { ...press, catalogId: "gone" };
    await writeOwn(own);
    await liveRoutines(store).save(lift("a", "Push", [gone, routineExercise(own)]));
    await writeOwn(null);
    expect(await exercisesOf("a")).toEqual([gone, routineExercise(own)]);
  });

  it("of a plank are 30 to 60 seconds", async () => {
    await liveRoutines(store).save(lift("a", "Core", [plank]));
    expect(await exercisesOf("a")).toMatchObject([{ timed: true, repsMin: 30, repsMax: 60 }]);
  });
});

describe("a write that fails", () => {
  /** Stops after `left` statements of a transaction, the last time before its COMMIT. */
  const cutAfter = (left: number): Db => ({
    ...db,
    transaction: (task) =>
      db.transaction(async (tx) => {
        let done = 0;
        const step = () => {
          if (done === left) throw new Error("cut off");
          done += 1;
        };
        const result = await task({
          ...tx,
          run: async (sql, params) => {
            step();
            return tx.run(sql, params);
          },
        });
        step();
        return result;
      }),
  });

  it.each([
    ["save", 2],
    ["save over an unreadable row", 3],
    ["remove", 1],
    ["keepDraft", 1],
  ])("in %s keeps the old routine and the draft", async (name, statements) => {
    // Without liveRoutines, so that the rows are there in any case
    await store.write([
      { kind: "routine", id: "a", value: pushDay },
      { kind: "setting", id: "draft", value: { ...pushDay, name: "Draft" } },
    ]);
    if (name.includes("unreadable")) await damage("routine", "a");
    const before = await dump();

    const act = async (left: number) => {
      const cut = liveRoutines(await openStore(cutAfter(left)));
      if (name === "remove") await cut.remove("a");
      else if (name === "keepDraft") await cut.keepDraft(lift("b", "New"));
      else await cut.save({ ...pushDay, name: "New" });
    };
    for (let left = 0; left <= statements; left++) {
      await expect(act(left)).rejects.toThrow("cut off");
      expect(await dump()).toEqual(before);
    }
    await act(statements + 1);
    expect(await dump()).not.toEqual(before);
  });

  it("doesn't stop the next one", async () => {
    const routines = liveRoutines(store);
    jest.spyOn(db, "transaction").mockRejectedValueOnce(new Error("disk full"));
    const failed = routines.save(pushDay);
    const next = routines.save(lift("b", "Pull"));
    await expect(failed).rejects.toThrow("disk full");
    await next;
    expect(await routines.list()).toEqual([lift("b", "Pull")]);
  });
});

describe("a row that can't be read", () => {
  const copies = async () =>
    (await store.rows())
      .filter(({ kind }) => kind === "snapshot")
      .map(({ id, value }) => ({ id, value }));

  it.each([
    ["routine", "routine", "a"],
    ["draft", "setting", "draft"],
  ] as const)("is copied before a new %s replaces it, each time", async (what, kind, id) => {
    const routines = liveRoutines(store);
    const write = () => (what === "draft" ? routines.keepDraft(pushDay) : routines.save(pushDay));
    await write();
    for (const count of [1, 2]) {
      await damage(kind, id);
      await write();
      const found = await copies();
      expect(found).toHaveLength(count);
      for (const copy of found) {
        expect(copy.id).toMatch(/^unreadable-/);
        expect(copy.value).toMatchObject({ kind, id, text: "{damaged" });
      }
    }
    expect(await store.get(kind, id)).toEqual(pushDay);
  });

  it("is copied before the draft is forgotten", async () => {
    const routines = liveRoutines(store);
    await routines.keepDraft(pushDay);
    await damage("setting", "draft");
    await routines.keepDraft(null);
    expect(await copies()).toHaveLength(1);
  });

  it("stays when another routine is saved, or it is removed", async () => {
    const routines = liveRoutines(store);
    await routines.save(pushDay);
    await routines.keepDraft(pushDay);
    await damage("routine", "a");
    await damage("setting", "draft");
    await routines.save(lift("b", "Pull"));
    await (await routines.remove("a")).undo();
    expect((await store.unreadable()).map(({ id }) => id)).toEqual(["a", "draft"]);
    expect(await copies()).toEqual([]);
    expect(await routines.list()).toEqual([lift("b", "Pull")]);
    expect(await routines.draft()).toBeNull();
  });
});

test("a routine that changes during its removal comes back as it was last", async () => {
  await liveRoutines(store).save(pushDay);
  const newer = { ...pushDay, name: "Newer" };
  const row = jest.fn(store.row).mockImplementationOnce(async (kind, id) => {
    const old = await store.row(kind, id);
    await store.write([{ kind: "routine", id: "a", value: newer }]);
    return old;
  });
  const { undo } = await liveRoutines({ ...store, row }).remove("a");
  expect(row).toHaveBeenCalled();
  expect(await liveRoutines(store).list()).toEqual([]);
  await undo();
  expect(await liveRoutines(store).list()).toEqual([newer]);
});

test("the store in memory works too", async () => {
  const memory = createRawTestDb();
  const routines = liveRoutines(await openStore(memory));
  await routines.save(pushDay);
  expect(await routines.list()).toEqual([pushDay]);
  memory.close();
});
