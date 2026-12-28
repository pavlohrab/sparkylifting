import { byId } from "../src/catalog/types";
import { easier, EMPTY_BAR_KG, heavierKg, lighterKg, nearEmptyBar } from "../src/core/loads";
import { routineExercise } from "../src/core/routineTypes";

function exerciseOf(id: string) {
  const found = byId(id);
  if (!found) throw new Error(`No exercise ${id}`);
  return routineExercise(found);
}

const bench = exerciseOf("barbell-bench-press");
const dumbbells = exerciseOf("dumbbell-bench-press");
const snatch = exerciseOf("kettlebell-single-arm-snatch");
const legPress = exerciseOf("leg-press");
const carry = exerciseOf("dumbbell-farmers-walk");
const own = routineExercise({
  id: "own-1",
  name: "Sled pull",
  muscles: null,
  equipment: [],
  metric: "weight",
});
const assisted = exerciseOf("assisted-pull-up");
const pushUp = exerciseOf("push-up");

describe("lighterKg", () => {
  it.each([
    [bench, 85, 75],
    [bench, 62.5, 55],
    [bench, 40, 35],
    [bench, 22.5, 20],
    [bench, 20, 20],
    [bench, 15, 15],
    [dumbbells, 20, 18],
    [dumbbells, 2, 2],
    [snatch, 16, 12],
    [snatch, 4, 4],
    [legPress, 100, 90],
    [carry, 20, 18],
    [own, 20, 17.5],
    [assisted, 30, 35],
    [pushUp, 0, 0],
  ])("$catalogId at %#: %s kg gives %s", (exercise, kg, expected) => {
    expect(lighterKg(exercise, kg)).toBe(expected);
  });
});

describe("heavierKg", () => {
  it.each([
    [bench, 55, 57.5],
    [{ ...bench, stepKg: 5 }, 55, 60],
    [dumbbells, 18, 20],
    [snatch, 12, 16],
    [legPress, 90, 95],
    [carry, 20, 22],
    [own, 17.5, 20],
    [assisted, 30, 25],
    [assisted, 5, 5],
    [assisted, 2, 2],
    [pushUp, 0, 0],
  ])("$catalogId at %#: %s kg gives %s", (exercise, kg, expected) => {
    expect(heavierKg(exercise, kg)).toBe(expected);
  });
});

it("keeps 0 kg, which is no weight, also with a step", () => {
  for (const exercise of [bench, dumbbells, assisted]) {
    expect(lighterKg(exercise, 0)).toBe(0);
    expect(heavierKg(exercise, 0)).toBe(0);
  }
});

it("keeps every weight without a step", () => {
  expect(lighterKg(pushUp, 10)).toBe(10);
  expect(heavierKg(pushUp, 10)).toBe(10);
});

it("has no rounding mistakes with small steps", () => {
  expect(lighterKg({ ...own, stepKg: 1.25 }, 31)).toBe(27.5);
  expect(heavierKg({ ...own, stepKg: 1.25 }, 26.25)).toBe(27.5);
  expect(heavierKg({ ...own, stepKg: 0.1 }, 0.2)).toBe(0.3);
  expect(lighterKg({ ...own, stepKg: 0.5 }, 3)).toBe(2.5);
});

it("gives the easier one of two weights", () => {
  expect(easier(bench, 55, 62.5)).toBe(55);
  expect(easier(assisted, 30, 35)).toBe(35);
});

it("knows a barbell near the empty bar", () => {
  expect(nearEmptyBar(bench, 22)).toBe(true);
  // 10% less than 22.5 kg is 20.25 kg, which rounds down to the empty bar and not under it
  expect(nearEmptyBar(bench, 22.5)).toBe(false);
  expect(nearEmptyBar(bench, 25)).toBe(false);
  expect(nearEmptyBar(dumbbells, 20)).toBe(false);
  expect(nearEmptyBar({ ...bench, stepKg: 0 }, 20)).toBe(false);
});

it("never turns lighter and heavier around", () => {
  // A linear congruential generator, so every run checks the same weights
  let seed = 1;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const wrong: string[] = [];
  for (const exercise of [bench, dumbbells, assisted]) {
    for (const stepKg of [0, 0.5, 1.25, 2, 2.5, 4, 5]) {
      for (let run = 0; run < 1000; run++) {
        // Quarters of a kg from 0 to 300
        const kg = Math.floor(random() * 1201) / 4;
        const e = { ...exercise, stepKg };
        const less = lighterKg(e, kg);
        const more = heavierKg(e, kg);
        const underBar = e.catalogId === bench.catalogId && less < Math.min(kg, EMPTY_BAR_KG);
        if (easier(e, less, kg) !== less || easier(e, more, kg) !== kg || underBar) {
          wrong.push(`${e.catalogId} step ${stepKg} at ${kg}: ${less}, ${more}`);
        }
      }
    }
  }
  expect(wrong).toEqual([]);
});
