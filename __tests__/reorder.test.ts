import { dragRows, type DragRow } from "../src/core/reorder";

const rows = (...heights: number[]): DragRow[] =>
  heights.map((height) => ({ height, group: null }));
/** The second and third are a superset. */
const paired: DragRow[] = [
  { height: 80, group: null },
  { height: 80, group: 1 },
  { height: 120, group: 1 },
  { height: 80, group: null },
];

test("a row stays in its place until its edge passes the middle of a neighbor", () => {
  const list = rows(80, 120, 60);
  expect(dragRows(list, 0, 0).order).toEqual([0, 1, 2]);
  expect(dragRows(list, 0, 60).order).toEqual([0, 1, 2]);
  expect(dragRows(list, 0, 61).order).toEqual([1, 0, 2]);
  expect(dragRows(list, 0, 500).order).toEqual([1, 2, 0]);
  expect(dragRows(list, 2, 141).order).toEqual([0, 1, 2]);
  expect(dragRows(list, 2, 139).order).toEqual([0, 2, 1]);
  expect(dragRows(list, 2, -500).order).toEqual([2, 0, 1]);
});

test("the others make room by the height of the row that is dragged", () => {
  const { shifts, places, lifted } = dragRows(rows(80, 120, 60), 0, 500);
  expect(lifted).toEqual([0]);
  expect(shifts).toEqual([220, -80, -80]);
  expect(places).toEqual([180, -80, -80]);
});

test("the row follows the finger, but never leaves the list behind", () => {
  expect(dragRows(rows(80, 120, 60), 1, 50).shifts[1]).toBe(-30);
  expect(dragRows(rows(80, 120, 60), 1, -500).top).toBe(-60);
  expect(dragRows(rows(80, 120, 60), 1, 900).top).toBe(200);
});

test("a superset moves as one, from either of its two", () => {
  for (const index of [1, 2]) {
    expect(dragRows(paired, index, 0).order).toEqual([1, 2, 0, 3]);
    expect(dragRows(paired, index, 500).order).toEqual([0, 3, 1, 2]);
    expect(dragRows(paired, index, 0).lifted).toEqual([1, 2]);
  }
});

test("another row passes a superset as one", () => {
  expect(dragRows(paired, 0, 101).order).toEqual([1, 2, 0, 3]);
  expect(dragRows(paired, 3, 179).order).toEqual([0, 3, 1, 2]);
});

test("an index that is not there changes nothing", () => {
  expect(dragRows(rows(80), 4, 100)).toEqual({
    order: [0],
    shifts: [0],
    places: [0],
    lifted: [],
    top: 0,
  });
});
