import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import {
  AccessibilityInfo,
  BackHandler,
  DeviceEventEmitter,
  Dimensions,
  FlatList,
  Keyboard,
  ScrollView,
  StyleSheet,
  TextInput,
} from "react-native";
import * as SafeArea from "react-native-safe-area-context";
import { App } from "../src/App";
import * as Labels from "../src/catalog/labels";
import { CATALOG, MUSCLES } from "../src/catalog/types";
import { biomech } from "../src/core/biomech";
import * as Search from "../src/core/search";
import { addLog } from "../src/log";
import { Exercise } from "../src/screens/Exercise";
import { Exercises } from "../src/screens/Exercises";
import { NO_FILTERS, SECTIONS } from "../src/screens/filterOptions";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import { drawScreen, moment } from "./helpers/drawScreen";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-navigation-bar", () => ({ setStyle: jest.fn() }));
jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
jest.mock("../src/core/search", () => {
  const real = jest.requireActual("../src/core/search");
  return { ...real, search: jest.fn(real.search), prepareSearch: jest.fn(real.prepareSearch) };
});

const ALL = `${CATALOG.length} exercises`;
/** The first of the whole list. */
const FIRST = "Barbell Bench Press";
const window = Dimensions.get("window");
let db: ReturnType<typeof createRawTestDb> | undefined;

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
/** For what changes the screen. A tab, a sheet that closes and an opened screen need a moment. */
const go = async (name: string | RegExp) => {
  press(name);
  await moment();
};
const field = () => screen.getByLabelText("Search exercises");
const type = (text: string) => fireEvent.changeText(field(), text);
const list = () => screen.UNSAFE_getByType(FlatList);
const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, any>;
const keyboard = (height: number) =>
  act(() => {
    DeviceEventEmitter.emit(height ? "keyboardDidShow" : "keyboardDidHide", {
      endCoordinates: { height },
    });
  });
const lastFilters = () => jest.mocked(Search.search).mock.lastCall![0];
/** The names of the exercises that are drawn, from the top. */
const names = () =>
  within(list())
    .queryAllByRole("button")
    .map((row) => String(row.props.accessibilityLabel).split(",")[0]);

const start = () => drawScreen(Exercises, { Exercise });

/** For what the tabs do, and the way to another screen and back. */
async function startApp({ open = true } = {}) {
  screen.unmount();
  jest.clearAllMocks();
  const own = (db ??= createRawTestDb());
  const store = await openStore(own);
  await store.write([{ kind: "setting", id: "started", value: true }]);
  jest.mocked(openFile).mockImplementation(() => openStore(own));
  render(<App />);
  await screen.findByText("You have no routines yet.");
  if (open) await go("Exercises");
}

beforeEach(() => {
  start();
});

// Here and not at the end of a test, so that a test that fails leaves nothing behind.
afterEach(() => {
  cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
  const real = jest.requireActual("../src/core/search");
  jest.mocked(Search.search).mockReset().mockImplementation(real.search);
  jest.mocked(Search.prepareSearch).mockReset().mockImplementation(real.prepareSearch);
  jest.mocked(addLog).mockReset();
  jest.mocked(openFile).mockReset();
  delete process.env.EXPO_PUBLIC_MEASURE;
  Dimensions.set({ window, screen: window });
  db?.close();
  db = undefined;
});

