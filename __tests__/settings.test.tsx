import { NavigationContainer } from "@react-navigation/native";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { readFileSync } from "fs";
import { join } from "path";
import { Dimensions, Linking, ScrollView, StyleSheet } from "react-native";
import { Circle, Path } from "react-native-svg";
import { App } from "../src/App";
import { addLog } from "../src/log";
import { Settings } from "../src/screens/Settings";
import { mockServices } from "../src/services/mockServices";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import { ServicesContext } from "../src/services/types";
import { FONT, SIZE } from "../src/theme";
import { ICONS } from "../src/ui/Icon";
import { SheetHost } from "../src/ui/Sheet";
import { ToastProvider } from "../src/ui/Toast";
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
const NO_BROWSER = "Your phone couldn’t open this page. Check that you have a browser.";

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
  await screen.findByText("You have no routines yet.", {}, { timeout: 10_000 });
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

type Part = ReturnType<typeof screen.UNSAFE_getByType>;
const textOf = (part: Part): string =>
  part.children.map((child) => (typeof child === "string" ? child : textOf(child))).join("");
const insideText = ({ parent }: Part): boolean =>
  !!parent && ((parent.type as unknown) === "Text" || insideText(parent));

test("the tab Settings comes last and has the gear", () => {
  const tab = screen.getByRole("button", { name: "Settings", selected: true });
  const paths = within(tab)
    .UNSAFE_getAllByType(Path)
    .map((path) => path.props.d);
  // The library draws the icon twice, for the open tab and for the closed one.
  expect([...new Set(paths)]).toEqual(ICONS.settings.filter((shape) => typeof shape === "string"));
  expect(within(tab).UNSAFE_getAllByType(Circle)).not.toHaveLength(0);
  expect(words().endsWith("Train\nExercises\nProgress\nSettings")).toBe(true);
}, 15_000);

test("About names what comes from others, with authors, licenses and our changes, and no more", () => {
  expect(screen.getByRole("header", { name: "About" })).toBeTruthy();
  expect(words()).toBe(
    [
      "Settings",
      "Connect SparkyFitness",
      "Training",
      "Suggest the next weight",
      "We suggest weight and reps for each set. When this is off, we fill in your last sets.",
      "Remind me about missed muscles",
      "We remind you when a muscle got fewer than 4 sets in the last 8 days.",
      "Effort after a set",
      "Reps you had left",
      "Muscles to watch",
      "13 of 13",
      "Weekly goal for each muscle",
      "10 sets",
      "Appearance",
      "Dark theme",
      "Swimming",
      "Your level",
      "Not set",
      "Pool length",
      "25 m",
      "Save a copy",
      "Bring a copy back",
      "Import",
      "Import a plan",
      "Import from Hevy",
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
      "Progress",
      "Settings",
    ].join("\n"),
  );
  expect(words()).not.toMatch(/server|offline|upload/i);
});

test("what a switch does stands in its own row", async () => {
  const row = await screen.findByRole("switch", { name: "Suggest the next weight" });
  expect(within(row).getByText(/We suggest weight and reps/)).toBeTruthy();
});

test("Settings scrolls", () => {
  expect(scrollersWith("About")).toHaveLength(1);
  expect(scrollersWith("About")[0]!.props.scrollEnabled).not.toBe(false);
});

test.each([1, 1.3, 2])("the lines have the same space above and below, text %s", (fontScale) => {
  const window = Dimensions.get("window");
  act(() => Dimensions.set({ window: { ...window, fontScale } }));
  screen.unmount();
  render(
    <NavigationContainer>
      <ToastProvider>
        <ServicesContext.Provider value={mockServices()}>
          <SheetHost>
            <Settings />
          </SheetHost>
        </ServicesContext.Provider>
      </ToastProvider>
    </NavigationContainer>,
  );
  const link = screen.getByRole("link", { name: SPARKY });
  let entry = link.parent;
  while (entry && styleOf(entry)?.borderBottomWidth === undefined) entry = entry.parent;
  const style = styleOf(entry!);
  const { paddingTop = style.paddingVertical, paddingBottom = style.paddingVertical } = style;
  // The font needs 1.303 of its size for a line. The rest of the link is around it.
  const line = 1.303 * SIZE.h3 * fontScale;
  const around = (Math.max(Number(styleOf(link).minHeight), line) - line) / 2;
  expect(paddingBottom).toBeCloseTo(Number(paddingTop) + around, 1);
  act(() => Dimensions.set({ window }));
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

  // Every word of the file, in its order. Only the signs of Markdown are drawn and not written.
  const [area, ...others] = scrollersWith(/^Copyright/);
  expect(others).toHaveLength(0);
  const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);
  const paragraphs = area!.findAll(
    (part) => (part.type as unknown) === "Text" && !insideText(part),
  );
  const shown = paragraphs.map(textOf);
  const plain = FULL_TEXT.replace(/^---$/gm, "").replace(/^> /gm, "").replace(/\*\*/g, "");
  expect(wordsOf(shown.join("\n"))).toEqual(wordsOf(plain));
  expect(shown.join("\n")).not.toMatch(/\*\*|---|^>/m);
  expect(shown.join("\n")).toContain("Use Only  \n   The Software");
  expect(shown.join("\n")).toContain("indirectly, in any product, service, or project");
  for (const paragraph of paragraphs) {
    expect(styleOf(paragraph).fontFamily).toBe(FONT.medium);
    expect(paragraph.props.numberOfLines).toBeUndefined();
  }

  const bold = area!.findAll(
    (part) => (part.type as unknown) === "Text" && styleOf(part).fontFamily === FONT.bold,
  );
  expect(bold.map(textOf)).toEqual(["non-commercial purposes only", "all", "Note:"]);
  // The line is between "in your possession." and "For commercial use".
  const line = within(area!).getByTestId("line");
  expect(styleOf(line)).toMatchObject({ height: 1, backgroundColor: "#dce9f0" });
  const parts = area!.findAll((part) => part === line || paragraphs.includes(part));
  const at = parts.indexOf(line);
  expect(textOf(parts[at - 1]!)).toMatch(/in your possession\.$/);
  expect(textOf(parts[at + 1]!)).toMatch(/^For commercial use/);
  const indented = paragraphs.filter((part) => Number(styleOf(part).marginLeft) > 0);
  expect(indented.map(textOf)).toEqual([expect.stringMatching(/^Note: “codewithcj” refers/)]);

  const back = screen.getByRole("button", { name: "Back" });
  expect(styleOf(back).width).toBeGreaterThanOrEqual(44);
  expect(styleOf(back).height).toBeGreaterThanOrEqual(44);
  fireEvent.press(back);
  await waitFor(() => expect(screen.queryByText(/^Copyright/)).toBeNull());
  await screen.findByRole("header", { name: "Settings" });
  // The same area, so it is where the person left it.
  expect(scrollersWith("About")[0]).toBe(settings);
});
