import { render, screen } from "@testing-library/react-native";
import { App } from "../src/App";

test("the app starts and shows its name", () => {
  render(<App />);
  expect(screen.getByText("SparkyLifting")).toBeTruthy();
});
