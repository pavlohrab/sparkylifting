import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { BackHandler, Dimensions, Linking, StyleSheet } from "react-native";
import { App } from "../src/App";
import { openFile } from "../src/services/store/openFile";
import { openStore } from "../src/services/store/openStore";
import { BehindSheet } from "../src/ui/Sheet";
import { createRawTestDb } from "./helpers/testDb";

jest.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: jest.fn(async () => {}),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock("expo-navigation-bar", () => ({ setStyle: jest.fn() }));
jest.mock("../src/services/store/openFile", () => ({ openFile: jest.fn() }));
jest.mock("../src/log", () => ({ addLog: jest.fn() }));
// As in sheet.test.tsx: the springs and timings are the real ones.
jest.mock("react-native-reanimated", () => {
  const { useEffect, useState } = jest.requireActual("react");
  const mock = jest.requireActual("react-native-reanimated/mock");
  const { makeMutable } = jest.requireActual("react-native-reanimated/src/mutables.ts");
  const real = jest.requireActual("react-native-reanimated/src/animation");
  return {
    ...mock,
    __esModule: true,
    withSpring: real.withSpring,
    withTiming: real.withTiming,
    useSharedValue(first: unknown) {
      const [value] = useState(() => makeMutable(first));
      useEffect(() => () => real.cancelAnimation(value), [value]);
      return value;
    },
    useAnimatedStyle: (now: () => object) => ({ now }),
  };
});
// This one stands in for the real Train, whose sheets ask for more.
jest.mock("../src/screens/Train", () => {
  const { useState } = jest.requireActual("react");
  const { Text } = jest.requireActual("react-native");
  const { useNavigation } = jest.requireActual("@react-navigation/native");
  const { useServices } = jest.requireActual("../src/services/types");
  const { Sheet } = jest.requireActual("../src/ui/Sheet");
  const { useToast } = jest.requireActual("../src/ui/Toast");
  function Content() {
    const { settings } = useServices();
    const navigation = useNavigation();
    const toast = useToast();
    const [started, setStarted] = useState("unknown");
    const [more, setMore] = useState(false);
    const ask = async () => setStarted(String(await settings.started()));
    return (
      <>
        <Text onPress={ask}>{`Started: ${started}`}</Text>
        <Text onPress={() => navigation.navigate("Workout")}>Go</Text>
        <Text onPress={() => toast.show("Set removed")}>Remove</Text>
        <Text onPress={() => setMore(true)}>More</Text>
        <Sheet
          title="One set"
          open={more}
          onClose={() => setMore(false)}
          footer={<Text>Save</Text>}
        >
          <Text>12 reps</Text>
        </Sheet>
      </>
    );
  }
  return {
    Train: function Train() {
      const [open, setOpen] = useState(false);
      const toast = useToast();
      return (
        <>
          <Text onPress={() => setOpen(true)}>Open</Text>
          <Text onPress={() => toast.show("Plan saved")}>Save plan</Text>
          <Sheet
            title="Your plan"
            open={open}
            onClose={() => setOpen(false)}
            footer={<Text>Done</Text>}
          >
            <Content />
          </Sheet>
        </>
      );
    },
  };
});
jest.mock("../src/screens/Workout", () => ({
  Workout: jest.requireMock("../src/screens/Placeholder").Placeholder,
}));
jest.mock("../src/screens/Placeholder", () => ({
  Placeholder: function Name() {
    const { Text } = jest.requireActual("react-native");
    const { useRoute } = jest.requireActual("@react-navigation/native");
    return <Text>{`screen: ${useRoute().name}`}</Text>;
  },
}));

const HEIGHT = 400;
const FOOT = 90;
const all = { includeHiddenElements: true };
let db: ReturnType<typeof createRawTestDb>;
let listeners: Parameters<typeof BackHandler.addEventListener>[1][];
let openLink: (event: { url: string }) => void;

const wait = async (ms: number) => {
  for (let step = 0; step < ms; step += 10)
    await act(async () => {
      jest.advanceTimersByTime(10);
    });
};
/** As Android does it. False means that the app closes. */
const pressBack = () => {
  let taken = false;
  act(() => {
    taken = listeners
      .toReversed()
      .some((listener) => listener({ type: "hardwareBackPress", timeStamp: 0 }));
  });
  return taken;
};
const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, any>;
/** How far the sheet is from its place. */
const down = () => styleOf(screen.getByTestId("sheet", all)).now().transform[0].translateY;
const layout = (id: string, height: number) =>
  fireEvent(screen.getByTestId(id, all), "layout", { nativeEvent: { layout: { height } } });
const toastAt = () => styleOf(screen.getByTestId("toast", all)).bottom;
/** The bar of the tabs, with no inset below it. */
const bar = () => 52 + 19 * Math.min(Dimensions.get("window").fontScale, 1.2);
const behind = () =>
  screen
    .UNSAFE_getByType(BehindSheet)
    .children.map((view) =>
      typeof view === "string" ? view : view.props.importantForAccessibility,
    );

