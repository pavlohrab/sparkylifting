/** A 50 m pool: distances end at a wall, and never come to more meters than in a 25 m pool. */
import { PARTS } from "../src/core/poolParts";
import { atWall, publicForm } from "../src/core/poolPlace";
import type { PoolPart, PoolPartId } from "../src/core/poolTypes";

const total = ({ repeats, meters = 0 }: PoolPart) => repeats * meters;
const part = (id: PoolPartId, repeats: number, meters: number): PoolPart => ({
  part: id,
  repeats,
  meters,
  restSeconds: 30,
});

test("short repeats become whole lengths, with no more meters", () => {
  expect(atWall(part("steady", 4, 25), 50, 400)).toMatchObject({ repeats: 2, meters: 50 });
  expect(atWall(part("steady", 3, 25), 50, 400)).toMatchObject({ repeats: 1, meters: 50 });
  expect(atWall(part("steady", 4, 75), 50, 400)).toMatchObject({ repeats: 3, meters: 100 });
  expect(atWall(part("steady", 4, 25), 25, 400)).toEqual(part("steady", 4, 25));
});

test("one short repeat, a level below the length and a medley stay as they are", () => {
  expect(atWall(part("steady", 1, 25), 50, 400)).toEqual(part("steady", 1, 25));
  expect(atWall(part("steady", 4, 25), 50, 25)).toEqual(part("steady", 4, 25));
  expect(atWall(part("strokes", 4, 25), 50, 400)).toEqual(part("strokes", 4, 25));
});

test("a part of whole lengths in a public pool halves its repeats in a 50 m pool", () => {
  const once = publicForm(part("sprint", 6, 25), 50, 400).part;
  expect(once).toMatchObject({ repeats: 3, meters: 50 });
  // Also when it is read a second time
  expect(publicForm(once, 50, 400).part).toEqual(once);
});

test("no part comes to more meters in a 50 m pool than in a 25 m pool", () => {
  const ids = Object.keys(PARTS) as PoolPartId[];
  for (const id of ids) {
    for (const repeats of [2, 3, 4, 6, 8]) {
      const given = { ...PARTS[id].usual, repeats };
      if (!given.meters) continue;
      for (const level of [25, 50, 100, 200, 400] as const) {
        expect(total(atWall(given, 50, level))).toBeLessThanOrEqual(total(given));
        expect(total(publicForm(given, 50, level).part)).toBeLessThanOrEqual(
          total(publicForm(given, 25, level).part),
        );
      }
    }
  }
});
