import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { PLUS_TOP } from "../src/screens/StartPlus";
import { BackHandler, Dimensions, Linking, StyleSheet } from "react-native";
import * as SafeArea from "react-native-safe-area-context";
import { Path, Rect, Text as SvgText } from "react-native-svg";
import { App } from "../src/App";
import { addLog } from "../src/log";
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
// The screens above the tabs are empty, so this one names the stack.
jest.mock("../src/screens/Workout", () => ({
  Workout: jest.requireMock("../src/screens/Placeholder").Placeholder,
}));
jest.mock("../src/screens/Placeholder", () => ({
  Placeholder: function Stack() {
    const { Text } = jest.requireActual("react-native");
    const { useNavigation } = jest.requireActual("@react-navigation/native");
    const names = useNavigation().getState().routes;
    return <Text>{`stack: ${names.map((route: { name: string }) => route.name).join(", ")}`}</Text>;
  },
}));

const LINE = "Your workouts stay on this phone.";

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
const train = () => screen.findByText("You have no routines yet.");
/** Jest runs as an iPhone, where the library makes a tab a button. */
const openTab = () => screen.getByRole("button", { name: "Train", selected: true });
/** All the text on the screen, as one string. */
const words = () =>
  screen
    .getAllByText(/./)
    .map((text) => text.props.children)
    .flat()
    .join("\n");

/** Takes the Back button. The function presses it, and says whether the app took it. */
function backButton() {
  const listeners: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
    listeners.unshift(listener);
    return { remove: () => listeners.splice(listeners.indexOf(listener), 1) };
  });
  return () => {
    expect(listeners).not.toHaveLength(0);
    const press = { type: "hardwareBackPress", timeStamp: 0 };
    let taken = false;
    act(() => {
      taken = listeners.some((listener) => listener(press));
    });
    return taken;
  };
}

