import { fireEvent, screen } from "@testing-library/react-native";
import { dayBefore } from "../src/core/body";
import { PARTS } from "../src/core/poolParts";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";
import type { PoolRoutine } from "../src/core/routineTypes";
import { swimNow, type Swimmer, type SwimRow } from "../src/core/swimNow";
import { swimBack } from "../src/core/swimBreak";
import type { DoneExercise, WorkoutRecord } from "../src/core/workoutTypes";
import { Swim } from "../src/screens/Swim";
import { liveBody } from "../src/services/liveBody";
import { liveSwims } from "../src/services/liveSwims";
import { liveWorkout } from "../src/services/liveWorkout";
import { mockBody } from "../src/services/mockBody";
import { mockExercises } from "../src/services/mockExercises";
import { mockSwims } from "../src/services/mockSwims";
import { mockWorkout } from "../src/services/mockWorkout";
import { mockStore } from "../src/services/store/mockStore";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));

const TODAY = "2026-12-27";
const NOW = "2026-12-27T10:00:00.000Z";
const alarm = { set: jest.fn(), exact: jest.fn(), openExactSettings: jest.fn() };

const part = (id: PoolPartId, more: Partial<PoolPart> = {}): PoolPart => ({
  ...PARTS[id].usual,
  ...more,
});
const routine = (parts: PoolPart[], sport: "swim" | "polo" = "swim"): PoolRoutine => ({
  ...{ id: "s1", name: "Evening", folder: null, sport, place: "team", parts },
});
const PLAN = routine([
  part("easy", { repeats: 1, meters: 200 }),
  part("steady", { repeats: 10, meters: 100 }),
  part("egg", { repeats: 6, seconds: 60 }),
  part("easy", { repeats: 1, meters: 100 }),
]);

const set = { meters: 100, seconds: null, reps: null, restSeconds: 0, kg: 0, warmup: false };
const exercise = (done: number, planned = done): DoneExercise =>
  ({
    ...{ entryId: "e", key: "pool:steady", name: "Steady", planned, pain: null },
    sets: Array.from({ length: done }, () => set),
  }) as unknown as DoneExercise;
/** A finished swim of this many days ago. */
function swim(ago: number, more: Partial<WorkoutRecord> = {}): WorkoutRecord {
  const date = dayBefore(TODAY, ago);
  const at = `${date}T10:00:00.000Z`;
  return {
    ...{ id: `w${ago}`, date, startedAt: at, finishedAt: at, name: "Evening", sport: "swim" },
    ...{ routineId: null, feel: null, pain: false, exercises: [exercise(4)] },
    ...more,
  } as WorkoutRecord;
}

describe("the part after a break", () => {
  test.each([
    [20, null],
    [21, 0.8],
    [27, 0.8],
    [28, 0.7],
    [83, 0.7],
    [84, 0.6],
    [364, 0.6],
    [365, 0.5],
  ])("after %i days a swim starts at %s, as a lift does", (days, expected) => {
    expect(swimBack([swim(days)], TODAY)?.part ?? null).toBe(expected);
  });

  test("counts from the last swim of any kind, and lifting doesn't shorten it", () => {
    expect(swimBack([swim(60), swim(5, { sport: "polo" })], TODAY)).toBeNull();
    expect(swimBack([swim(60), swim(5, { sport: "lift" })], TODAY)?.weeksAway).toBe(8);
  });

  test("goes up in weekly steps to the whole after good swims", () => {
    const eased = { eased: true as const };
    // 8 weeks away: 4 weeks back
    const log = [swim(84), swim(28, eased)];
    expect(swimBack([...log], dayBefore(TODAY, 21))!.part).toBeCloseTo(0.775);
    log.push(swim(21, eased), swim(14, eased), swim(7, eased));
    expect(swimBack(log, TODAY)).toBeNull();
  });

  test("a hard swim keeps the part, and a good swim as planned ends it", () => {
    const log = [swim(84), swim(9, { eased: true, feel: "hard" })];
    expect(swimBack(log, TODAY)).toMatchObject({ part: 0.7, tooHard: true });
    expect(swimBack([swim(84), swim(9)], TODAY)).toBeNull();
  });
});

