import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { BackHandler, Dimensions, StyleSheet } from "react-native";
import * as SafeArea from "react-native-safe-area-context";
import { Path, Rect } from "react-native-svg";
import { App } from "../src/App";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import type { LocalStore } from "../src/services/store/storeTypes";
import { ICONS } from "../src/ui/Icon";
import { WelcomeArt } from "../src/ui/WelcomeArt";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-navigation-bar", () => ({ setStyle: jest.fn() }));
jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));

const LINE = "Your workouts stay on this phone.";
const ROWS = [
  ["Use a ready-made plan", "dumbbell"],
  ["Compound lifts", "dumbbell"],
  ["Choose muscles and time", "person-standing"],
  ["Start with an empty routine", "plus"],
] as const;

let db: ReturnType<typeof createRawTestDb>;
let store: LocalStore;

beforeEach(async () => {
  db = createRawTestDb();
  store = await openStore(db);
  jest.mocked(openFile).mockImplementation(() => openStore(db));
  global.fetch = jest.fn();
});

afterEach(() => {
  expect(fetch).not.toHaveBeenCalled();
  jest.restoreAllMocks();
  db.close();
});

const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, unknown>;
const startButton = () => screen.findByRole("button", { name: "Start training" });
const train = () => screen.findByText("How do you want to start?");
/** Jest runs as an iPhone, where the library makes a tab a button. */
const openTab = () => screen.getByRole("button", { name: "Train", selected: true });
/** All the text on the screen, as one string. */
const words = () =>
  screen
    .getAllByText(/./)
    .map((text) => text.props.children)
    .flat()
    .join("\n");

describe("Welcome", () => {
  test("has its name, one button and one line, in this order", async () => {
    render(<App />);
    await startButton();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(words()).toBe(`SparkyLifting\nStart training\n${LINE}`);
  });

  test("Start training opens Train, and the next start opens it at once", async () => {
    render(<App />);
    fireEvent.press(await startButton());
    await train();
    expect(screen.queryByText(LINE)).toBeNull();
    screen.unmount();

    render(<App />);
    await train();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  test("Back on Train leaves the app and doesn't open Welcome", async () => {
    const listeners: Parameters<typeof BackHandler.addEventListener>[1][] = [];
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
      listeners.unshift(listener);
      return { remove: () => listeners.splice(listeners.indexOf(listener), 1) };
    });
    render(<App />);
    fireEvent.press(await startButton());
    await train();
    expect(listeners).not.toHaveLength(0);
    const press = { type: "hardwareBackPress", timeStamp: 0 };
    // Nobody takes the Back button, so Android leaves the app.
    act(() => expect(listeners.some((listener) => listener(press))).toBe(false));
    expect(await train()).toBeTruthy();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  test("a double tap counts once", async () => {
    jest.mocked(openFile).mockResolvedValue(store);
    const write = jest.spyOn(store, "write");
    render(<App />);
    const button = await startButton();
    fireEvent.press(button);
    fireEvent.press(button);
    await train();
    expect(write).toHaveBeenCalledTimes(1);
  });

  test("opens Train too when the answer can't be saved, and comes back at the next start", async () => {
    jest.mocked(openFile).mockResolvedValue(store);
    jest.spyOn(store, "write").mockRejectedValue(new Error("disk full"));
    render(<App />);
    fireEvent.press(await startButton());
    await train();
    screen.unmount();

    render(<App />);
    await startButton();
  });
});

describe("the picture of Welcome", () => {
  test("is the bar with 25, 15 and 1.25 kg on each side", () => {
    render(<WelcomeArt />);
    const plates = screen
      .UNSAFE_getAllByType(Rect)
      .filter((rect) => rect.props.stroke)
      .map((rect) => [rect.props.fill, rect.props.x, rect.props.width, rect.props.height]);
    const near = (value: number) => expect.closeTo(value, 2);
    expect(plates).toEqual([
      ["#d5281c", near(116), near(17.02), near(102.6)],
      ["#f2c51d", near(135.52), near(15.98), near(87.4)],
      ["#9aa3af", near(154), near(12.6), near(38)],
      ["#d5281c", near(26.98), near(17.02), near(102.6)],
      ["#f2c51d", near(8.5), near(15.98), near(87.4)],
      ["#9aa3af", near(-6.6), near(12.6), near(38)],
    ]);
  });

  test("a screen reader skips it", () => {
    render(<WelcomeArt />);
    expect(screen.getByTestId("barbell", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId("barbell", { includeHiddenElements: false })).toBeNull();
  });
});

describe("the first Train", () => {
  beforeEach(async () => {
    await store.write([{ kind: "setting", id: "started", value: true }]);
    render(<App />);
    await train();
  });

  test("has a title, a question and four rows that can't be pressed yet", () => {
    expect(screen.getByRole("header", { name: "Train" })).toBeTruthy();
    const rows = ROWS.map(([title]) => screen.getByRole("button", { name: title }));
    expect(screen.getAllByRole("button")).toEqual([...rows, openTab()]);
    rows.forEach((row, i) => {
      expect(row).toBeDisabled();
      expect(styleOf(row).opacity).toBe(0.45);
      expect(styleOf(row).minHeight).toBeGreaterThanOrEqual(44);
      const paths = within(row)
        .UNSAFE_getAllByType(Path)
        .map((path) => path.props.d);
      const icon = ICONS[ROWS[i]![1]].filter((shape) => typeof shape === "string");
      expect(paths).toEqual(icon);
    });
    expect(words()).toBe(
      ["Train", "How do you want to start?", ...ROWS.map(([title]) => title), "Train"].join("\n"),
    );
  });

  test("its tab is open, with its name in green", () => {
    const tab = openTab();
    expect(styleOf(within(tab).getByText("Train"))).toMatchObject({
      fontFamily: "HankenGrotesk-SemiBold",
      fontSize: 13,
      color: "#0b7a4b",
    });
    expect(styleOf(within(tab).getByText("Train")).fontWeight).toBeUndefined();
  });
});

test("the first screens name no server and no connection", async () => {
  const banned = /server|offline|upload/i;
  render(<App />);
  const button = await startButton();
  expect(words()).not.toMatch(banned);
  fireEvent.press(button);
  await train();
  expect(words()).not.toMatch(banned);
});

test("the tab bar has room for large text and stays above the buttons of the phone", async () => {
  jest
    .spyOn(SafeArea, "useSafeAreaInsets")
    .mockReturnValue({ top: 24, bottom: 48, left: 0, right: 0 });
  await store.write([{ kind: "setting", id: "started", value: true }]);
  render(<App />);
  await train();
  let bar = openTab().parent;
  while (bar && styleOf(bar)?.height === undefined) bar = bar.parent;
  // The icon needs 22 and its space 17, and the name 19 at a text size of 100%.
  const { fontScale } = Dimensions.get("window");
  expect(fontScale).toBe(2);
  expect(styleOf(bar!).height).toBeGreaterThanOrEqual(48 + 22 + 17 + 19 * fontScale);
});
