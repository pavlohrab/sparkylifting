import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import ts from "typescript";
import type { Muscle } from "../src/catalog/types";
import { NO_BODY } from "../src/core/body";
import type { Body, Injury, Mark, Moment } from "../src/core/body";
import { stateOf } from "../src/core/bodyState";
import { addLog } from "../src/log";
import { liveBody, markChanges, withMark } from "../src/services/liveBody";
import { mockBody } from "../src/services/mockBody";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createFileTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const on = (day: number, hour = 10): Moment => {
  const date = `2026-12-${day}`;
  return { day: date, at: `${date}T${hour}:00:00.000Z` };
};
const now = on(27);
const today = now.day;

let folder: string;
let db: Awaited<ReturnType<typeof createFileTestDb>>;
let store: LocalStore;

beforeEach(async () => {
  jest.mocked(addLog).mockClear();
  folder = mkdtempSync(join(tmpdir(), "body-"));
  db = await createFileTestDb(join(folder, "store.db"));
  store = await openStore(db);
});
afterEach(() => {
  jest.restoreAllMocks();
  db.close();
  rmSync(folder, { recursive: true });
});

/** As after a new start of the app. */
const reopened = async () => liveBody(await openStore(db));
const dump = () => db.all<{ id: string }>("SELECT * FROM store_rows ORDER BY kind, id");

/** Without the ids: such as "chest hurt 27", and with its end "chest hurt 20-27". */
const short = ({ muscle, kind, from, to }: Mark) =>
  `${muscle} ${kind} ${from.day.slice(8)}${to ? `-${to.day.slice(8)}` : ""}`;
const shorts = ({ marks, over }: Body) => ({
  marks: marks.map(short).sort(),
  over: (over as Mark[]).map(short).sort(),
});

const openMark: Mark = { id: "a", muscle: "chest", kind: "hurt", from: on(20), to: null };

/** Makes the next write throw, `after` its COMMIT or in place of it. */
function failOnce(after: boolean) {
  const { transaction } = db;
  jest.spyOn(db, "transaction").mockImplementationOnce(async (task) => {
    if (after) await transaction(task);
    throw new Error("disk error");
  });
}

