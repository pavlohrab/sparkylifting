import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import type { Db } from "../src/services/store/db";
import { addLog } from "../src/log";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  jest.mocked(addLog).mockClear();
  db = createRawTestDb();
  store = await openStore(db);
});
afterEach(() => db.close());

const put = (id: string, value: unknown, ifChange?: number) =>
  store.write([{ kind: "workout", id, value, ifChange }]);

/** The same database, whose `run` throws at the given call. */
function failingAt(call: number): Db {
  let calls = 0;
  const wrap = (inner: Db): Db => ({
    ...inner,
    run: async (sql, params) => {
      calls += 1;
      if (calls === call) throw new Error("disk I/O error");
      return inner.run(sql, params);
    },
    transaction: (task) => inner.transaction((tx) => task(wrap(tx))),
  });
  return wrap(db);
}

/** Makes the stored text of a row unreadable, as a damaged file would. */
async function damage(id: string) {
  const tables = await db.all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'store_rows'",
  );
  expect(tables).toHaveLength(1);
  const { changes } = await db.run(
    `UPDATE ${tables[0]!.name} SET value = '{"sets":[' WHERE id = ?`,
    [id],
  );
  expect(changes).toBe(1);
}

describe("rows", () => {
  it("gives back what was written", async () => {
    const value = { name: "Push", sets: [{ kg: 42.5, reps: 8 }], note: null };
    expect(await put("a", value)).toBe(true);

    expect(await store.get("workout", "a")).toEqual(value);
    expect(await store.row("workout", "a")).toEqual({
      kind: "workout",
      id: "a",
      value,
      shape: 1,
      change: 1,
      deleted: false,
    });
  });

  it("gives null for a row that never existed", async () => {
    await put("a", 1);
    expect(await store.get("workout", "b")).toBeNull();
    expect(await store.row("workout", "b")).toBeNull();
  });

  it("keeps the same id of two kinds apart", async () => {
    await store.write([
      { kind: "routine", id: "a", value: "routine" },
      { kind: "plan", id: "a", value: "plan" },
    ]);
    expect(await store.get("routine", "a")).toBe("routine");
    expect(await store.list("plan")).toEqual(["plan"]);
  });

  it("lists in the order of the ids", async () => {
    await put("c", 3);
    await put("a", 1);
    await put("b", 2);
    await put("a", 10);
    expect(await store.list("workout")).toEqual([10, 2, 3]);
  });

  it("keeps values that look empty", async () => {
    for (const [id, value] of [0, false, "", [], {}].entries()) {
      await put(String(id), value);
    }
    expect(await store.list("workout")).toEqual([0, false, "", [], {}]);
  });

  it("is still there after a second open", async () => {
    await put("a", { reps: 5 });
    await put("b", 1);
    await put("b", null);
    const before = await store.rows();
    expect(before).toHaveLength(2);

    const again = await openStore(db);
    expect(await again.rows()).toEqual(before);
    expect(await again.get("workout", "a")).toEqual({ reps: 5 });
  });
});

describe("change", () => {
  it("goes up by one with every write, delete and Undo", async () => {
    await put("a", "first");
    await put("a", "second");
    expect(await store.row("workout", "a")).toMatchObject({ change: 2 });

    expect(await put("a", null)).toBe(true);
    expect(await store.row("workout", "a")).toEqual({
      kind: "workout",
      id: "a",
      value: null,
      shape: 1,
      change: 3,
      deleted: true,
    });
    expect(await store.get("workout", "a")).toBeNull();
    expect(await store.list("workout")).toEqual([]);
    expect(await store.rows()).toHaveLength(1);

    await put("a", "second");
    expect(await store.row("workout", "a")).toMatchObject({
      value: "second",
      change: 4,
      deleted: false,
    });
  });

  it("counts a row that is twice in one write twice", async () => {
    await store.write([
      { kind: "workout", id: "a", value: 1, ifChange: 0 },
      { kind: "workout", id: "a", value: 2, ifChange: 1 },
    ]);
    expect(await store.row("workout", "a")).toMatchObject({
      value: 2,
      change: 2,
    });
  });

  it("writes nothing when a row that never existed is deleted", async () => {
    expect(await put("a", null)).toBe(true);
    expect(await store.rows()).toEqual([]);
  });
});