describe("the list", () => {
  test("starts with every exercise, the most common first, and draws only some", async () => {
    await startApp();
    expect(screen.getByRole("header", { name: "Exercises" })).toBeTruthy();
    expect(screen.getByText(ALL)).toBeTruthy();
    const most = Math.max(...CATALOG.map(({ rank }) => rank));
    expect(CATALOG.find(({ name }) => name === names()[0])?.rank).toBe(most);
    expect(names().length).toBeGreaterThan(5);
    expect(names().length).toBeLessThan(40);
    expect(Search.prepareSearch).toHaveBeenCalled();
  });

  test("a row says the muscle and the equipment, and its still has a fixed size", () => {
    type("barbell bench press");
    const row = button("Barbell Bench Press, Chest, Barbell, Bench");
    expect(within(row).getByText("Chest · Barbell, Bench")).toBeTruthy();
    expect(styleOf(row).minHeight).toBeGreaterThanOrEqual(44);
    expect(
      styleOf(within(row).getByTestId("still", { includeHiddenElements: true })),
    ).toMatchObject({ width: 52, height: 52 });
  });

  test("a row opens its exercise, and Back returns to the same results", async () => {
    await startApp();
    const listeners: (() => boolean | null | undefined)[] = [];
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
      listeners.push(listener as () => boolean);
      return { remove: () => void listeners.splice(listeners.indexOf(listener as never), 1) };
    });
    type("db bench");
    await go(/^Dumbbell Bench Press,/);
    expect(screen.getByRole("header", { name: "Dumbbell Bench Press" })).toBeTruthy();
    await go("Back");
    expect(field().props.value).toBe("db bench");
    expect(names()[0]).toBe("Dumbbell Bench Press");
  });

  test("opening an exercise puts the keyboard away", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    await go(/^Barbell Bench Press,/);
    expect(dismiss).toHaveBeenCalled();
  });

  test("a row that stays is not drawn again", async () => {
    type("barbell");
    const before = names();
    const drawn = jest.spyOn(Labels, "musclesOf");
    press("Muscle");
    press("Chest");
    const again = drawn.mock.calls.map(([{ name }]) => name);
    expect(again.length).toBeGreaterThan(0);
    expect(again.filter((name) => before.includes(name))).toEqual([]);
    await go(/^Show/);
    expect(names().some((name) => before.includes(name))).toBe(true);
  });
});

test("the tab is made soon after the start, before anyone opens it", async () => {
  await startApp({ open: false });
  expect(Search.prepareSearch).not.toHaveBeenCalled();
  await waitFor(() => expect(Search.search).toHaveBeenCalledTimes(1));
  // The list may not be drawn yet. The tap goes first, and what was found is kept.
  await go("Exercises");
  expect(names()[0]).toBe(FIRST);
  expect(Search.search).toHaveBeenCalledTimes(1);
});