beforeEach(async () => {
  jest.useFakeTimers();
  listeners = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
    listeners.push(listener);
    return { remove: () => void listeners.splice(listeners.indexOf(listener), 1) };
  });
  jest.spyOn(Linking, "getInitialURL").mockResolvedValue(null);
  jest.spyOn(Linking, "addEventListener").mockImplementation((_, listener) => {
    openLink = listener;
    return { remove() {} } as ReturnType<typeof Linking.addEventListener>;
  });
  db = createRawTestDb();
  const store = await openStore(db);
  await store.write([{ kind: "setting", id: "started", value: true }]);
  jest.mocked(openFile).mockResolvedValue(store);

  render(<App />);
  await wait(50);
  fireEvent.press(screen.getByText("Open"));
  layout("sheet", HEIGHT);
  layout("foot", FOOT);
  await wait(1000);
  expect(down()).toBeCloseTo(0);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  db.close();
});

test("a sheet of Train reaches the services and the navigation", async () => {
  expect(behind()).toEqual(["no-hide-descendants"]);
  fireEvent.press(screen.getByText("Started: unknown"));
  await wait(50);
  expect(screen.getByText("Started: true")).toBeTruthy();
  fireEvent.press(screen.getByText("Go"));
  await wait(300);
  expect(screen.getByText("screen: Workout")).toBeTruthy();
});

test("a toast is above an open sheet and its footer", async () => {
  fireEvent.press(screen.getByText("Remove"));
  await wait(50);
  expect(screen.getByText("Set removed")).toBeTruthy();
  // What is drawn later lies on top.
  const drawn = screen.UNSAFE_root.findAll(
    (one) => typeof one.type === "string" && /^(sheet|toast)$/.test(one.props.testID),
  );
  expect(drawn.map((one) => one.props.testID)).toEqual(["sheet", "toast"]);
  expect(styleOf(screen.getByTestId("toast")).bottom).toBe(FOOT + 12);
});

test("Back closes the sheet and stays on Train", async () => {
  expect(pressBack()).toBe(true);
  await wait(300);
  expect(screen.queryByTestId("sheet", all)).toBeNull();
  expect(screen.getByText("Open")).toBeTruthy();
  expect(behind()).toEqual(["auto"]);
  expect(pressBack()).toBe(false);
});

test("the workout notification puts the sheet of Train away until Back", async () => {
  act(() => openLink({ url: "sparkylifting://workout" }));
  await wait(300);
  expect(screen.getByText("screen: Workout")).toBeTruthy();
  expect(screen.queryByText("Your plan")).toBeNull();
  expect(down()).toBeGreaterThanOrEqual(HEIGHT);
  expect(behind()).toEqual(["auto"]);

  expect(pressBack()).toBe(true);
  await wait(1000);
  expect(screen.queryByText(/^screen:/)).toBeNull();
  expect(screen.getByText("Your plan")).toBeTruthy();
  expect(down()).toBeCloseTo(0);
});

test("a toast on Train is above the plus over the bar of the tabs", async () => {
  pressBack();
  await wait(300);
  fireEvent.press(screen.getByText("Save plan"));
  await wait(50);
  // The plus is 60 high and 16 above the bar
  expect(toastAt()).toBeCloseTo(bar() + 60 + 16 + 12);
});

test("a toast on a screen without tabs is at the bottom of the screen", async () => {
  fireEvent.press(screen.getByText("Remove"));
  act(() => openLink({ url: "sparkylifting://workout" }));
  await wait(300);
  expect(screen.getByText("screen: Workout")).toBeTruthy();
  expect(toastAt()).toBe(12);
});

test("the footer still wins when the bar of the tabs changes its height", async () => {
  const window = Dimensions.get("window");
  const fontScale = window.fontScale === 1 ? 1.1 : 1;
  act(() => Dimensions.set({ window: { ...window, fontScale } }));
  try {
    fireEvent.press(screen.getByText("Remove"));
    await wait(50);
    expect(toastAt()).toBe(FOOT + 12);
  } finally {
    act(() => Dimensions.set({ window }));
  }
});

test("a toast stays above the footer after Back closed one sheet of two", async () => {
  fireEvent.press(screen.getByText("More"));
  await wait(50);
  const last = (id: string) => screen.getAllByTestId(id, all).at(-1)!;
  const size = (height: number) => ({ nativeEvent: { layout: { height } } });
  fireEvent(last("sheet"), "layout", size(HEIGHT));
  fireEvent(last("foot"), "layout", size(FOOT + 30));
  await wait(1000);
  fireEvent.press(screen.getByText("Save plan", all));
  await wait(50);
  expect(toastAt()).toBe(FOOT + 30 + 12);
  expect(pressBack()).toBe(true);
  await wait(300);
  expect(screen.getAllByTestId("sheet", all)).toHaveLength(1);
  expect(toastAt()).toBe(FOOT + 12);
});