describe("ifChange", () => {
  it("that does not fit leaves out the whole write", async () => {
    for (let n = 1; n <= 5; n += 1) await put("a", n);

    const wrote = await store.write([
      { kind: "workout", id: "before", value: "x" },
      { kind: "workout", id: "a", value: "x", ifChange: 4 },
      { kind: "workout", id: "after", value: "x" },
    ]);

    expect(wrote).toBe(false);
    expect(await store.rows()).toHaveLength(1);
    expect(await store.row("workout", "a")).toMatchObject({
      value: 5,
      change: 5,
    });
  });

  it("that fits writes and deletes", async () => {
    await put("a", "first");
    expect(await put("a", "second", 1)).toBe(true);
    expect(await store.get("workout", "a")).toBe("second");
    expect(await put("a", null, 1)).toBe(false);
    expect(await put("a", null, 2)).toBe(true);
    expect(await store.get("workout", "a")).toBeNull();
  });

  it("of 0 writes only a new row", async () => {
    expect(await put("a", "first", 0)).toBe(true);
    expect(await put("a", "second", 0)).toBe(false);
    expect(await store.get("workout", "a")).toBe("first");

    await put("a", null);
    expect(await put("a", "third", 0)).toBe(false);
    expect(await store.row("workout", "a")).toMatchObject({
      change: 2,
      deleted: true,
    });
  });
});

describe("an error in the middle", () => {
  it("keeps neither of two rows and is thrown", async () => {
    const failing = await openStore(failingAt(2));
    await expect(
      failing.write([
        { kind: "workout", id: "a", value: 1 },
        { kind: "workout", id: "b", value: 2 },
      ]),
    ).rejects.toThrow("disk I/O error");
    expect(await store.rows()).toEqual([]);
  });

  it("does not stop the writes after it", async () => {
    const failing = await openStore(failingAt(1));
    const first = failing.write([{ kind: "workout", id: "a", value: 1 }]);
    const second = failing.write([{ kind: "workout", id: "b", value: 2 }]);
    await expect(first).rejects.toThrow("disk I/O error");
    expect(await second).toBe(true);
    expect(await store.list("workout")).toEqual([2]);
  });
});

describe("writes at the same moment", () => {
  it("all count", async () => {
    await Promise.all(Array.from({ length: 20 }, (_, n) => put("a", n)));
    expect(await store.row("workout", "a")).toMatchObject({
      value: 19,
      change: 20,
    });
  });

  it("let one of two with the same ifChange through", async () => {
    await put("a", "start");
    expect(await Promise.all([put("a", "x", 1), put("a", "y", 1)])).toEqual([true, false]);
    expect(await store.get("workout", "a")).toBe("x");
  });

  it("are not taken back with one that does not fit", async () => {
    const [good, bad] = await Promise.all([
      store.write([
        { kind: "workout", id: "a", value: 1 },
        { kind: "workout", id: "b", value: 2 },
      ]),
      store.write([
        { kind: "workout", id: "c", value: 3 },
        { kind: "workout", id: "d", value: 4, ifChange: 7 },
      ]),
    ]);
    expect([good, bad]).toEqual([true, false]);
    expect(await store.list("workout")).toEqual([1, 2]);
  });

  it("keep the values of the call when the caller goes on changing them", async () => {
    const workout = { sets: [1] };
    const first = put("a", workout);
    const change = { kind: "workout" as const, id: "b", value: workout };
    const second = store.write([change]);
    workout.sets.length = 0;
    change.id = "other";
    await Promise.all([first, second]);
    expect(await store.get("workout", "a")).toEqual({ sets: [1] });
    expect(await store.get("workout", "b")).toEqual({ sets: [1] });
  });
});