describe("typing", () => {
  test("db bench finds Dumbbell Bench Press first", () => {
    type("db bench");
    expect(names()[0]).toBe("Dumbbell Bench Press");
  });

  test("the typed words are green in the names", () => {
    type("bench pr");
    const name = within(button(/^Barbell Bench Press,/));
    expect(styleOf(name.getByText("Bench")).color).toBe("#0b7a4b");
    expect(styleOf(name.getByText("Pr")).color).toBe("#0b7a4b");
  });

  test("the letter is on the screen before the search starts", () => {
    const shown: unknown[] = [];
    const real = jest.requireActual("../src/core/search").search;
    jest.mocked(Search.search).mockImplementation((filters) => {
      shown.push([filters.q, screen.UNSAFE_getByType(TextInput).props.value]);
      return real(filters);
    });
    type("d");
    type("db");
    expect(shown).toEqual([
      ["d", "d"],
      ["db", "db"],
    ]);
  });

  test("one tap clears it, and the button is there only then", () => {
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
    type("db bench");
    expect(styleOf(button("Clear search"))).toMatchObject({ width: 44, height: 44 });
    press("Clear search");
    expect(field().props.value).toBe("");
    expect(screen.getByText(ALL)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
  });

  test("the old results are gone in the same moment as the text", () => {
    type("db bench");
    const real = jest.requireActual("../src/core/search").search;
    const shown: string[] = [];
    jest.mocked(Search.search).mockImplementation((filters) => {
      shown.push(field().props.value);
      return real(filters);
    });
    press("Clear search");
    // An empty field on the screen here would stand over the results of "db bench"
    expect(shown).toEqual(["db bench"]);
    expect(names()[0]).toBe(FIRST);
  });

  test("clearing searches once, also when the field loses the focus meanwhile", async () => {
    screen.unmount();
    const create = jest.spyOn(jest.requireActual("react-test-renderer"), "create");
    start();
    // An event of the phone comes with the priority of `flushSync`.
    const { unstable_flushSync: event } = create.mock.results[0]!.value as {
      unstable_flushSync: (run: () => void) => void;
    };
    type("db bench");
    const real = jest.requireActual("../src/core/search").search;
    const { onChangeText, onFocus, onBlur } = screen.UNSAFE_getByType(TextInput).props;
    act(() => onFocus());
    const searched = jest.mocked(Search.search);
    searched.mockClear();
    searched.mockImplementation((filters) => {
      // As slow as on a phone, so that React lets the blur come between.
      const end = performance.now() + 30;
      while (performance.now() < end);
      if (searched.mock.calls.length === 1) queueMicrotask(() => event(onBlur));
      return real(filters);
    });
    // `act` would draw everything in one go.
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const before = env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      onChangeText("");
      await new Promise((done) => setTimeout(done, 300));
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = before;
    }
    expect(searched.mock.calls.map(([{ q }]) => q)).toEqual([""]);
    expect(screen.getByText(ALL)).toBeTruthy();
  });

  test("scrolling puts the keyboard away, and a tap with it open counts", () => {
    expect(list().props).toMatchObject({
      keyboardDismissMode: "on-drag",
      keyboardShouldPersistTaps: "handled",
    });
  });

  test("after clearing, the cursor is in the field", () => {
    type("db bench");
    const focused = jest.spyOn(screen.UNSAFE_getByType(TextInput).instance, "focus");
    focused.mockClear();
    press("Clear search");
    expect(focused).toHaveBeenCalledTimes(1);
  });

  test("the last results can be scrolled above the keyboard", async () => {
    screen.unmount();
    jest
      .spyOn(SafeArea, "useSafeAreaInsets")
      .mockReturnValue({ top: 24, right: 0, bottom: 24, left: 0 });
    start();
    type("db bench");
    const under = () => StyleSheet.flatten(list().props.contentContainerStyle).paddingBottom;
    expect(under()).toBe(24);
    // Android leaves the navigation bar out of the height.
    keyboard(312);
    expect(under()).toBe(24 + 312 + 24);
    keyboard(0);
    expect(under()).toBe(24);
  });

  test("new results start at the top", () => {
    const scroll = jest.spyOn(FlatList.prototype, "scrollToOffset");
    type("row");
    expect(scroll).toHaveBeenCalledWith({ offset: 0, animated: false });
  });

  test("the open tab at the bottom goes to the field, and from another tab it doesn't", async () => {
    await startApp();
    const focused = jest.spyOn(screen.UNSAFE_getByType(TextInput).instance, "focus");
    focused.mockClear();
    await go("Train");
    await go("Exercises");
    expect(focused).not.toHaveBeenCalled();
    await go("Exercises");
    expect(focused).toHaveBeenCalledTimes(1);
  });

  test("it leaves the field first, because focus alone does not bring the keyboard back", async () => {
    await startApp();
    const { instance } = screen.UNSAFE_getByType(TextInput);
    const calls: string[] = [];
    jest.spyOn(instance, "blur").mockImplementation(() => void calls.push("blur"));
    jest.spyOn(instance, "focus").mockImplementation(() => void calls.push("focus"));
    await go("Exercises");
    expect(calls).toEqual(["blur", "focus"]);
  });

  test.each([
    ["Clear search leaves the field first too when the keyboard is down", 0, ["blur", "focus"]],
    [
      "with the keyboard up it stays in the field, or the keyboard would go and come",
      312,
      ["focus"],
    ],
  ])("%s", (_, height, expected) => {
    keyboard(height);
    type("row");
    const { instance } = screen.UNSAFE_getByType(TextInput);
    const calls: string[] = [];
    jest.spyOn(instance, "blur").mockImplementation(() => void calls.push("blur"));
    jest.spyOn(instance, "focus").mockImplementation(() => void calls.push("focus"));
    press("Clear search");
    keyboard(0);
    expect(calls).toEqual(expected);
  });
});

