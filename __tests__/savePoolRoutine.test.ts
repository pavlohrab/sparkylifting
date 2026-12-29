import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fitToLevel, PARTS, partText } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import type { Routine } from "../src/core/routineTypes";
import { doseText } from "../src/core/swim";
import { formOf, noteOf } from "../src/screens/poolWords";
import { liveRoutines } from "../src/services/liveRoutines";
import { liveSwims } from "../src/services/liveSwims";
import { mockBody } from "../src/services/mockBody";
import { mockRoutines } from "../src/services/mockRoutines";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { createFileTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const TODAY = "2026-12-28";
const polo: Routine = {
  id: "p",
  name: "Fast legs",
  folder: "Water polo",
  sport: "polo",
  place: "alone",
  parts: [
    { part: "easy", repeats: 1, meters: 200, restSeconds: 0 },
    { part: "jump", repeats: 5, seconds: 20, reps: 5, restSeconds: 60 },
    { part: "fly", repeats: 4, meters: 25, restSeconds: 30 },
    { part: "easy", repeats: 2, meters: 50, restSeconds: 15 },
  ],
};
const swim: Routine = {
  id: "s",
  name: "Long swim",
  folder: "Swimming",
  sport: "swim",
  parts: [{ part: "steady", repeats: 6, meters: 100, restSeconds: 20 }],
};
const injured = () =>
  mockBody({
    injuries: [
      {
        id: "injury-1",
        area: "shoulder",
        side: "left",
        cleared: null,
        from: { day: "2026-12-01", at: "2026-12-01T10:00:00.000Z" },
        to: null,
      },
    ],
  });

let folder: string;
let db: Awaited<ReturnType<typeof createFileTestDb>>;
let store: LocalStore;

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "pool-"));
  db = await createFileTestDb(join(folder, "store.db"));
  store = await openStore(db);
});
afterEach(() => {
  db.close();
  rmSync(folder, { recursive: true });
});

test("a pool routine is the same after a restart, and its draft is gone", async () => {
  const routines = liveRoutines(store);
  await routines.keepDraft(polo);
  await routines.save(polo);
  await routines.save(swim);
  const again = liveRoutines(await openStore(db));
  expect(await again.list()).toEqual([polo, swim]);
  expect(await again.drafts()).toEqual([]);
});

test("the mock saves a pool routine too", async () => {
  const routines = mockRoutines();
  await routines.save(polo);
  expect(await routines.list()).toEqual([polo]);
});

test("a shorter level keeps the saved pool routine and its unsaved changes apart", async () => {
  const routines = liveRoutines(store);
  await routines.save(polo);
  const draft: Routine = { ...polo, name: "Faster legs", parts: polo.parts.slice(0, 2) };
  await routines.keepDraft(draft);
  await liveSwims(store, mockBody()).shortenRoutines(50);
  const fit = (parts: PoolPart[]) => parts.map((part) => fitToLevel(part, 50));
  expect(await routines.list()).toEqual([{ ...polo, parts: fit(polo.parts) }]);
  expect(await routines.drafts()).toEqual([{ ...draft, parts: fit(draft.parts) }]);
});

test("a kill while the routines get shorter loses no unsaved changes", async () => {
  const routines = liveRoutines(store);
  await routines.save(polo);
  const draft: Routine = { ...polo, name: "Faster legs" };
  await routines.keepDraft(draft);
  let writes = 0;
  const killed: LocalStore = {
    ...store,
    write: async (changes) => {
      if (writes++) throw new Error("killed");
      return store.write(changes);
    },
  };
  await liveSwims(killed, mockBody())
    .shortenRoutines(50)
    .catch(() => {});
  const parts = polo.parts.map((part) => fitToLevel(part, 50));
  expect(await routines.list()).toEqual([{ ...polo, parts }]);
  expect(await routines.drafts()).toEqual([{ ...draft, parts }]);
});

const plan = (parts: PoolPart[], place: "alone" | "team" = "team") => ({
  parts,
  place,
  noCornerFrom: null,
  asPlanned: [],
  accepted: {},
});

test("the swimmer has the level, the pace, the pool and the body of now", async () => {
  const swims = liveSwims(store, injured());
  await swims.set({ level: 200, pace: 118, poolMeters: 50 });
  const { body, rows, ...known } = await swims.swimmer(TODAY);
  expect(known).toEqual({ comeback: null, level: 200, pace: 118, poolMeters: 50 });
  expect(body.injuries).toHaveLength(1);
  expect(rows).toHaveLength(1);
});

test("a swim is shown with the injury, and the routine keeps butterfly", async () => {
  const swims = liveSwims(store, injured());
  await swims.set({ level: 400 });
  const parts = [PARTS.fly.usual];
  const [row] = await swims.show(plan(parts), TODAY);
  expect(row!.planned.part).toBe("fly");
  expect(row!.now?.part).not.toBe("fly");
  expect(parts).toEqual([PARTS.fly.usual]);
});

test("with an injury each part says when today is different from what is written", async () => {
  let seed = 7;
  const random = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  const ids = Object.keys(PARTS) as PoolPartId[];
  const swims = liveSwims(store, injured());
  for (let turn = 0; turn < 200; turn++) {
    const level = ([25, 50, 100, 200, 400] as const)[turn % 5]!;
    const place = turn % 2 ? "alone" : "team";
    await swims.set({ level });
    const parts = Array.from({ length: 1 + random(8) }, () => {
      const { usual } = PARTS[ids[random(ids.length)]!];
      return { ...usual, repeats: usual.repeats + random(6) };
    });
    const rows = await swims.show(plan(parts, place), TODAY);
    const silent = parts.flatMap((part, i) => {
      const written = formOf(part, place, 25, level).part;
      const now = rows[i]!.now;
      const isSame = now?.part === written.part && doseText(now) === doseText(written);
      return isSame || noteOf(rows, i, written) ? [] : [{ written, row: rows[i] }];
    });
    expect(silent).toEqual([]);
  }
});

test("No ball today counts on that day only", async () => {
  const swims = liveSwims(store, mockBody());
  await swims.set({ level: 400, noBallOn: TODAY });
  const partOn = async (day: string) =>
    (await swims.show(plan([PARTS.dribble.usual]), day))[0]!.now?.part;
  expect(await partOn(TODAY)).not.toBe("dribble");
  expect(await partOn("2026-12-29")).toBe("dribble");
});

test("no name of a part has a number that its own dose can contradict", () => {
  const four = PARTS.four.usual;
  expect(partText(four).name).toBe("4 minutes hard");
  expect(partText(fitToLevel(four, 100))).toEqual({
    name: "Hard swimming",
    how: "Swim hard at a pace you can just hold to the end.",
  });
  const others = (Object.keys(PARTS) as PoolPartId[]).filter((id) => id !== "four");
  expect(others.filter((id) => /\d/.test(PARTS[id].name))).toEqual([]);
  expect(doseText(PARTS.strokes.usual)).toBe("4 × 25 m, 70%");
});
