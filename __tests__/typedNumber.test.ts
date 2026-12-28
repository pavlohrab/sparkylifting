import { typedNumber } from "../src/core/typedNumber";

test.each([
  ["62,5", 62.5],
  ["62.5", 62.5],
  [" 100 ", 100],
  ["62,", 62],
  [",5", 0.5],
])("%j is read as %d", (text, number) => {
  expect(typedNumber(text)).toBe(number);
});

test.each(["", " ", "1.000,5", "62,5,", "62..5", "-1", "1e3", "0x10", ".", "6 2"])(
  "%j is no number",
  (text) => {
    expect(typedNumber(text)).toBeNull();
  },
);