describe("filters", () => {
  test("the button of the Muscle sheet has the number after each tap", async () => {
    press("Muscle");
    expect(button(`Show ${ALL}`)).toBeTruthy();
    press("Hamstrings");
    expect(button("Hamstrings")).toBeSelected();
    expect(button("Show 81 exercises")).toBeTruthy();
    press("Hamstrings");
    expect(button(`Show ${ALL}`)).toBeTruthy();
    press("Hamstrings");
    await go("Show 81 exercises");
    expect(screen.getByText("81 exercises")).toBeTruthy();
  });

  test("a chip takes its filter off", async () => {
    press("Muscle");
    press("Hamstrings");
    await go("Show 81 exercises");
    press("Remove Hamstrings");
    expect(screen.getByText(ALL)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove Hamstrings" })).toBeNull();
  });

  test("a muscle can be left out, and it is then not one to look for", async () => {
    press("Muscle");
    press("Triceps");
    press("Leaves it out");
    press("Triceps");
    expect(button("No Triceps")).toBeSelected();
    press("Works this muscle");
    press("Chest");
    await go(/^Show \d+ exercises$/);
    expect(button("Remove No Triceps")).toBeTruthy();
    const filters = jest.mocked(Search.search).mock.lastCall?.[0];
    expect(filters).toMatchObject({ muscles: ["chest"], without: ["triceps"] });
  });

  test("a muscle that is left out is not left out anymore when it is looked for", () => {
    press("Muscle");
    press("Leaves it out");
    press("Triceps");
    expect(lastFilters()).toMatchObject({ muscles: [], without: ["triceps"] });
    press("Works this muscle");
    press("No Triceps");
    expect(lastFilters()).toMatchObject({ muscles: ["triceps"], without: [] });
    press("Leaves it out");
    press("Triceps");
    expect(lastFilters()).toMatchObject({ muscles: [], without: ["triceps"] });
  });

  test.each(["Close", /^Show/])(
    "after %s, the sheet opens for muscles to look for",
    async (way) => {
      press("Muscle");
      press("Leaves it out");
      await go(way);
      press("Muscle");
      expect(button("Works this muscle")).toBeSelected();
      press("Chest");
      expect(lastFilters()).toMatchObject({ muscles: ["chest"], without: [] });
    },
  );

  test("the switch for helping muscles needs a muscle, and goes off with the last one", () => {
    const helping = () => screen.getByRole("switch");
    press("Muscle");
    expect(helping()).toBeDisabled();
    fireEvent.press(helping());
    expect(helping()).not.toBeChecked();
    press("Chest");
    press("Triceps");
    fireEvent.press(helping());
    press("Chest");
    expect(helping()).toBeChecked();
    press("Triceps");
    expect(helping()).not.toBeChecked();
    expect(lastFilters()).toMatchObject({ muscles: [], includeHelping: false });
  });

  test("the chip Helping too takes helping muscles off", async () => {
    press("Muscle");
    press("Hamstrings");
    fireEvent.press(screen.getByRole("switch"));
    await go(/^Show/);
    press("Remove Helping too");
    expect(screen.getByText("81 exercises")).toBeTruthy();
    expect(button("Remove Hamstrings")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove Helping too" })).toBeNull();
  });

  test("exercises where the muscle helps come in with one switch", () => {
    press("Muscle");
    press("Hamstrings");
    fireEvent.press(
      screen.getByRole("switch", { name: "Include exercises where it helps", checked: false }),
    );
    expect(screen.getByRole("switch", { checked: true })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show 81 exercises" })).toBeNull();
  });

  test.each([
    ["Other", { equipment: ["other"] }],
    ["Kettlebell", { equipment: ["kettlebell"] }],
    ["Squats", { patterns: ["squat"] }],
    ["Deadlifts, hip hinges", { patterns: ["hinge"] }],
    [
      "Planks, holding still",
      { patterns: ["anti-extension", "anti-rotation", "anti-lateral-flexion"] },
    ],
    ["Many muscles", { mechanic: "compound" }],
    ["One side", { sides: "one" }],
    ["Hold still", { force: "static" }],
    ["Kneeling", { position: "Kneeling" }],
    ["Side to side", { plane: "frontal" }],
    ["Knee flexion", { joints: ["Knee flexion"] }],
  ])("Filters has %s", async (name, expected) => {
    press("Filters");
    press(name);
    expect(button(name)).toBeSelected();
    const filters = jest.mocked(Search.search).mock.lastCall![0];
    expect(filters).toMatchObject(expected);
    const { length } = jest.requireActual("../src/core/search").search(filters);
    await go(`Show ${length} exercises`);
    press(new RegExp(`^Remove ${name}`));
    expect(screen.getByText(ALL)).toBeTruthy();
  });

  test("one tap on the screen sets the equipment, and a filter hides the other quick ones", () => {
    press("Dumbbell");
    expect(button("Remove Dumbbell")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Barbell" })).toBeNull();
    press("Remove Dumbbell");
    expect(button("Barbell")).toBeTruthy();
    expect(button("Other")).toBeTruthy();
  });

  test("Clear in the sheet takes them all off and keeps what was typed", async () => {
    type("curl");
    press("Filters");
    press("Barbell");
    press("Clear");
    expect(button("Barbell")).not.toBeSelected();
    expect(button("Clear")).toBeDisabled();
    await go("Close");
    expect(field().props.value).toBe("curl");
  });

  test("Clear and the number on the button change together", () => {
    press("Filters");
    press("Barbell");
    const seen: [boolean, boolean][] = [];
    const real = jest.requireActual("../src/core/search").search;
    // What is on the screen while the list is searched again
    jest.mocked(Search.search).mockImplementationOnce((filters) => {
      const all = screen.queryByRole("button", { name: `Show ${ALL}` }) !== null;
      const off = Boolean(button("Clear").props.accessibilityState?.disabled);
      seen.push([all, off]);
      return real(filters);
    });
    press("Clear");
    expect(seen).toHaveLength(1);
    expect(seen[0]![0]).toBe(seen[0]![1]);
    expect(button(`Show ${ALL}`)).toBeTruthy();
    expect(button("Clear")).toBeDisabled();
  });

  test("every muscle and joint action can be chosen", () => {
    const muscles = Labels.REGIONS.flatMap((region) => region.muscles);
    expect(muscles.toSorted()).toEqual(MUSCLES.toSorted());
    const joints = new Set(CATALOG.flatMap(({ id }) => biomech(id).joints));
    const { options } = SECTIONS.find(({ title }) => title === "Joint movement")!;
    expect(options.map(({ label }) => label).toSorted()).toEqual([...joints].toSorted());
  });

  test("movements go by the names of their exercises, and types are in plain words", () => {
    const labels = (title: string) =>
      SECTIONS.find((section) => section.title === title)!.options.map(({ label }) => label);
    expect(labels("Movement")).toEqual([
      "Bench press, push-ups",
      "Overhead press, dips",
      "Rows",
      "Pull-ups, pulldowns",
      "Squats",
      "Deadlifts, hip hinges",
      "Lunges",
      "Carries",
      "Crunches, leg raises",
      "Twists",
      "Side bends",
      "Planks, holding still",
    ]);
    expect(labels("Type")).toEqual(["Many muscles", "One muscle"]);
    expect(labels("Direction")).toEqual(["Forward and back", "Side to side", "Turning"]);
  });

  test("every movement can be chosen, and no two chips read the same", () => {
    const { options } = SECTIONS.find(({ title }) => title === "Movement")!;
    const patterns = options.flatMap(({ toggle }) => toggle(NO_FILTERS).patterns);
    const all = new Set(CATALOG.flatMap(({ pattern }) => pattern ?? []));
    expect(patterns.toSorted()).toEqual([...all].toSorted());
    const labels = SECTIONS.flatMap((section) => section.options.map(({ label }) => label));
    expect(new Set(labels).size).toBe(labels.length);
  });

  test("opening a sheet puts the keyboard away", () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    press("Filters");
    expect(dismiss).toHaveBeenCalled();
  });

  test("they stay on another tab and are gone after a new start", async () => {
    await startApp();
    press("Dumbbell");
    type("row");
    await go("Train");
    await go("Exercises");
    expect(button("Remove Dumbbell")).toBeTruthy();
    expect(field().props.value).toBe("row");
    await startApp();
    expect(screen.queryByRole("button", { name: "Remove Dumbbell" })).toBeNull();
    expect(field().props.value).toBe("");
  });
});

describe("nothing found", () => {
  test("is one line, and the only button makes the exercise", () => {
    type("zzzz");
    expect(screen.getByText("Nothing found.")).toBeTruthy();
    expect(screen.queryByText("0 exercises")).toBeNull();
    expect(within(list()).getAllByRole("button")).toHaveLength(1);
    expect(within(list()).getByRole("button", { name: "Create “zzzz”" })).toBeTruthy();
  });

  test("offers no new one for a word that only the filters hide", () => {
    press("Barbell");
    type("dumbbell curl");
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Create/ })).toBeNull();
  });

  test("Clear filters is there with a filter, and keeps what was typed", () => {
    press("Barbell");
    type("dumbbell curl zzzz");
    press("Clear filters");
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
    expect(field().props.value).toBe("dumbbell curl zzzz");
  });

  test("the sheet has nothing to show then", () => {
    type("zzzz");
    press("Filters");
    expect(button("Nothing found")).toBeDisabled();
  });
});

