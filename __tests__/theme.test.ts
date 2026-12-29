import { renderHook } from "@testing-library/react-native";
import { useColorScheme } from "react-native";
import config from "../app.config";
import { FONT, useTheme } from "../src/theme";

jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: jest.fn(),
}));

const LIGHT = {
  bg: "#fff",
  soft: "#e8f4fa",
  soft2: "#cbe1ec",
  line: "#dce9f0",
  ink: "#12344d",
  ink2: "#48677c",
  action: "#0b7a4b",
  onAction: "#fff",
  onGoal: "#12344d",
  actionSoft: "#fbd13d",
  now: "#a9d8ef",
  onNow: "#12344d",
  onNow2: "#1f4c68",
  green: "#0b7a4b",
  greenSoft: "#dcf0cf",
  red: "#e2382b",
  redInk: "#bd2618",
  orange: "#f79a4b",
  amber: "#8a5a00",
  amberSoft: "#fff3cf",
  body: "#d5e4ec",
  bodyLine: "#fff",
  bodyLow: "#ee7066",
  bodyHelping: "#f79a4b",
  shade: "rgba(10,38,58,.55)",
  mus: "#0b7a4b",
  goal: "#fbd13d",
  timer: "#f5a03a",
  sel: "#12344d",
  onSel: "#fff",
  level1: "#7dbbdd",
  level2: "#2f7fb4",
  level3: "#0b7a4b",
};
const DARK = {
  bg: "#0c1e2b",
  soft: "#16303f",
  soft2: "#28495c",
  line: "#1f3c4e",
  ink: "#eef6fa",
  ink2: "#a5c0cf",
  action: "#5fd19a",
  onAction: "#06251a",
  onGoal: "#12344d",
  actionSoft: "#fbd13d",
  now: "#1c5270",
  onNow: "#eef6fa",
  onNow2: "#bfe0f0",
  green: "#5fd19a",
  greenSoft: "#174034",
  red: "#f0564a",
  redInk: "#ff8a80",
  orange: "#f5a460",
  amber: "#fbd13d",
  amberSoft: "#3a3113",
  body: "#37586b",
  bodyLine: "#0c1e2b",
  bodyLow: "#bf5650",
  bodyHelping: "#ffc08a",
  shade: "rgba(10,38,58,.55)",
  mus: "#5fd19a",
  goal: "#fbd13d",
  timer: "#f5a03a",
  sel: "#eef6fa",
  onSel: "#0c1e2b",
  level1: "#468db5",
  level2: "#86c3e4",
  level3: "#c2f7da",
};

test.each([
  ["light", false, LIGHT],
  [null, false, LIGHT],
  ["dark", true, DARK],
])("the theme when the phone says %s", (scheme, dark, colors) => {
  jest.mocked<() => unknown>(useColorScheme).mockReturnValue(scheme);
  const { result } = renderHook(useTheme);
  expect(result.current.dark).toBe(dark);
  expect(result.current.colors).toEqual(colors);
});

test.each(Object.values(FONT))("the font %s is in the APK", (font) => {
  const plugin = config.plugins?.find((entry) => entry[0] === "expo-font");
  expect(plugin?.[1]).toMatchObject({
    fonts: expect.arrayContaining([`./assets/fonts/${font}.ttf`]),
  });
});