describe.each([
  ["live", () => liveBody(store)],
  ["mock", () => mockBody()],
])("the %s marks", (_name, make) => {
  it("are none at first", async () => {
    expect(await make().read(today)).toEqual(NO_BODY);
  });

  it("come back with their start", async () => {
    const body = make();
    await body.mark(["front-delts"], "hurt", now);
    expect(await body.read(today)).toEqual({
      ...NO_BODY,
      marks: [{ id: expect.any(String), muscle: "front-delts", kind: "hurt", from: now, to: null }],
    });
  });

  it("leave out a soreness after two days, and never a pain", async () => {
    const body = make();
    await body.mark(["chest"], "sore", on(25));
    await body.mark(["lats"], "sore", on(26));
    await body.mark(["quads"], "hurt", on(10));
    expect(shorts(await body.read(today))).toEqual({
      marks: ["lats sore 26", "quads hurt 10"],
      over: [],
    });
  });

  it("start again when a soreness from before is marked again", async () => {
    const body = make();
    await body.mark(["chest"], "sore", on(25));
    const { undo } = await body.mark(["chest"], "sore", now);
    expect(shorts(await body.read(today))).toEqual({
      marks: ["chest sore 27"],
      over: ["chest sore 25-27"],
    });
    await undo();
    expect(shorts(await body.read(today))).toEqual({ marks: [], over: [] });
    expect(shorts(await body.read("2026-12-26")).marks).toEqual(["chest sore 25"]);
  });

  it("move to the closed ones, and back with undo", async () => {
    const body = make();
    await body.mark(["chest"], "hurt", on(20));
    const before = await body.read(today);
    const { undo } = await body.unmark(["chest"], now);
    expect(await body.read(today)).toEqual({
      ...NO_BODY,
      over: [{ ...before.marks[0], to: now }],
    });
    await undo();
    expect(await body.read(today)).toEqual(before);
  });

  it("keep the first start of a pain", async () => {
    const body = make();
    await body.mark(["chest"], "hurt", on(20));
    const before = await body.read(today);
    const { undo } = await body.mark(["chest"], "hurt", now);
    expect(await body.read(today)).toEqual(before);
    await undo();
    expect(await body.read(today)).toEqual(before);
  });

  it.each([
    ["sore", "hurt"],
    ["hurt", "sore"],
  ] as const)("close %s for %s, and undo leaves only the old one", async (old, next) => {
    const body = make();
    await body.mark(["chest"], old, on(26));
    const before = await body.read(today);
    const { undo } = await body.mark(["chest"], next, now);
    expect(shorts(await body.read(today))).toEqual({
      marks: [`chest ${next} 27`],
      over: [`chest ${old} 26-27`],
    });
    await undo();
    expect(await body.read(today)).toEqual(before);
  });

  it("are one for each muscle, also when a muscle comes twice", async () => {
    const body = make();
    await body.mark(["chest", "lats", "chest"], "hurt", now);
    expect(shorts(await body.read(today)).marks).toEqual(["chest hurt 27", "lats hurt 27"]);
  });

  it("are one when two taps come at the same time", async () => {
    const body = make();
    await Promise.all([1, 2].map(() => body.mark(["chest"], "hurt", now)));
    expect(shorts(await body.read(today)).marks).toEqual(["chest hurt 27"]);
  });

  it("change nothing for a muscle without a mark, and for no muscle", async () => {
    const body = make();
    await body.mark(["chest"], "hurt", now);
    const before = await body.read(today);
    await (await body.unmark(["lats"], now)).undo();
    await (await body.unmark([], now)).undo();
    await (await body.mark([], "hurt", now)).undo();
    expect(await body.read(today)).toEqual(before);
  });

  it("stay as a later tap left them, also with undo", async () => {
    const body = make();
    const marked = await body.mark(["chest", "lats"], "hurt", on(26));
    const closed = await body.unmark(["chest"], now);
    await body.mark(["chest"], "sore", on(27, 11));
    await closed.undo();
    await marked.undo();
    // The chest was changed later, the lats weren't.
    expect(shorts(await body.read(today))).toEqual({
      marks: ["chest sore 27"],
      over: ["chest hurt 26-27"],
    });
  });

  it("go back one after another, and a second undo changes nothing", async () => {
    const body = make();
    const hurt = await body.mark(["chest"], "hurt", on(26));
    const gone = await body.unmark(["chest"], now);
    const sore = await body.mark(["chest"], "sore", on(27, 11));
    await sore.undo();
    await gone.undo();
    await gone.undo();
    expect(shorts(await body.read(today))).toEqual({ marks: ["chest hurt 26"], over: [] });
    await hurt.undo();
    await gone.undo();
    expect(await body.read(today)).toEqual(NO_BODY);
  });

  it("are as they were at the call", async () => {
    const body = make();
    const muscles: Muscle[] = ["chest"];
    const moment = on(27);
    const done = body.mark(muscles, "hurt", moment);
    muscles[0] = "lats";
    moment.day = "2026-01-01";
    await done;
    expect(shorts(await body.read(today)).marks).toEqual(["chest hurt 27"]);
  });

  it("keep what they have when a returned one changes", async () => {
    const body = make();
    await body.mark(["chest"], "hurt", now);
    const got = await body.read(today);
    got.marks[0]!.from.day = "2026-01-01";
    got.marks.length = 0;
    got.workouts.push({ startedAt: "", finishedAt: "", day: "", sport: "lift", good: true });
    expect(shorts(await body.read(today)).marks).toEqual(["chest hurt 27"]);
    expect((await body.read(today)).workouts).toEqual([]);
  });

  it("make the first time back", async () => {
    const body = make();
    await body.mark(["chest"], "hurt", on(20));
    expect(stateOf("chest", await body.read(today), today)).toBe("hurt");
    await body.unmark(["chest"], now);
    expect(stateOf("chest", await body.read(today), today)).toBe("back");
  });
});

describe("in the file", () => {
  it("each mark is a row of its own, also after opening the store again", async () => {
    await liveBody(store).mark(["chest", "lats"], "hurt", now);
    const rows = await store.rows();
    expect(rows).toHaveLength(2);
    for (const { kind, id, value } of rows) {
      expect(kind).toBe("mark");
      expect(value).toEqual({ ...openMark, id, muscle: expect.any(String), from: now });
    }
    expect(shorts(await (await reopened()).read(today)).marks).toEqual([
      "chest hurt 27",
      "lats hurt 27",
    ]);
  });

  it("a pain that is marked again writes nothing", async () => {
    await liveBody(store).mark(["chest"], "hurt", on(20));
    const before = await dump();
    await liveBody(store).mark(["chest"], "hurt", now);
    expect(await dump()).toEqual(before);
  });

  it("a soreness that is over stays open", async () => {
    await liveBody(store).mark(["chest"], "sore", on(20));
    const before = await dump();
    await liveBody(store).read(today);
    expect(await dump()).toEqual(before);
  });

  it("two services on one store take turns", async () => {
    await Promise.all([1, 2].map(() => liveBody(store).mark(["chest"], "hurt", now)));
    expect(await dump()).toHaveLength(1);
  });

  it("a mark that changed since we read it is read again", async () => {
    await store.write([{ kind: "mark", id: "a", value: openMark }]);
    const { write } = store;
    jest.spyOn(store, "write").mockImplementationOnce(async (changes) => {
      await write([{ kind: "mark", id: "a", value: { ...openMark, from: on(19) } }]);
      return write(changes);
    });
    await liveBody(store).unmark(["chest"], now);
    expect(shorts(await liveBody(store).read(today)).over).toEqual(["chest hurt 19-27"]);
  });
});