describe("for a screen reader", () => {
  test("the regions of the body are headers", () => {
    press("Muscle");
    for (const { name } of Labels.REGIONS)
      expect(screen.getByRole("header", { name })).toBeTruthy();
  });

  test("the number of results is said once, when it has changed", () => {
    jest.useFakeTimers();
    const say = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockReturnValue();
    type("d");
    type("db bench");
    expect(say).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1000));
    const { length } = Search.search(jest.mocked(Search.search).mock.lastCall![0]);
    expect(say.mock.calls).toEqual([[`${length} exercises`]]);
    type("zzzz");
    act(() => jest.advanceTimersByTime(1000));
    expect(say).toHaveBeenLastCalledWith("Nothing found.");
  });
});

test("on a small screen with large text the title goes and the field stays", () => {
  const small = { width: 320, height: 640, scale: 2, fontScale: 2 };
  const inList = (text: string) => within(list()).queryByText(text);
  expect(inList("Exercises")).toBeNull();
  act(() => Dimensions.set({ window: small, screen: small }));
  expect(screen.queryByText("Exercises", { includeHiddenElements: true })).toBeNull();
  // A screen reader still finds one header, which takes no room.
  const headers = screen.getAllByRole("header", { name: "Exercises" });
  expect(headers).toHaveLength(1);
  expect(StyleSheet.flatten(headers[0]!.props.style).position).toBe("absolute");
  expect(inList("Muscle")).toBeTruthy();
  expect(within(list()).queryByLabelText("Search exercises")).toBeNull();
});