test("after a swim that hurt on the way back, the next one is shorter than that one", () => {
  const eased = { eased: true as const };
  const first = swim(14, eased);
  const hurt = swim(7, { ...eased, pain: true });
  const without = swimBack([swim(98), first, swim(7, eased)], TODAY)!.part;
  expect(swimBack([swim(98), first, hurt], TODAY)!.part).toBeLessThan(without * 0.71);
  // Also the first one back, which leaves the routine as it is
  expect(swimBack([swim(84), swim(2, { ...eased, pain: true })], TODAY)!.part).toBeCloseTo(0.49);
  // A swim that hurt before the break made the routine shorter itself
  expect(swimBack([swim(35, { pain: true })], TODAY)!.part).toBe(0.7);
});

test("a swim whose start was moved back is still the last one, so its pain counts", () => {
  const eased = { eased: true as const };
  const date = dayBefore(TODAY, 2);
  const morning = { startedAt: `${date}T10:00:00.000Z`, finishedAt: `${date}T11:00:00.000Z` };
  // Started at 11:30, and at Finish the person said two and a half hours
  const moved = { startedAt: `${date}T09:30:00.000Z`, finishedAt: `${date}T12:00:00.000Z` };
  const log = [
    swim(84),
    swim(2, { ...eased, ...morning }),
    swim(2, { ...eased, ...moved, id: "second", pain: true }),
  ];
  expect(swimBack(log, TODAY)!.part).toBeCloseTo(0.49);
});

test("an old swim that was ended on the server only today is no last time", () => {
  const late = { ...swim(40), finishedAt: `${TODAY}T10:00:00.000Z` };
  expect(swimBack([late, swim(30), swim(20), swim(10), swim(2)], TODAY)).toBeNull();
});

const BODY = { marks: [], injuries: [] } as unknown as Swimmer["body"];
const swimmer = (more: Partial<Swimmer> = {}): Swimmer => ({
  ...{ body: BODY, comeback: null, rows: [], level: 400, pace: null, poolMeters: 25 },
  ...more,
});
const planOf = (parts: PoolPart[]) => ({
  ...{ parts, place: "team" as const, noBall: false, easy: false, noCornerFrom: null },
  ...{ asPlanned: [], accepted: {}, done: {} },
});
const back = (at: number, weeksAway: number | null = 5) => ({
  part: at,
  weeksAway,
  tooHard: false,
});
const amounts = (rows: SwimRow[]) =>
  rows.map(({ now }) => now && [now.part, now.repeats, now.seconds ?? now.meters]);

describe("what a break takes off a swim", () => {
  test("fewer repeats or seconds, and the warm-up and cool-down stay", () => {
    const rows = swimNow(planOf(PLAN.parts), swimmer({ back: back(0.7) }));
    expect(amounts(rows)).toEqual([
      ["easy", 1, 200],
      ["steady", 7, 100],
      ["egg", 6, 40],
      ["easy", 1, 100],
    ]);
    expect(rows.map(({ why }) => why)).toEqual([
      "",
      "Shorter, because your last time was 5 weeks ago.",
      "Shorter, because your last time was 5 weeks ago.",
      "",
    ]);
  });

  test("never under 1 repeat", () => {
    const rows = swimNow(planOf([part("fly", { repeats: 1 })]), swimmer({ back: back(0.5) }));
    expect(rows[0]!.now!.repeats).toBe(1);
  });

  test("no sprints, jumps and shots on the first day after 12 weeks", () => {
    const written: PoolPartId[] = ["sprint", "repeat", "break", "counter", "jump", "shoot"];
    const parts = written.map((id) => part(id));
    const banned = [...written, "turn", "scissor", "kcorner", "driveshot"];
    const ids = (weeks: number | null) =>
      swimNow(planOf(parts), swimmer({ back: back(0.6, weeks) })).flatMap(
        ({ now }) => now?.part ?? [],
      );
    expect(ids(12).filter((id) => banned.includes(id))).toEqual([]);
    expect(ids(11)).toEqual(written);
    expect(ids(null)).toEqual(written);
  });

  test("Do as planned gives the card back as written", () => {
    const plan = { ...planOf(PLAN.parts), unbroken: [1] };
    const rows = swimNow(plan, swimmer({ back: back(0.7) }));
    expect(rows[1]!.now!.repeats).toBe(10);
    expect(rows[1]!.why).toBe("");
  });

  test("never more than the swim without it, and never more after a longer break", () => {
    const all = Object.keys(PARTS) as PoolPartId[];
    let seed = 7;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const shoulder = {
      marks: [],
      injuries: [
        {
          ...{ id: "i", area: "shoulder", side: "left", cleared: null },
          from: { day: TODAY, at: NOW },
        },
      ],
    } as unknown as Swimmer["body"];
    const amount = ({ now }: SwimRow) => (now ? now.repeats * (now.seconds || now.meters || 1) : 0);
    for (let i = 0; i < 400; i++) {
      const parts = Array.from({ length: 1 + random(6) }, () => {
        const usual = PARTS[all[random(all.length)]!].usual;
        return { ...usual, repeats: 1 + random(10) };
      });
      const state = swimmer({ body: i % 3 ? BODY : shoulder });
      const full = swimNow(planOf(parts), state);
      let last: SwimRow[] = full;
      // A longer break: a smaller part
      for (const at of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) {
        const rows = swimNow(planOf(parts), { ...state, back: back(at, null) });
        rows.forEach((row, j) => {
          expect(amount(row)).toBeLessThanOrEqual(amount(full[j]!));
          expect(amount(row)).toBeLessThanOrEqual(amount(last[j]!));
          if (full[j]!.now) expect(row.now!.repeats).toBeGreaterThanOrEqual(1);
        });
        // A part that is swum as written is whole again at the top
        if (at === 1) {
          rows.forEach((row, j) => {
            const alone = !rows.some(({ joined }) => joined === j);
            if (alone && row.now?.part === row.planned.part) expect(row.now).toEqual(full[j]!.now);
          });
        }
        last = rows;
      }
    }
  });
});

