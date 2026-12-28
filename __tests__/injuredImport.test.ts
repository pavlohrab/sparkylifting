/** A lift from a file of Hevy during an injury sets no target. */
import type { Injury, InjuryArea } from "../src/core/body";
import { readHevy } from "../src/core/hevyCsv";
import type { WorkoutRecord } from "../src/core/workoutTypes";
import { liveHevy } from "../src/services/liveHevy";
import { liveHistory } from "../src/services/liveHistory";
import { liveRoutines } from "../src/services/liveRoutines";
import { mockExercises } from "../src/services/mockExercises";
import type { LocalStore } from "../src/services/store/storeTypes";
import { hevyCsv, type HevyRow } from "./helpers/hevyFile";
import { BENCH, closeAll, day, newPhone, routine, targetsOn, train } from "./helpers/phone";

jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("expo-crypto", () => ({ randomUUID: () => require("crypto").randomUUID() }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));

beforeEach(() => jest.useFakeTimers({ now: new Date("2026-01-01T10:00:00.000Z") }));
afterEach(() => {
  closeAll();
  jest.useRealTimers();
});

const SQUAT = "barbell-back-squat";
const PUSH = routine("r1", "Push", BENCH, SQUAT);
const NAMES = { [BENCH]: "Bench Press (Barbell)", [SQUAT]: "Squat (Barbell)" };

const at = (n: number) => ({ day: day(n), at: `${day(n)}T20:00:00.000Z` });
const injure = (store: LocalStore, area: InjuryArea, from: number, to: number | null = null) => {
  const value: Injury = {
    ...{ id: "i", area, side: "left", cleared: null },
    ...{ from: at(from), to: to === null ? null : at(to) },
  };
  return store.write([{ kind: "injury", id: "i", value }]);
};
async function bring(store: LocalStore, rows: HevyRow[]) {
  const hevy = liveHevy(store, liveRoutines(store));
  const read = readHevy(hevyCsv(...rows));
  if ("problem" in read) throw new Error(read.problem);
  return hevy.bring(await hevy.look(read.workouts), []);
}
const row = (n: number, kg: number, key: keyof typeof NAMES = BENCH): HevyRow => ({
  ...{ start: `${n} Jan 2026, 12:00`, exercise: NAMES[key]!, kg, reps: 8 },
});
const heaviest = async (store: LocalStore, n: number, key: string = BENCH) =>
  Math.max(...(await targetsOn(store, n, PUSH))[key]!.sets.map(({ kg }) => kg));

test("the target stays the one from before the injury, and the workout stays too", async () => {
  const store = await newPhone();
  await bring(store, [row(3, 60)]);
  await injure(store, "shoulder", 10);
  const before = await heaviest(store, 14);
  expect(before).toBeLessThan(60);

  const { undo } = await bring(store, [row(12, 90), row(12, 100, SQUAT)]);
  expect(await heaviest(store, 14)).toBe(before);
  // A shoulder doesn't stop the squat
  expect(await heaviest(store, 14, SQUAT)).toBe(100);
  const { entries } = await liveHistory(store, mockExercises()).past(10, day(14));
  expect(entries).toHaveLength(2);
  await undo();
  expect(await store.list<WorkoutRecord>("workout")).toHaveLength(1);
});

test("nor after it has healed, and a day after that counts again", async () => {
  const store = await newPhone();
  await bring(store, [row(3, 60), row(12, 90)]);
  await injure(store, "shoulder", 10, 14);
  expect(await heaviest(store, 15)).toBeLessThan(60);
  await train(store, 15, PUSH);
  expect(await heaviest(store, 18)).toBeLessThan(65);
  await bring(store, [row(19, 70)]);
  expect(await heaviest(store, 22)).toBeGreaterThanOrEqual(70);
});

test("one that was only done during the injury gives no weight", async () => {
  const store = await newPhone();
  await injure(store, "shoulder", 10);
  await bring(store, [row(12, 90)]);
  expect(await heaviest(store, 14)).toBe(0);
});

test("random days in a file make no target heavier with an injury, and change nothing without", async () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 25; round += 1) {
    const [without, withThem, other, plain] = [
      await newPhone(),
      await newPhone(),
      await newPhone(),
      await newPhone(),
    ];
    const kgs = [2, 5, 8].map((n) => row(n + random(2), 40 + 5 * random(8)));
    const during = [11, 13, 15].map((n) => row(n + random(2), 40 + 5 * random(14)));
    const healed = random(2) === 0 ? null : 17;
    for (const store of [without, withThem, other, plain]) await bring(store, kgs);
    // An injury that doesn't load the bench is as none
    await injure(other, "ankle", 10, healed);
    for (const store of [without, withThem]) await injure(store, "shoulder", 10, healed);
    for (const store of [withThem, other, plain]) await bring(store, during);
    for (const n of [18, 25]) {
      expect(await heaviest(withThem, n)).toBeLessThanOrEqual(await heaviest(without, n));
      expect(await targetsOn(other, n, PUSH)).toEqual(await targetsOn(plain, n, PUSH));
    }
    closeAll();
  }
});