test("a chip with two lines leaves the others low", () => {
  const row = screen.UNSAFE_getAllByType(ScrollView).find(({ props }) => props.horizontal)!;
  expect(StyleSheet.flatten(row.props.contentContainerStyle).alignItems).toBe("center");
});

test("there too, a letter draws the list once", () => {
  const small = { width: 320, height: 640, scale: 2, fontScale: 2 };
  act(() => Dimensions.set({ window: small, screen: small }));
  press("Barbell");
  const drawn = jest.spyOn(FlatList.prototype, "render");
  type("c");
  expect(drawn).toHaveBeenCalledTimes(1);
  type("cu");
  expect(drawn).toHaveBeenCalledTimes(2);
  press("Remove Barbell");
  drawn.mockClear();
  type("");
  expect(drawn).toHaveBeenCalledTimes(1);
  type("c");
  expect(drawn).toHaveBeenCalledTimes(2);
});

test("every button and field is at least 44 high", async () => {
  await startApp();
  press("Barbell");
  type("curl");
  const high = () =>
    screen.getAllByRole("button").forEach((one) => {
      const { minHeight, height } = styleOf(one);
      if (one.props.accessibilityState?.selected !== undefined && !minHeight) return; // A tab.
      expect(minHeight ?? height).toBeGreaterThanOrEqual(44);
    });
  high();
  expect(styleOf(field()).minHeight).toBeGreaterThanOrEqual(44);
  press("Filters");
  high();
});

test("the times are logged only in a build that measures", () => {
  type("db");
  expect(addLog).not.toHaveBeenCalled();
  process.env.EXPO_PUBLIC_MEASURE = "1";
  type("db bench");
  expect(jest.mocked(addLog).mock.calls).toEqual([
    [expect.stringMatching(/^\[Lifting\] Search "db bench": \d+ ms$/), "INFO"],
  ]);
});
