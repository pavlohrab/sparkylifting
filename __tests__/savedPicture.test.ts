import { placed } from "../src/screens/SavedPicture";

const parts = (count: number) => Array.from({ length: count }, () => ({ value: "" }));

test("a row with a value has room for its second line, as the calories of a pool training", () => {
  const { shown } = placed([{ value: "About 70 kcal" }, ...parts(2)]);
  expect(shown.map(({ y }) => y)).toEqual([556, 644, 704]);
});

test("as many rows as before fit, five with a value or seven without", () => {
  expect(placed(Array.from({ length: 9 }, () => ({ value: "40 kg" }))).shown).toHaveLength(5);
  expect(placed(parts(9)).shown).toHaveLength(7);
});