describe("a write that throws", () => {
  const steps = ["mark", "unmark", "undo mark", "undo unmark"];

  /** Runs the step and gives what the file has before and after it. */
  async function run(step: string, after: boolean) {
    const body = liveBody(store);
    await body.mark(["chest"], "sore", on(26));
    const act = () =>
      step.endsWith("unmark")
        ? body.unmark(["chest"], now)
        : body.mark(["chest", "lats"], "hurt", now);
    const last = step.startsWith("undo") ? (await act()).undo : act;
    const before = await dump();
    failOnce(after);
    return { body, last, before };
  }

  it.each(steps)("after its COMMIT counts, in %s", async (step) => {
    const { last, before } = await run(step, true);
    await last();
    expect(await dump()).not.toEqual(before);
  });

  it.each(steps)("without one fails and changes nothing, in %s", async (step) => {
    const { last, before } = await run(step, false);
    await expect(last()).rejects.toThrow("disk error");
    expect(await dump()).toEqual(before);
    // The next one goes on.
    await last();
    expect(await dump()).not.toEqual(before);
  });

  it("after its COMMIT can still be undone", async () => {
    const { body, last } = await run("mark", true);
    await ((await last()) as { undo(): Promise<void> }).undo();
    expect(shorts(await body.read(today))).toEqual({ marks: ["chest sore 26"], over: [] });
  });
});

describe("a broken row", () => {
  it.each([
    ["null", null],
    ["a text", "chest"],
    ["no id", { ...openMark, id: undefined }],
    ["an unknown muscle", { ...openMark, muscle: "tail" }],
    ["an unknown kind", { ...openMark, kind: "odd" }],
    ["no start", { ...openMark, from: undefined }],
    ["a start without a day", { ...openMark, from: { day: "soon", at: now.at } }],
    ["no end", { ...openMark, to: undefined }],
    ["an end without a time", { ...openMark, to: { day: today, at: "late" } }],
  ])("with %s hides only itself and stays", async (_what, value) => {
    const body = liveBody(store);
    await store.write([{ kind: "mark", id: "a", value: openMark }]);
    await db.run("UPDATE store_rows SET value = ?", [JSON.stringify(value)]);
    const [broken] = await dump();
    await body.mark(["chest", "lats"], "hurt", now);
    jest.mocked(addLog).mockClear();
    expect(shorts(await body.read(today)).marks).toEqual(["chest hurt 27", "lats hurt 27"]);
    expect(addLog).toHaveBeenCalledTimes(1);
    expect(addLog).toHaveBeenCalledWith(expect.stringContaining("Could not read"), "ERROR");
    await (await body.unmark(["chest"], now)).undo();
    await body.unmark(["chest", "lats"], now);
    expect((await dump()).find(({ id }) => id === "a")).toEqual(broken);
  });

  it("that isn't JSON hides only itself and stays", async () => {
    const body = liveBody(store);
    await store.write([{ kind: "mark", id: "a", value: openMark }]);
    await db.run("UPDATE store_rows SET value = ?", ["{damaged"]);
    const [broken] = await dump();
    await body.mark(["chest"], "hurt", now);
    expect(shorts(await body.read(today)).marks).toEqual(["chest hurt 27"]);
    await body.unmark(["chest"], now);
    expect((await dump()).find(({ id }) => id === "a")).toEqual(broken);
  });
});