describe("the running swim after a break", () => {
  let db: ReturnType<typeof createRawTestDb>;
  let store: LocalStore;
  beforeEach(async () => {
    jest.useFakeTimers({ now: Date.parse(NOW) });
    db = createRawTestDb();
    store = await openStore(db);
  });
  afterEach(() => {
    jest.useRealTimers();
    db.close();
  });
  const put = (value: WorkoutRecord | PoolRoutine) =>
    store.write([
      { kind: "sets" in value || "parts" in value ? "routine" : "workout", id: value.id, value },
    ]);

  async function services() {
    const body = liveBody(store, mockExercises());
    const workout = liveWorkout(store, body, alarm);
    const swims = liveSwims(store, body, workout);
    await swims.set({ level: 400 });
    return { workout, swims, body };
  }
  const repeats = async (swims: Awaited<ReturnType<typeof services>>["swims"]) =>
    (await swims.running(TODAY))!.map(({ now }) => now?.repeats);

  test("is shorter from a swim in the log, and whole again without it", async () => {
    await store.write([{ kind: "workout", id: "w35", value: swim(35) }]);
    const { swims } = await services();
    await swims.start(PLAN, TODAY, false);
    expect(await repeats(swims)).toEqual([1, 7, 6, 1]);
    await store.write([{ kind: "workout", id: "w35", value: null }]);
    expect(await repeats(swims)).toEqual([1, 10, 6, 1]);
  });

  test("saves what was swum, and the routine stays with no line about it", async () => {
    await store.write([{ kind: "workout", id: "w35", value: swim(35) }]);
    await put(PLAN);
    const { swims } = await services();
    await swims.start(PLAN, TODAY, false);
    for (const [i, card] of (await swims.running(TODAY))!.entries()) {
      await swims.tick(i, card.of, TODAY);
    }
    const result = await swims.finish({ feel: null, hurt: "no", repeat: [] }, TODAY);
    expect((await store.get<PoolRoutine>("routine", "s1"))!.parts).toEqual(PLAN.parts);
    const all = await store.list<WorkoutRecord>("workout");
    expect(all.find(({ id }) => id !== "w35")!.eased).toBe(true);
    expect(JSON.stringify(result)).not.toContain("routine stays");
  });
});

test("Do as planned under the sentence makes the part whole again", async () => {
  const store = mockStore();
  const day = new Date(Date.now() - 35 * 86_400_000).toISOString();
  const old = { ...swim(35), date: day.slice(0, 10), startedAt: day, finishedAt: day };
  await store.write([{ kind: "workout", id: old.id, value: old }]);
  const body = mockBody();
  const workout = mockWorkout(store, body);
  const swims = mockSwims({ on: true, level: 400 }, store, body, workout);
  const today = new Date().toISOString().slice(0, 10);
  await swims.start(PLAN, today, false);
  drawScreen(Swim, {}, { swims, workout, body });
  await moment();
  expect(screen.getAllByText("Shorter, because your last time was 5 weeks ago.")).toHaveLength(2);
  fireEvent.press(screen.getAllByRole("button", { name: "Do as planned" })[0]!);
  await moment();
  expect(screen.getByText("10 × 4 lengths (100 m), 70%")).toBeTruthy();
  expect(screen.getAllByText("Shorter, because your last time was 5 weeks ago.")).toHaveLength(1);
});