describe("values that JSON does not have", () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;

  it.each([
    ["undefined", undefined],
    ["NaN", NaN],
    ["a function", () => 1],
    ["a Map", { sets: new Map([["a", 1]]) }],
    ["a Set", { sets: new Set([1]) }],
    ["a bigint", { reps: BigInt(1) }],
    ["a circle", circular],
  ])("refuses %s and keeps the old row", async (_name, value) => {
    await put("a", { reps: 5 });
    await expect(
      store.write([
        { kind: "workout", id: "b", value: 1 },
        { kind: "workout", id: "a", value },
      ]),
    ).rejects.toThrow("workout a");
    expect(await store.rows()).toHaveLength(1);
    expect(await store.row("workout", "a")).toMatchObject({
      value: { reps: 5 },
      change: 1,
    });
  });

  it("keeps the rest of a workout with one bad number, and a date as text", async () => {
    await put("a", {
      sets: [{ kg: 60, reps: 8, rpe: NaN }],
      note: undefined,
      at: new Date(0),
    });
    expect(await store.get("workout", "a")).toEqual({
      sets: [{ kg: 60, reps: 8, rpe: null }],
      at: "1970-01-01T00:00:00.000Z",
    });
  });

  it("keeps a very large value and unusual text", async () => {
    const value = {
      note: `it's "ok"; \u0000 \ud83c\udfca`,
      long: "x".repeat(5_000_000),
    };
    await put("a'; --", value);
    expect((await store.get("workout", "a'; --")) as object).toEqual(value);
  });
});

describe("a row that can not be read", () => {
  beforeEach(async () => {
    await put("a", 1);
    await put("b", 2);
    await put("c", 3);
    await damage("b");
  });

  it("gives null and is in unreadable()", async () => {
    expect(await store.get("workout", "b")).toBeNull();
    expect(await store.row("workout", "b")).toBeNull();
    expect(await store.unreadable()).toEqual([
      { kind: "workout", id: "b", shape: 1, change: 1, text: '{"sets":[', link: null },
    ]);
  });

  it("does not hide the others", async () => {
    expect(await store.list("workout")).toEqual([1, 3]);
    expect((await store.rows()).map((row) => row.id)).toEqual(["a", "c"]);
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("workout b"), "ERROR");
  });

  it("still counts, and can be written again", async () => {
    expect(await put("b", "new", 0)).toBe(false);
    expect(await put("b", "new")).toBe(true);
    expect(await store.row("workout", "b")).toMatchObject({
      value: "new",
      change: 2,
    });
  });

  it("is in unreadable() of its own kind only", async () => {
    expect(await store.unreadable(["workout", "mark"])).toHaveLength(1);
    expect(await store.unreadable(["injury", "mark"])).toEqual([]);
    expect(await store.unreadable([])).toEqual([]);
  });
});

describe("workoutsSince", () => {
  it("gives the workouts of the day and later, in the order of the ids", async () => {
    await put("c", { date: "2026-12-24" });
    await put("a", { date: "2026-12-31" });
    await put("b", { date: "2026-12-23" });
    await put("d", { date: "2026-12-25" });
    await put("d", null);
    await store.write([{ kind: "routine", id: "e", value: { date: "2026-12-24" } }]);
    expect(await store.workoutsSince("2026-12-24")).toEqual([
      { date: "2026-12-31" },
      { date: "2026-12-24" },
    ]);
  });

  it("gives one without a date, and leaves out and logs one that can't be read", async () => {
    await put("a", { date: 5 });
    await put("b", { name: "Push" });
    await put("c", { date: "2026-12-24" });
    await damage("c");
    expect(await store.workoutsSince("2026-12-24")).toEqual([{ date: 5 }, { name: "Push" }]);
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("workout c"), "ERROR");
  });
});