describe("withMark and markChanges", () => {
  it("give nothing for nothing", () => {
    expect(markChanges({ opened: [], closed: [] })).toEqual([]);
    expect(withMark([], [], "hurt", now)).toEqual({ opened: [], closed: [] });
  });

  it("leave closed marks and the given ones as they are", () => {
    const old: Mark = { ...openMark, kind: "sore", from: on(26) };
    const marks = [old, { ...openMark, id: "b", to: on(21) }];
    const before = structuredClone(marks);
    const { opened, closed } = withMark(marks, ["chest"], "hurt", now);
    expect(closed).toEqual([{ ...old, to: now }]);
    expect(opened).toEqual([{ ...openMark, id: expect.any(String), from: now }]);
    expect(marks).toEqual(before);
  });

  it("make rows that a finish can write", async () => {
    await store.write([{ kind: "mark", id: "a", value: { ...openMark, kind: "sore" } }]);
    const { marks } = await liveBody(store).read("2026-12-20");
    await store.write(markChanges(withMark(marks, ["chest", "lats"], "hurt", now)));
    expect(shorts(await liveBody(store).read(today))).toEqual({
      marks: ["chest hurt 27", "lats hurt 27"],
      over: ["chest sore 20-27"],
    });
  });

  it("never write a new mark over a row", () => {
    const { opened } = withMark([], ["chest"], "hurt", now);
    expect(markChanges({ opened, closed: [] })).toEqual([
      { kind: "mark", id: opened[0]!.id, value: opened[0], ifChange: 0 },
    ]);
  });
});

test("the mock can start with a body", async () => {
  const injury: Injury = {
    id: "i",
    area: "knee",
    side: "left",
    cleared: null,
    from: on(1),
    to: null,
  };
  const start: Partial<Body> = {
    marks: [openMark],
    injuries: [injury],
    over: [
      { ...injury, id: "j", to: on(2) },
      { ...openMark, id: "b", to: on(21) },
    ],
    tired: { quads: { daysLeft: 1, from: "Legs" } },
  };
  const body = mockBody(start);
  expect(await body.read(today)).toEqual({ ...NO_BODY, ...start });
  await body.unmark(["chest"], now);
  expect((await body.read(today)).over).toHaveLength(3);
  expect(start.marks).toEqual([openMark]);
});

test("the mock makes its own ids, and never one that is there", async () => {
  const body = mockBody({ marks: [{ ...openMark, id: "mark-1" }] });
  await body.mark(["lats", "quads"], "hurt", on(27, 11));
  const ids = (await body.read(today)).marks.map(({ id }) => id);
  expect(ids).toEqual(["mark-1", "mark-2", "mark-3"]);
});

describe("a phone that stops", () => {
  let built: string;

  /** Puts a file and all that it imports into `built` as JavaScript, for a process without Jest. */
  function build(file: string) {
    const root = join(__dirname, "..");
    const target = join(built, relative(root, file).replace(/\.ts$/, ".js"));
    if (existsSync(target)) return;
    const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, outputText);
    for (const [, from] of outputText.matchAll(/require\("(\.[^"]+)"\)/g)) {
      build(`${join(dirname(file), from!)}.ts`);
    }
  }

  beforeAll(() => {
    built = mkdtempSync(join(tmpdir(), "kill-"));
    build(join(__dirname, "helpers/killAt.ts"));
    const crypto = join(built, "node_modules/expo-crypto");
    mkdirSync(crypto, { recursive: true });
    writeFileSync(
      join(crypto, "index.js"),
      'exports.randomUUID = () => require("node:crypto").randomUUID();',
    );
  });
  afterAll(() => rmSync(built, { recursive: true }));

  const start = { marks: ["biceps hurt 20", "front-delts sore 26"], over: [] };
  const marked = {
    marks: ["biceps hurt 20", "chest hurt 27", "front-delts hurt 27"],
    over: ["front-delts sore 26-27"],
  };
  const unmarked = { marks: [], over: ["biceps hurt 20-27", "front-delts sore 26-27"] };

  it.each([
    ["mark", start, marked],
    ["unmark", start, unmarked],
    ["undo mark", marked, start],
    ["undo unmark", unmarked, start],
  ])(
    "at any step of %s has the old marks or the new ones",
    async (action, before, after) => {
      const seen: string[] = [];
      for (let at = 1; ; at++) {
        const path = join(folder, `${at}.db`);
        const own = await createFileTestDb(path);
        const body = liveBody(await openStore(own));
        await body.mark(["biceps"], "hurt", on(20));
        await body.mark(["front-delts"], "sore", on(26));
        const { signal, status, stderr } = spawnSync(
          process.execPath,
          [join(built, "__tests__/helpers/killAt.js"), path, action, String(at)],
          { encoding: "utf8" },
        );
        const found = shorts(await liveBody(await openStore(own)).read(today));
        own.close();
        if (signal === null) {
          expect([status, stderr]).toEqual([0, ""]);
          expect(found).toEqual(after);
          break;
        }
        expect(signal).toBe("SIGKILL");
        expect([before, after]).toContainEqual(found);
        seen.push(JSON.stringify(found) === JSON.stringify(before) ? "old" : "new");
      }
      // Killed on both sides of the COMMIT, and never back to the old marks after the new ones.
      expect(seen.join(" ")).toMatch(/^(old ){5,}new( new)*$/);
    },
    60_000,
  );
});