describe("Welcome", () => {
  test("has its name and two buttons with a line each, in this order", async () => {
    render(<App />);
    const start = await startButton();
    const connect = screen.getByRole("button", { name: "Connect SparkyFitness" });
    expect(screen.getAllByRole("button")).toEqual([start, connect]);
    expect(styleOf(connect)).toEqual(styleOf(start));
    expect(words()).toBe(
      `SparkyLifting\nStart training\n${LINE}\nConnect SparkyFitness\nYour workouts are saved on your server.`,
    );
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
    const pressBack = backButton();
    render(<App />);
    fireEvent.press(await startButton());
    await train();
    // Nobody takes the Back button, so Android leaves the app.
    expect(pressBack()).toBe(false);
    expect(await train()).toBeTruthy();
    expect(screen.queryByText(LINE)).toBeNull();
  });

  test("stays above the buttons of the phone", async () => {
    jest
      .spyOn(SafeArea, "useSafeAreaInsets")
      .mockReturnValue({ top: 24, bottom: 48, left: 0, right: 0 });
    render(<App />);
    let actions = (await startButton()).parent;
    while (actions && styleOf(actions)?.paddingBottom === undefined) actions = actions.parent;
    expect(styleOf(actions!).paddingBottom).toBe(48 + 20);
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
    expect(addLog).toHaveBeenCalledWith(
      "[Lifting] Could not save that Welcome is done: Error: disk full",
      "ERROR",
    );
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

  test("is the same on both sides of the middle", () => {
    render(<WelcomeArt />);
    const middle = 80; // of the viewBox, "-20 0 200 120"
    const shapes = screen.UNSAFE_getAllByType(Rect).map(({ props }) => ({
      from: Number((props.x - middle).toFixed(2)),
      to: Number((props.x + props.width - middle).toFixed(2)),
      look: [props.y, props.height, props.rx, props.fill, props.stroke],
    }));
    for (const { from, to, look } of shapes) {
      expect(shapes).toContainEqual({ from: 0 - to, to: 0 - from, look });
    }
  });

  test("has the weight in the middle of each plate", () => {
    render(<WelcomeArt />);
    const numbers = screen.UNSAFE_getAllByType(SvgText);
    expect(numbers.map((number) => number.props.children)).toEqual([25, 15, 1.25, 25, 15, 1.25]);
    const plates = screen.UNSAFE_getAllByType(Rect).filter((rect) => rect.props.stroke);
    numbers.forEach((number, i) => {
      const { x, width } = plates[i]!.props;
      expect(number.props.x).toBeCloseTo(x + width / 2, 2);
    });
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

  test("shows a message in room of its own, so that it lies over no button", async () => {
    const push = { id: "p", name: "Push", folder: null, sport: "lift", exercises: [] };
    await act(() => store.write([{ kind: "routine", id: "p", value: push }]));
    const openTab = async (name: string) =>
      fireEvent.press(await screen.findByRole("button", { name }));
    const place = () => styleOf(screen.getByTestId("toast")).position;
    await openTab("Settings");
    await openTab("Train");
    fireEvent.press(await screen.findByRole("button", { name: "More for Push" }));
    fireEvent.press(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(place()).not.toBe("absolute"));
    // The plus keeps its place, so its height stays free under the message
    const around = [];
    for (let each = screen.getByTestId("toast").parent; each; each = each.parent) {
      around.push(styleOf(each)?.paddingBottom);
    }
    expect(around).toContain(PLUS_TOP);
    await openTab("Settings");
    await waitFor(() => expect(place()).not.toBe("absolute"));
  });

  test("has a title, one sentence and two buttons", () => {
    expect(screen.getByRole("header", { name: "Train" })).toBeTruthy();
    const make = screen.getByRole("button", { name: "Start or add" });
    const ready = screen.getByRole("button", { name: "Ready-made routines" });
    const settings = screen.getByRole("button", { name: "Settings" });
    const exercises = screen.getByRole("button", { name: "Exercises" });
    const progress = screen.getByRole("button", { name: "Progress" });
    expect(screen.getAllByRole("button")).toEqual([
      ready,
      make,
      openTab(),
      exercises,
      progress,
      settings,
    ]);
    expect(make).toBeEnabled();
    expect(styleOf(make).height).toBeGreaterThanOrEqual(48);
    expect(styleOf(ready).minHeight).toBeGreaterThanOrEqual(48);
    const paths = within(make)
      .UNSAFE_getAllByType(Path)
      .map((path) => path.props.d);
    expect(paths).toEqual(ICONS.plus.filter((shape) => typeof shape === "string"));
    expect(words()).toBe(
      [
        "Train",
        "You have no routines yet.",
        "Ready-made routines",
        "Train",
        "Exercises",
        "Progress",
        "Settings",
      ].join("\n"),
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

test("only the option Connect SparkyFitness names a server", async () => {
  const banned = /server|offline|upload|SparkyFitness/i;
  render(<App />);
  const button = await startButton();
  const option = "Connect SparkyFitness\nYour workouts are saved on your server.";
  expect(words().replace(option, "")).not.toMatch(banned);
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
  // At a text size of 200%, the name grows to 120%. Its line needs 19 at 100%.
  expect(Dimensions.get("window").fontScale).toBe(2);
  expect(styleOf(bar!).height).toBeCloseTo(52 + 19 * 1.2 + 48);
  const name = within(openTab()).getByText("Train");
  expect(name.props).toMatchObject({ numberOfLines: 1, maxFontSizeMultiplier: 1.2 });
});

test("the workout notification opens Workout over the tabs, and Back leads to Train", async () => {
  jest.spyOn(Linking, "getInitialURL").mockResolvedValue("sparkylifting://workout");
  const pressBack = backButton();
  await store.write([{ kind: "setting", id: "started", value: true }]);
  render(<App />);
  await screen.findByText("stack: Tabs, Workout");
  expect(pressBack()).toBe(true);
  expect(screen.queryByText(/^stack:/)).toBeNull();
  expect(openTab()).toBeTruthy();
});
