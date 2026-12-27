import { renderHook } from "@testing-library/react-native";
import { useColorScheme } from "react-native";
import { useTheme } from "../src/theme";

jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: jest.fn(),
}));

const LIGHT = {
  bg: "#fff",
  ink: "#12344d",
  blue: "#0b7a4b",
  now: "#a9d8ef",
  redInk: "#bd2618",
  bodyLine: "#fff",
  timer: "#f5a03a",
};
const DARK = {
  bg: "#0c1e2b",
  ink: "#eef6fa",
  blue: "#5fd19a",
  now: "#1c5270",
  redInk: "#ff8a80",
  bodyLine: "#0c1e2b",
  timer: "#f5a03a",
};

test.each([
  ["light", false, LIGHT],
  [null, false, LIGHT],
  ["dark", true, DARK],
])("the theme when the phone says %s", (scheme, dark, colors) => {
  jest.mocked<() => unknown>(useColorScheme).mockReturnValue(scheme);
  const { result } = renderHook(useTheme);
  expect(result.current.dark).toBe(dark);
  expect(result.current.colors).toMatchObject(colors);
});
