import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { byId } from "../src/catalog/types";
import type { ExerciseServices } from "../src/services/exercisesTypes";
import { liveExercises } from "../src/services/liveExercises";
import { mockExercises } from "../src/services/mockExercises";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createFileTestDb } from "./helpers/testDb";

jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const PRESS = {
  name: "Landmine press",
  muscle: "front-delts",
  equipment: ["barbell"],
  metric: "weight",
} as const;
const press = () => ({ ...PRESS, equipment: [...PRESS.equipment] });

let folder: string;
let db: Awaited<ReturnType<typeof createFileTestDb>>;
let store: LocalStore;
let exercises: ExerciseServices;

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "own-"));
  db = await createFileTestDb(join(folder, "sparkylifting.db"));
  store = await openStore(db);
  exercises = liveExercises(store);
});
afterEach(() => {
  db.close();
  rmSync(folder, { recursive: true });
});

async function openAgain() {
  db.close();
  db = await createFileTestDb(join(folder, "sparkylifting.db"));
  store = await openStore(db);
  exercises = liveExercises(store);
}

const damage = () =>
  db.run("UPDATE store_rows SET value = '[\"a', change = 4 WHERE id = 'favorites'");

const snapshots = async () => (await store.rows()).filter((row) => row.kind === "snapshot");

describe("favorites", () => {
  it("are none at first", async () => {
    expect(await exercises.favorites()).toEqual([]);
  });

  it("are in one row and stay after opening the store again", async () => {
    await exercises.setFavorite("barbell-bench-press", true);
    await exercises.setFavorite("own-a", true);
    await exercises.setFavorite("barbell-bench-press", true);
    await openAgain();

    expect(await exercises.favorites()).toEqual(["own-a", "barbell-bench-press"]);
    expect(await store.get("setting", "favorites")).toEqual(await exercises.favorites());

    await exercises.setFavorite("own-a", false);
    await openAgain();
    expect(await exercises.favorites()).toEqual(["barbell-bench-press"]);
  });

  it.each([
    [true, false, ["kept"]],
    [false, true, ["kept", "a"]],
  ])("end in the last of two quick taps, %s then %s", async (first, second, left) => {
    await exercises.setFavorite("kept", true);
    if (!first) await exercises.setFavorite("a", true);
    await Promise.all([exercises.setFavorite("a", first), exercises.setFavorite("a", second)]);
    expect(await exercises.favorites()).toEqual(left);
  });

  it("lose none when two write at the same time", async () => {
    const other = liveExercises(store);
    await Promise.all([exercises.setFavorite("a", true), other.setFavorite("b", true)]);
    expect((await exercises.favorites()).sort()).toEqual(["a", "b"]);
  });

  it("go on after a write that throws", async () => {
    const write = jest.spyOn(store, "write").mockRejectedValueOnce(new Error("disk I/O error"));
    await expect(exercises.setFavorite("a", true)).rejects.toThrow("disk I/O error");
    await exercises.setFavorite("b", true);
    expect(await exercises.favorites()).toEqual(["b"]);
    write.mockRestore();
  });

  it("keep the old text of an unreadable row before they write over it", async () => {
    await exercises.setFavorite("a", true);
    await damage();
    await openAgain();
    expect(await exercises.favorites()).toEqual([]);
    expect(await snapshots()).toEqual([]);

    await exercises.setFavorite("b", true);
    await openAgain();

    expect(await exercises.favorites()).toEqual(["b"]);
    expect(await snapshots()).toEqual([
      expect.objectContaining({
        id: expect.stringMatching(/^unreadable-/),
        value: '["a',
      }),
    ]);
  });
});

describe("own exercises", () => {
  it("has an exercise at once, and after opening the store again", async () => {
    const id = await exercises.createOwn({ ...press(), name: "  Landmine press " });
    const expected = {
      id,
      name: "Landmine press",
      muscles: { main: ["front-delts"], helping: [] },
      equipment: ["barbell"],
      metric: "weight",
    };
    expect(id).toEqual(expect.any(String));
    expect(await exercises.own()).toEqual([expected]);
    await openAgain();
    expect(await exercises.own()).toEqual([expected]);
    expect(await store.get("own-exercise", id)).toEqual(expected);
  });

  it("are by name, and two may have the same", async () => {
    const ids = [];
    for (const name of ["Zercher carry", "arm circle", "Zercher carry"]) {
      ids.push(await exercises.createOwn({ ...press(), name }));
    }
    expect(new Set(ids).size).toBe(3);
    expect((await exercises.own()).map((one) => one.name)).toEqual([
      "arm circle",
      "Zercher carry",
      "Zercher carry",
    ]);
  });

  it.each(["", "   "])("refuses the name %j", async (name) => {
    await expect(exercises.createOwn({ ...press(), name })).rejects.toThrow("name");
    expect(await exercises.own()).toEqual([]);
  });
});

describe("muscles", () => {
  it("are those of the catalog, of an own exercise, or null", async () => {
    const id = await exercises.createOwn(press());
    const bench = byId("barbell-bench-press")!;

    expect(await exercises.muscles("barbell-bench-press")).toEqual({
      main: bench.primary,
      helping: bench.secondary,
    });
    expect(await exercises.muscles(id)).toEqual({ main: ["front-delts"], helping: [] });
    expect(await exercises.muscles("unknown")).toBeNull();
  });

  it("are a copy of the catalog", async () => {
    const before = [...byId("barbell-bench-press")!.primary];
    (await exercises.muscles("barbell-bench-press"))!.main.push("neck");
    expect(byId("barbell-bench-press")!.primary).toEqual(before);
  });
});

describe("the mock", () => {
  it("does the same", async () => {
    const mock = mockExercises({ favorites: ["a"] });
    await mock.setFavorite("b", true);
    await mock.setFavorite("a", false);
    expect(await mock.favorites()).toEqual(["b"]);

    const id = await mock.createOwn({ ...press(), name: " Landmine press " });
    await mock.createOwn({ ...press(), name: "Arm circle" });
    expect((await mock.own()).map((one) => one.name)).toEqual(["Arm circle", "Landmine press"]);
    await expect(mock.createOwn({ ...press(), name: " " })).rejects.toThrow("name");
    expect(await mock.muscles(id)).toEqual({ main: ["front-delts"], helping: [] });
    expect((await mock.muscles("barbell-bench-press"))?.main).toEqual(
      byId("barbell-bench-press")!.primary,
    );
    expect(await mock.muscles("unknown")).toBeNull();
  });
});
