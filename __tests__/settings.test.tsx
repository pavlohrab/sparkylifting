import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { readFileSync } from "fs";
import { join } from "path";
import { Linking, ScrollView, StyleSheet } from "react-native";
import { Circle, Path } from "react-native-svg";
import { App } from "../src/App";
import { addLog } from "../src/log";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import { FONT } from "../src/theme";
import { ICONS } from "../src/ui/Icon";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-navigation-bar", () => ({ setStyle: jest.fn() }));
jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const NAME = "Open Exercises Dataset";
const LICENSE = "CC BY 4.0";
const URL = "https://github.com/laurentwu/open-exercises-dataset";
const LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/";
const SPARKY = "SparkyFitness";
const SPARKY_LICENSE = "SparkyFitness license";
const SPARKY_URL = "https://github.com/CodeWithCJ/SparkyFitness";
const FULL_TEXT = readFileSync(join(__dirname, "..", "LICENSE"), "utf8");
const NO_BROWSER = "Your phone couldn't open this page. Check that you have a browser.";

let db: ReturnType<typeof createRawTestDb>;
let openURL: jest.SpyInstance;

beforeEach(async () => {
  db = createRawTestDb();
  const store = await openStore(db);
  await store.write([{ kind: "setting", id: "started", value: true }]);
  jest.mocked(openFile).mockImplementation(() => openStore(db));
  global.fetch = jest.fn();
  openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  openURL.mockClear();
  render(<App />);
  await screen.findByText("How do you want to start?");
  fireEvent.press(screen.getByRole("button", { name: "Settings" }));
  await screen.findByRole("header", { name: "Settings" });
  // The tabs finish their change a moment later.
  await act(() => new Promise((done) => setTimeout(done, 50)));
});

afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  jest.restoreAllMocks();
  db.close();
});

/** The text a person sees, without the tabs behind this one. */
const words = () =>
  screen
    .getAllByText(/./, { includeHiddenElements: false })
    .map((text) => text.props.children)
    .flat()
    .join("\n");

/** The scrolling areas that have this text in them. */
const scrollersWith = (text: string | RegExp) =>
  screen.UNSAFE_getAllByType(ScrollView).filter((area) => within(area).queryByText(text));

const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, unknown>;

test("the tab Settings comes last and has the gear", () => {
  const tab = screen.getByRole("button", { name: "Settings", selected: true });
  const paths = within(tab)
    .UNSAFE_getAllByType(Path)
    .map((path) => path.props.d);
  // The library draws the icon twice, for the open tab and for the closed one.
  expect([...new Set(paths)]).toEqual(ICONS.settings.filter((shape) => typeof shape === "string"));
  expect(within(tab).UNSAFE_getAllByType(Circle)).not.toHaveLength(0);
  expect(words().endsWith("Train\nExercises\nSettings")).toBe(true);
}, 15_000);

test("About names what comes from others, with authors, licenses and our changes, and no more", () => {
  expect(screen.getByRole("header", { name: "About" })).toBeTruthy();
  expect(words()).toBe(
    [
      "Settings",
      "About",
      NAME,
      "Laurent Wu",
      LICENSE,
      "We changed some of the exercise data and made smaller animations and stills.",
      SPARKY,
      "codewithcj",
      SPARKY_LICENSE,
      "We use its rules for the next weight.",
      "Train",
      "Exercises",
      "Settings",
    ].join("\n"),
  );
  expect(words()).not.toMatch(/server|offline|upload/i);
});

test("Settings scrolls", () => {
  expect(scrollersWith("About")).toHaveLength(1);
  expect(scrollersWith("About")[0]!.props.scrollEnabled).not.toBe(false);
});

test.each([
  [NAME, URL],
  [LICENSE, LICENSE_URL],
  [SPARKY, SPARKY_URL],
])("%s is a link of at least 44 that opens its page", (name, url) => {
  const link = screen.getByRole("link", { name });
  const style = StyleSheet.flatten(link.props.style) as { minHeight?: number };
  expect(style.minHeight).toBeGreaterThanOrEqual(44);
  fireEvent.press(link);
  expect(openURL.mock.calls).toEqual([[url]]);
});

test("a page that doesn't open is logged and said in a toast", async () => {
  openURL.mockRejectedValue(new Error("no browser"));
  fireEvent.press(screen.getByRole("link", { name: NAME }));
  await waitFor(() =>
    expect(addLog).toHaveBeenCalledWith(
      `[Lifting] Could not open ${URL}: Error: no browser`,
      "ERROR",
    ),
  );
  expect(within(screen.getByTestId("toast")).getByText(NO_BROWSER)).toBeTruthy();
});

test("the license of SparkyFitness in the app is the file LICENSE", () => {
  expect(require("../src/catalog/license.json")).toBe(FULL_TEXT);
});

test("the SparkyFitness license is a screen of the app, and Back leads to Settings", async () => {
  const settings = scrollersWith("About")[0];
  const link = screen.getByRole("link", { name: SPARKY_LICENSE });
  expect(styleOf(link).minHeight).toBeGreaterThanOrEqual(44);
  fireEvent.press(link);
  await screen.findByRole("header", { name: SPARKY_LICENSE });
  expect(openURL).not.toHaveBeenCalled();

  // All of the file, with only the breaks inside a paragraph taken out.
  const shown = screen.getByText(/^Copyright/);
  const oneSpace = (text: string) => text.replace(/\s+/g, " ");
  expect(oneSpace(shown.props.children)).toBe(oneSpace(FULL_TEXT));
  expect(shown.props.children).toContain("Use Only  \n   The Software");
  expect(shown.props.children).toContain("indirectly, in any product, service, or project");
  expect(styleOf(shown).fontFamily).toBe(FONT.medium);
  expect(shown.props.numberOfLines).toBeUndefined();
  expect(scrollersWith(/^Copyright/)).toHaveLength(1);
  expect(words()).toBe([SPARKY_LICENSE, shown.props.children].join("\n"));

  const back = screen.getByRole("button", { name: "Back" });
  expect(styleOf(back).width).toBeGreaterThanOrEqual(44);
  expect(styleOf(back).height).toBeGreaterThanOrEqual(44);
  fireEvent.press(back);
  await waitFor(() => expect(screen.queryByText(/^Copyright/)).toBeNull());
  await screen.findByRole("header", { name: "Settings" });
  // The same area, so it is where the person left it.
  expect(scrollersWith("About")[0]).toBe(settings);
});
