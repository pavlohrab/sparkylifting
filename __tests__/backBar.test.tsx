/** A title is never broken inside a word. */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { BackBar } from "../src/ui/BackBar";

const laid = (...lines: string[]) =>
  fireEvent(screen.getByRole("header"), "textLayout", {
    nativeEvent: { lines: lines.map((text) => ({ text })) },
  });
const linesOf = () => screen.getByRole("header").props.numberOfLines;

test("a title that breaks between words stays whole", () => {
  render(<BackBar title="Chest and biceps" onBack={jest.fn()} />);
  laid("Chest and ", "biceps");
  expect(linesOf()).toBeUndefined();
});

test("a title that would break inside a word ends with … instead", () => {
  render(<BackBar title="Chest and biceps" onBack={jest.fn()} />);
  laid("Ches", "t and ");
  expect(linesOf()).toBe(1);
});
