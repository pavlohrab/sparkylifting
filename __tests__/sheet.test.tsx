import {
  createNavigationContainerRef,
  NavigationContainer,
  useNavigation,
  useRoute,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { act, fireEvent, render as draw, screen } from "@testing-library/react-native";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  BackHandler,
  DeviceEventEmitter,
  Dimensions,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { GestureHandlerRootView, type PanGesture, State } from "react-native-gesture-handler";
import {
  createGestureController,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils";
import * as Reanimated from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { mockServices } from "../src/services/mockServices";
import { ServicesContext, useServices } from "../src/services/types";
import { Button } from "../src/ui/Button";
import { BehindSheet, Sheet, SheetHost } from "../src/ui/Sheet";
import { SheetInput } from "../src/ui/SheetInput";
import { ToastProvider, useToast } from "../src/ui/Toast";

// The mock draws the views. Values, springs and timings are the real ones, so that a sheet moves
// here frame by frame. The views don't follow, so a style also says what it is now.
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

const Stack = createNativeStackNavigator<{ Home: undefined; Exercise: undefined }>();
/** One screen of a real stack, which is always the one in front. */
const OneScreen = ({ children }: { children: ReactNode }) => (
  <GestureHandlerRootView>
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Home">{() => children}</Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  </GestureHandlerRootView>
);
const render = (screen: ReactElement) => draw(screen, { wrapper: OneScreen });
const HEIGHT = 400;
const PHONE = Dimensions.get("window").height;
const all = { includeHiddenElements: true };

const wait = (ms: number) => {
  for (let step = 0; step < ms; step += 10) act(() => jest.advanceTimersByTime(10));
};
const reduceMotion = () => jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, unknown>;

const bodies = () => screen.queryAllByTestId("sheet", all);
const bodyOf = (place: number) => {
  const body = bodies().at(place);
  if (!body) throw new Error("No sheet is drawn");
  return body;
};
/** How far the sheet is from its place. */
const down = (place = -1) => {
  const { transform } = (
    styleOf(bodyOf(place)).now as () => {
      transform: { translateY: number }[];
    }
  )();
  return transform[0]?.translateY ?? NaN;
};
/** Gives the newest sheet its height, as the phone does after drawing it. */
const layout = (height = HEIGHT) =>
  fireEvent(bodyOf(-1), "layout", { nativeEvent: { layout: { height } } });
const settle = () => {
  layout();
  wait(1000);
};
const title = (text = "Your plan") => screen.queryAllByText(text, all).at(-1) ?? null;
const pressClose = () => fireEvent.press(screen.getByRole("button", { name: "Close" }));
const pressBeside = (place = -1) => {
  const beside = screen.getAllByTestId("beside", all).at(place);
  if (beside) fireEvent.press(beside);
};
/** A finger that goes `by` down and is still there. */
const drag = (by: number) => {
  const finger = createGestureController(getByGestureTestId("swipe") as PanGesture);
  act(() => {
    finger.begin();
    finger.activate({ translationY: 0 });
    finger.update({ translationY: by });
  });
  return finger;
};
const swipe = (by: number, velocityY = 0) => {
  const finger = drag(by);
  act(() => finger.end({ translationY: by, velocityY }));
};
const keyboard = (height: number) =>
  act(() => {
    DeviceEventEmitter.emit(height ? "keyboardDidShow" : "keyboardDidHide", {
      endCoordinates: { height },
    });
  });

type Listener = () => boolean | null | undefined;
let listeners: Listener[];
/** Those of sheets. The container of the navigation has one too. */
const waiting = () => listeners.length - 1;
const leaveApp = jest.fn();
/** As Android does it: the last listener is asked first, until one says true. */
const pressBack = () =>
  act(() => {
    if (!listeners.toReversed().some((listener) => listener())) leaveApp();
  });

const onSave = jest.fn();
type Options = { title?: string; onClose?: () => void | Promise<void>; more?: ReactNode };
const sheet = (open: boolean, { title = "Your plan", onClose = jest.fn(), more }: Options = {}) => (
  <SheetHost>
    <BehindSheet>
      <Text>Train</Text>
      <Sheet title={title} open={open} onClose={onClose} footer={<Text>Done</Text>}>
        <Text>Days a week</Text>
        <Button label="Save" kind="main" onPress={onSave} />
      </Sheet>
      {more}
    </BehindSheet>
  </SheetHost>
);
let toast: ReturnType<typeof useToast> | undefined;
function Grab() {
  const it = useToast();
  useEffect(() => {
    toast = it;
  });
  return null;
}
const without = (
  <SheetHost>
    <BehindSheet>
      <Text>Train</Text>
    </BehindSheet>
  </SheetHost>
);
/** A screen that closes its sheet when it is asked to, after `late` ms. */
function Screen({ onClose, late = 0 }: { onClose: () => void; late?: number }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Text onPress={() => setOpen(true)}>Open</Text>
      {sheet(open, {
        onClose: () => {
          onClose();
          if (!late) return setOpen(false);
          return new Promise((done) => {
            setTimeout(() => {
              setOpen(false);
              done();
            }, late);
          });
        },
      })}
    </>
  );
}
const hidden = () =>
  screen.UNSAFE_getByType(BehindSheet).findByType(View).props.importantForAccessibility;

beforeEach(() => {
  jest.useFakeTimers();
  listeners = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
    const run = () => listener({ type: "hardwareBackPress", timeStamp: 0 });
    listeners.push(run);
    return { remove: () => void listeners.splice(listeners.indexOf(run), 1) };
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("Sheet", () => {
  test("draws nothing while it is closed", () => {
    render(sheet(false));
    wait(1000);
    expect(screen.getByText("Train")).toBeTruthy();
    expect(title()).toBeNull();
    expect(screen.queryByText("Days a week")).toBeNull();
    expect(waiting()).toBe(0);
  });

  test("opens from below with its title, content and footer", () => {
    render(sheet(true));
    expect(down()).toBeGreaterThanOrEqual(PHONE);
    layout();
    wait(50);
    expect(down()).toBeGreaterThan(0);
    expect(down()).toBeLessThan(HEIGHT);
    wait(950);
    expect(down()).toBeCloseTo(0);
    expect(screen.getByRole("header", { name: "Your plan" })).toBeTruthy();
    expect(screen.getByText("Days a week")).toBeTruthy();
    expect(screen.getByText("Done")).toBeTruthy();
  });

  test("new content arrives while it is open", () => {
    render(sheet(true));
    settle();
    screen.rerender(sheet(true, { title: "Your week" }));
    expect(title("Your week")).toBeTruthy();
    expect(bodies()).toHaveLength(1);
  });

  test("the close button is easy to hit and closes once", () => {
    const onClose = jest.fn();
    render(sheet(true, { onClose }));
    settle();
    expect(styleOf(screen.getByRole("button", { name: "Close" })).minHeight).toBeGreaterThanOrEqual(
      44,
    );
    pressClose();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("it slides out in 200 ms, and only then it is gone", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    settle();
    pressClose();
    wait(150);
    expect(title()).toBeTruthy();
    expect(down()).toBeGreaterThan(0);
    wait(100);
    expect(title()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["a tap beside it", () => pressBeside()],
    ["a swipe over a third", () => swipe(HEIGHT / 3 + 5)],
    ["a quick flick", () => swipe(40, 1500)],
    ["back", () => pressBack()],
  ])("%s closes once", (_, close) => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    settle();
    close();
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(title()).toBeNull();
    expect(waiting()).toBe(0);
    expect(leaveApp).not.toHaveBeenCalled();
  });

  test.each([
    ["flicked up, it stays open", -800, 0],
    ["moving up slowly, it closes", -200, 1],
  ])("dragged down over a third and %s", (_, speed, closed) => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    settle();
    swipe(HEIGHT / 2, speed);
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(closed);
    if (!closed) expect(down()).toBeCloseTo(0);
  });

  test("it follows the finger, and a short swipe springs back", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    settle();
    const finger = drag(100);
    expect(down()).toBeCloseTo(100);
    act(() => finger.update({ translationY: -50 }));
    expect(down()).toBeCloseTo(0);
    act(() => finger.update({ translationY: 60 }));
    act(() => finger.end({ translationY: 60, velocityY: 0 }));
    wait(1000);
    expect(down()).toBeCloseTo(0);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["480 dp/s down stays open", 480, 0],
    ["500 dp/s down closes", 500, 1],
    ["520 dp/s down closes", 520, 1],
    ["900 dp/s upwards stays open", -900, 0],
  ])("a short swipe that ends at %s", (_, velocity, times) => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    settle();
    swipe(40, velocity);
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(times);
  });

  test("a swipe that the phone takes over closes nothing", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    settle();
    const finger = drag(300);
    act(() => finger.cancel({ translationY: 300, velocityY: 2000 }));
    wait(1000);
    expect(onClose).not.toHaveBeenCalled();
    expect(down()).toBeCloseTo(0);
  });

  test("a swipe before it is fully open closes once", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    layout();
    wait(50);
    swipe(300);
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(title()).toBeNull();
  });

  test("a short swipe while it still comes up closes nothing", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    layout();
    wait(30);
    expect(down()).toBeGreaterThan(HEIGHT / 2);
    swipe(20);
    wait(1000);
    expect(onClose).not.toHaveBeenCalled();
    expect(down()).toBeCloseTo(0);
  });

  test("closed under a moving finger, it still goes away", () => {
    render(sheet(true));
    settle();
    const finger = drag(100);
    screen.rerender(sheet(false));
    wait(50);
    act(() => {
      finger.update({ translationY: 20 });
      finger.end({ translationY: 20, velocityY: 0 });
    });
    wait(200);
    expect(title()).toBeNull();
  });

  test("what a finger still sent can't stop it", () => {
    render(sheet(true));
    settle();
    drag(100);
    const { handlerTag, detectorCallbacks } = getByGestureTestId("swipe") as PanGesture;
    const send = (state: State, oldState?: State) => {
      const handlerData = { translationY: 20, velocityY: 0 } as never;
      const event = { handlerTag, state, handlerData };
      act(() => detectorCallbacks.jsEventHandler?.(oldState ? { ...event, oldState } : event));
    };
    screen.rerender(sheet(false));
    wait(60);
    const before = down();
    send(State.ACTIVE);
    send(State.END, State.ACTIVE);
    wait(60);
    expect(down()).toBeGreaterThan(before);
    wait(150);
    expect(title()).toBeNull();
  });

  test("a swipe while the screen closes it asks nothing more", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    settle();
    const finger = drag(200);
    pressClose();
    act(() => finger.end({ translationY: 200, velocityY: 2000 }));
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(title()).toBeNull();
  });

  test.each([0, 20, 40, 100, 400])("closed %i ms after opening, it slides out", (ms) => {
    render(sheet(true));
    layout();
    wait(ms);
    screen.rerender(sheet(false));
    wait(150);
    // Closed before it moved, there is nothing to slide out.
    if (ms > 0) expect(title()).toBeTruthy();
    wait(150);
    expect(title()).toBeNull();
    expect(waiting()).toBe(0);
    screen.rerender(sheet(true));
    settle();
    expect(title()).toBeTruthy();
  });

  test("closed before it has a height, it never comes up", () => {
    render(sheet(true));
    screen.rerender(sheet(false));
    layout();
    expect(down()).toBeGreaterThanOrEqual(HEIGHT);
    wait(300);
    expect(title()).toBeNull();
  });

  test("with reduced motion it is there at once and gone at once", () => {
    reduceMotion();
    render(sheet(true));
    layout();
    wait(20);
    expect(down()).toBe(0);
    screen.rerender(sheet(false));
    wait(20);
    expect(title()).toBeNull();
    expect(hidden()).toBe("auto");
  });

  test.each([1000, 50])("opened while it leaves, it comes back (open for %i ms)", (ms) => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    layout();
    wait(ms);
    pressClose();
    wait(100);
    fireEvent.press(screen.getByText("Open", all));
    settle();
    expect(bodies()).toHaveLength(1);
    expect(down()).toBeCloseTo(0);
    expect(waiting()).toBe(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    pressClose();
    expect(onClose).toHaveBeenCalledTimes(2);
    wait(1000);
    expect(title()).toBeNull();
  });

  test("open, close and open before it is drawn leaves it open", () => {
    render(sheet(true));
    screen.rerender(sheet(false));
    screen.rerender(sheet(true));
    settle();
    expect(bodies()).toHaveLength(1);
    expect(down()).toBeCloseTo(0);
  });

  test("open, close, open, close ends closed", () => {
    render(sheet(true));
    settle();
    screen.rerender(sheet(false));
    wait(50);
    screen.rerender(sheet(true));
    layout();
    wait(50);
    screen.rerender(sheet(false));
    wait(300);
    expect(title()).toBeNull();
    expect(waiting()).toBe(0);
  });

  test("a screen that closes late is asked once", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} late={500} />);
    settle();
    pressClose();
    pressClose();
    pressBack();
    expect(leaveApp).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    wait(1500);
    expect(title()).toBeNull();
    fireEvent.press(screen.getByText("Open"));
    settle();
    swipe(300);
    wait(2000);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(title()).toBeNull();
  });

  test("a screen that never closes keeps a sheet that works", () => {
    const onClose = jest.fn();
    render(sheet(true, { onClose }));
    settle();
    swipe(300);
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(down()).toBeCloseTo(0);
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  const ways: [string, () => void][] = [
    ["Close", pressClose],
    ["a tap beside it", () => pressBeside()],
    ["back", pressBack],
    ["a swipe", () => swipe(300)],
    ["a flick", () => swipe(40, 1500)],
  ];

  test("a screen that draws nothing new is asked each time", () => {
    const onClose = jest.fn();
    render(sheet(true, { onClose }));
    settle();
    const calls = ways.map(([way, close]) => {
      close();
      wait(1000);
      return [way, onClose.mock.calls.length];
    });
    expect(calls).toEqual(ways.map(([way], place) => [way, place + 1]));
    expect(down()).toBeCloseTo(0);
  });

  test("a screen that is still saving is asked once, also when it draws again", async () => {
    let saved = () => {};
    const onClose = jest.fn(() => new Promise<void>((done) => (saved = done)));
    render(sheet(true, { onClose }));
    settle();
    for (const [, close] of ways) {
      close();
      wait(50);
      screen.rerender(sheet(true, { onClose }));
    }
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => saved());
    wait(1000);
    expect(down()).toBeCloseTo(0);
    pressClose();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test("after an error of the screen, Close works again", async () => {
    const onClose = jest.fn<void | Promise<void>, []>(() => {
      throw new Error("Not saved");
    });
    render(sheet(true, { onClose }));
    settle();
    expect(pressClose).toThrow("Not saved");
    expect(pressClose).toThrow("Not saved");
    expect(onClose).toHaveBeenCalledTimes(2);
    const log = jest.spyOn(console, "error").mockReturnValue();
    onClose.mockImplementation(() => Promise.reject(new Error("Not saved")));
    await act(async () => pressClose());
    await act(async () => pressClose());
    expect(onClose).toHaveBeenCalledTimes(4);
    expect(log.mock.calls).toEqual([["Error: Not saved"], ["Error: Not saved"]]);
  });

  test("a closing swipe goes on from where the finger let go", () => {
    render(<Screen onClose={jest.fn()} />);
    settle();
    swipe(200);
    const places = [down()];
    while (title() && places.length < 100) {
      places.push(down());
      wait(10);
    }
    expect(places[0]).toBeCloseTo(200);
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    expect(places.length).toBeLessThan(30);
  });

  test("with reduced motion a closing swipe is gone at once", () => {
    reduceMotion();
    render(<Screen onClose={jest.fn()} />);
    layout();
    wait(20);
    swipe(200);
    const place = styleOf(bodyOf(-1)).now as () => unknown;
    const before = place();
    expect(down()).toBeCloseTo(200);
    wait(20);
    expect(title()).toBeNull();
    // It never went up, also not in the moment before it was gone.
    expect(place()).toEqual(before);
  });

  test("a swipe waits for a screen that is still saving, and then springs back", async () => {
    let saved = () => {};
    render(sheet(true, { onClose: () => new Promise<void>((done) => (saved = done)) }));
    settle();
    swipe(200);
    wait(500);
    expect(down()).toBeCloseTo(200);
    await act(async () => saved());
    wait(1000);
    expect(down()).toBeCloseTo(0);
  });

  test.each([0, 20, 40, 300, 1000])("taken away %i ms after opening, nothing stays", (ms) => {
    const onClose = jest.fn();
    render(sheet(true, { onClose }));
    layout();
    wait(ms);
    screen.rerender(without);
    wait(300);
    expect(title()).toBeNull();
    expect(waiting()).toBe(0);
    expect(hidden()).toBe("auto");
    expect(onClose).not.toHaveBeenCalled();
  });

  test("with reduced motion, nothing stays either", () => {
    reduceMotion();
    render(sheet(true));
    layout();
    wait(20);
    screen.rerender(without);
    wait(20);
    expect(title()).toBeNull();
    expect(hidden()).toBe("auto");
  });

  test("back twice quickly closes only the sheet", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    settle();
    pressBack();
    pressBack();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(leaveApp).not.toHaveBeenCalled();
    wait(1000);
    pressBack();
    expect(leaveApp).toHaveBeenCalledTimes(1);
  });

  test("while it leaves it keeps its text and takes no touches", () => {
    const onClose = jest.fn();
    render(sheet(true, { onClose }));
    settle();
    screen.rerender(sheet(false, { title: "", onClose }));
    expect(title()).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
    pressClose();
    pressBeside();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test.each([false, true])("a screen reader goes to the title once, reduced %s", (reduced) => {
    if (reduced) reduceMotion();
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockReturnValue();
    render(sheet(true));
    expect(focus).not.toHaveBeenCalled();
    settle();
    swipe(50);
    wait(1000);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0]?.[1]).toBe("focus");
    expect(focus.mock.calls[0]?.[0]).toMatchObject({ props: { children: "Your plan" } });
  });

  test("a screen reader doesn't reach the screen behind it", () => {
    render(sheet(false));
    expect(hidden()).toBe("auto");
    screen.rerender(sheet(true));
    settle();
    expect(hidden()).toBe("no-hide-descendants");
    screen.rerender(sheet(false));
    wait(1000);
    expect(hidden()).toBe("auto");
  });

  test("it is at most 90% of the screen, and long content scrolls under the title", () => {
    render(sheet(true));
    settle();
    expect(styleOf(bodyOf(-1)).maxHeight).toBeCloseTo(PHONE * 0.9);
    const scroll = screen.UNSAFE_getByType(ScrollView);
    expect(styleOf(scroll)).toMatchObject({ flexGrow: 0, flexShrink: 1 });
    expect(scroll.findAllByProps({ children: "Days a week" }).length).toBeGreaterThan(0);
    expect(scroll.findAllByProps({ children: "Your plan" })).toHaveLength(0);
    expect(scroll.findAllByProps({ children: "Done" })).toHaveLength(0);
  });

  test("it goes up with the keyboard, fits above it, and comes back", () => {
    render(sheet(true));
    settle();
    keyboard(300);
    wait(300);
    expect(down()).toBeCloseTo(-300);
    expect(styleOf(bodyOf(-1)).maxHeight).toBeLessThanOrEqual(PHONE - 300);
    keyboard(0);
    wait(300);
    expect(down()).toBeCloseTo(0);
  });

  test("it also goes up by the navigation bar, which Android leaves out of the keyboard", () => {
    const insets = { top: 24, right: 0, bottom: 24, left: 0 };
    render(
      <SafeAreaInsetsContext.Provider value={insets}>{sheet(true)}</SafeAreaInsetsContext.Provider>,
    );
    settle();
    keyboard(312);
    wait(300);
    expect(down()).toBeCloseTo(-336);
    expect(styleOf(bodyOf(-1)).maxHeight).toBeCloseTo(PHONE - 336 - 24);
    // Another height could move the footer into the content and out again, and the field is lost.
    expect(styleOf(screen.getByTestId("foot"))).toMatchObject({ paddingBottom: 42 });
    // Android scrolls a field to the edge of the scroll view and no further.
    const scroll = () => screen.UNSAFE_getByType(ScrollView);
    expect(styleOf(scroll()).marginBottom).toBe(12);
    keyboard(0);
    wait(300);
    expect(down()).toBeCloseTo(0);
    expect(styleOf(screen.getByTestId("foot"))).toMatchObject({ paddingBottom: 42 });
    expect(styleOf(scroll()).marginBottom).toBe(0);
  });

  test.each([
    ["closing", sheet(false)],
    ["taking away", without],
  ])("%s a sheet puts the keyboard away", (_, after) => {
    const dismiss = jest.spyOn(Keyboard, "dismiss");
    render(sheet(true));
    settle();
    expect(dismiss).not.toHaveBeenCalled();
    screen.rerender(after);
    expect(dismiss).toHaveBeenCalled();
  });

  test("closed with the keyboard up, it goes all the way down", () => {
    render(sheet(true));
    settle();
    keyboard(300);
    wait(300);
    screen.rerender(sheet(false));
    wait(190);
    expect(down()).toBeGreaterThan(HEIGHT * 0.8);
    wait(100);
    expect(title()).toBeNull();
  });

  test("the footer also makes room for the gap above the keyboard", () => {
    render(sheet(true));
    settle();
    const measure = (id: string, height: number) =>
      fireEvent(screen.getByTestId(id), "layout", { nativeEvent: { layout: { height } } });
    measure("head", 68);
    measure("foot", 160);
    const inside = () => screen.UNSAFE_getByType(ScrollView).findAllByProps({ testID: "foot" });
    // It leaves 140 and then 125 for the content, and the gap takes 12 of them.
    keyboard(PHONE - 68 - 160 - 140);
    expect(inside()).toHaveLength(0);
    keyboard(PHONE - 68 - 160 - 125);
    expect(inside().length).toBeGreaterThan(0);
  });

  test("on a small phone with large text, the footer makes room for the content", () => {
    const phone = { width: 320, height: 640, scale: 2, fontScale: 2 };
    const before = { window: Dimensions.get("window"), screen: Dimensions.get("screen") };
    act(() => Dimensions.set({ window: phone, screen: phone }));
    render(sheet(true));
    settle();
    const measure = (id: string, height: number) =>
      fireEvent(screen.getByTestId(id), "layout", { nativeEvent: { layout: { height } } });
    measure("head", 68);
    measure("foot", 160);
    const inside = () => screen.UNSAFE_getByType(ScrollView).findAllByProps({ testID: "foot" });
    const room = () => Number(styleOf(bodyOf(-1)).maxHeight) - 68 - (inside().length > 0 ? 0 : 160);
    expect(inside()).toHaveLength(0);
    expect(room()).toBeGreaterThanOrEqual(120);
    keyboard(300);
    wait(300);
    expect(inside().length).toBeGreaterThan(0);
    expect(room()).toBeGreaterThanOrEqual(120);
    expect(screen.getAllByText("Done")).toHaveLength(1);
    keyboard(0);
    wait(300);
    expect(inside()).toHaveLength(0);
    act(() => Dimensions.set(before));
  });

  test("a toast lies above the footer of an open sheet", () => {
    const app = (open: boolean) => (
      <ToastProvider>
        <Grab />
        {sheet(open)}
      </ToastProvider>
    );
    render(app(true));
    settle();
    fireEvent(screen.getByTestId("foot"), "layout", { nativeEvent: { layout: { height: 90 } } });
    act(() => toast?.show("Saved"));
    expect(styleOf(screen.getByTestId("toast")).bottom).toBe(102);
    screen.rerender(app(false));
    expect(styleOf(screen.getByTestId("toast")).bottom).toBe(12);
  });
});

describe("a second sheet", () => {
  test("a toast follows the footer of the top sheet", () => {
    const app = (second: boolean) => (
      <ToastProvider>
        <Grab />
        {sheet(true, {
          more: (
            <Sheet title="Second" open={second} onClose={jest.fn()} footer={<Text>Ok</Text>}>
              <Text>More</Text>
            </Sheet>
          ),
        })}
      </ToastProvider>
    );
    const measure = (place: number, height: number) =>
      fireEvent(screen.getAllByTestId("foot", all)[place]!, "layout", {
        nativeEvent: { layout: { height } },
      });
    const bottom = () => styleOf(screen.getByTestId("toast", all)).bottom;
    render(app(false));
    settle();
    measure(0, 90);
    screen.rerender(app(true));
    settle();
    measure(1, 60);
    act(() => toast?.show("Saved"));
    expect(bottom()).toBe(72);
    measure(0, 120);
    expect(bottom()).toBe(72);
    // Already while the top one slides out.
    screen.rerender(app(false));
    expect(bottom()).toBe(132);
  });

  /** A sheet that asks before it closes. */
  function Asking({ onClose, onKeep }: { onClose: () => void; onKeep: () => void }) {
    const [open, setOpen] = useState(true);
    const [asking, setAsking] = useState(false);
    return sheet(open, {
      onClose: () => {
        onClose();
        setAsking(true);
      },
      more: (
        <Sheet
          title="Discard changes?"
          open={asking}
          onClose={() => {
            onKeep();
            setAsking(false);
          }}
        >
          <Button
            label="Discard"
            kind="danger"
            onPress={() => {
              setAsking(false);
              setOpen(false);
            }}
          />
        </Sheet>
      ),
    });
  }
  const start = () => {
    const onClose = jest.fn();
    const onKeep = jest.fn();
    render(<Asking onClose={onClose} onKeep={onKeep} />);
    settle();
    pressClose();
    settle();
    return { onClose, onKeep };
  };

  test("lies on the first, which takes no touches and isn't read", () => {
    const { onClose, onKeep } = start();
    expect(bodies()).toHaveLength(2);
    expect(title("Discard changes?")).toBeTruthy();
    expect(screen.queryByText("Your plan")).toBeNull();
    fireEvent.press(screen.getByLabelText("Save", all));
    pressBeside(0);
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onKeep).not.toHaveBeenCalled();
  });

  test("back closes the second first, and the first waits until it is gone", () => {
    const { onClose, onKeep } = start();
    pressBack();
    pressBack();
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Your plan")).toBeNull();
    wait(300);
    expect(screen.getByText("Your plan")).toBeTruthy();
    expect(bodies()).toHaveLength(1);
    expect(down()).toBeCloseTo(0);
  });

  test("after it, the first can ask again", () => {
    const { onClose } = start();
    pressBack();
    wait(300);
    pressBack();
    expect(onClose).toHaveBeenCalledTimes(2);
    settle();
    fireEvent.press(screen.getByRole("button", { name: "Discard" }));
    wait(300);
    expect(bodies()).toHaveLength(0);
    expect(waiting()).toBe(0);
    expect(leaveApp).not.toHaveBeenCalled();
  });

  test("after it, the first asks again when its screen draws nothing new", () => {
    const onClose = jest.fn();
    const first = (
      <Sheet title="First" open onClose={onClose}>
        {null}
      </Sheet>
    );
    const both = (open: boolean) => (
      <SheetHost>
        {first}
        <Sheet title="Second" open={open} onClose={jest.fn()}>
          {null}
        </Sheet>
      </SheetHost>
    );
    render(both(false));
    settle();
    pressBack();
    screen.rerender(both(true));
    settle();
    screen.rerender(both(false));
    wait(300);
    pressBack();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test("the first can go away under it", () => {
    const second = (
      <Sheet title="Second" open onClose={jest.fn()}>
        {null}
      </Sheet>
    );
    render(sheet(true, { more: second }));
    settle();
    screen.rerender(sheet(false, { more: second }));
    wait(300);
    expect(title()).toBeNull();
    expect(screen.getByText("Second")).toBeTruthy();
    expect(hidden()).toBe("no-hide-descendants");
  });
});

describe("in the app", () => {
  const onClose = jest.fn();
  const mocks = mockServices();
  const route = createNavigationContainerRef<{ Home: undefined; Exercise: undefined }>();
  function Content() {
    const [note, setNote] = useState("");
    const navigation = useNavigation<typeof route>();
    const services = useServices();
    return (
      <>
        {services === mocks && <Text>Services</Text>}
        <SheetInput label="Note" value={note} onChangeText={setNote} />
        <Button label="Look" kind="main" onPress={() => navigation.navigate("Exercise")} />
      </>
    );
  }
  function Home({ content }: { content: ReactNode }) {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Text onPress={() => setOpen(false)}>Finish</Text>
        <Sheet title="Your plan" open={open} onClose={onClose}>
          {content}
        </Sheet>
      </>
    );
  }
  const opened = jest.fn();
  function Exercise() {
    const [open, set] = useState(false);
    useEffect(() => void opened(), []);
    return (
      <>
        <Text onPress={() => set(true)}>Squat</Text>
        <Sheet title="Weight" open={open} onClose={() => set(false)}>
          {null}
        </Sheet>
      </>
    );
  }
  /** The order of App.tsx. */
  const app = (content: ReactNode = <Content />) => (
    <GestureHandlerRootView>
      <ToastProvider>
        <ServicesContext.Provider value={mocks}>
          <NavigationContainer ref={route}>
            <SheetHost>
              <BehindSheet>
                <Stack.Navigator screenOptions={{ headerShown: false }}>
                  <Stack.Screen name="Home">{() => <Home content={content} />}</Stack.Screen>
                  <Stack.Screen name="Exercise" component={Exercise} />
                </Stack.Navigator>
              </BehindSheet>
            </SheetHost>
          </NavigationContainer>
        </ServicesContext.Provider>
      </ToastProvider>
    </GestureHandlerRootView>
  );
  const start = () => {
    draw(app());
    settle();
    fireEvent.changeText(screen.getByLabelText("Note"), "Slow");
    fireEvent.press(screen.getByRole("button", { name: "Look" }));
  };

  test("the content of a sheet reaches the services and the navigation, but no route", () => {
    start();
    expect(screen.getByText("Services", all)).toBeTruthy();
    expect(route.getCurrentRoute()?.name).toBe("Exercise");
    screen.unmount();
    function NeedsRoute() {
      useRoute();
      return null;
    }
    jest.spyOn(console, "error").mockReturnValue();
    expect(() => draw(app(<NeedsRoute />))).toThrow("Couldn't find a route object");
  });

  test.each([false, true])("a sheet stays with its screen, reduced %s", (reduced) => {
    if (reduced) reduceMotion();
    start();
    if (!reduced) {
      wait(100);
      expect(down()).toBeGreaterThan(0);
      expect(down()).toBeLessThan(HEIGHT);
    }
    wait(reduced ? 20 : 200);
    expect(down()).toBeGreaterThanOrEqual(HEIGHT);
    expect(screen.queryByText("Your plan")).toBeNull();
    expect(hidden()).toBe("auto");
    fireEvent.press(screen.getByLabelText("Close", all));
    pressBeside();
    fireEvent.press(screen.getByLabelText("Look", all));
    expect(route.getRootState()?.routes).toHaveLength(2);

    pressBack();
    expect(route.getCurrentRoute()?.name).toBe("Home");
    expect(leaveApp).not.toHaveBeenCalled();
    wait(1000);
    expect(down()).toBeCloseTo(0);
    expect(screen.getByText("Your plan")).toBeTruthy();
    expect(screen.getByLabelText("Note").props.value).toBe("Slow");
    expect(hidden()).toBe("no-hide-descendants");
    expect(onClose).not.toHaveBeenCalled();
    pressBack();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(route.getCurrentRoute()?.name).toBe("Home");
  });

  test("a sheet of the second screen lies alone, and back closes it first", () => {
    start();
    wait(300);
    fireEvent.press(screen.getByText("Squat"));
    settle();
    expect(screen.getByText("Weight")).toBeTruthy();
    expect(down(0)).toBeGreaterThanOrEqual(HEIGHT);
    pressBack();
    expect(route.getCurrentRoute()?.name).toBe("Exercise");
    wait(300);
    expect(bodies()).toHaveLength(1);
    pressBack();
    wait(1000);
    expect(route.getCurrentRoute()?.name).toBe("Home");
    expect(down()).toBeCloseTo(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  test("a sheet that another sheet opened goes and comes back with it", () => {
    const second = (
      <Sheet title="Sure?" open onClose={onClose}>
        {null}
      </Sheet>
    );
    draw(app(second));
    settle();
    expect(screen.getByText("Sure?")).toBeTruthy();
    act(() => route.navigate("Exercise"));
    wait(300);
    expect(screen.queryByText("Sure?")).toBeNull();
    expect(hidden()).toBe("auto");
    pressBack();
    wait(1000);
    expect(screen.getByText("Sure?")).toBeTruthy();
    expect(bodies()).toHaveLength(2);
    expect(onClose).not.toHaveBeenCalled();
  });

  test("a field that the next screen focuses keeps its keyboard", () => {
    let up = false;
    jest.spyOn(Keyboard, "dismiss").mockImplementation(() => void (up = false));
    opened.mockImplementationOnce(() => (up = true));
    start();
    wait(1000);
    expect(up).toBe(true);
  });

  test("behind another screen it is far enough down to grow", () => {
    start();
    wait(300);
    expect(down()).toBeGreaterThanOrEqual(PHONE * 1.9);
  });

  test("back in front, a swipe closes it", () => {
    start();
    wait(300);
    pressBack();
    wait(1000);
    swipe(300);
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("closed behind another screen, it doesn't come back", () => {
    start();
    wait(300);
    fireEvent.press(screen.getByText("Finish", all));
    expect(hidden()).toBe("auto");
    wait(300);
    expect(bodies()).toHaveLength(0);
    pressBack();
    wait(1000);
    expect(bodies()).toHaveLength(0);
  });
});

test("SheetInput has a name, our font and our colors", () => {
  const onChangeText = jest.fn();
  render(
    <SheetInput label="Name" value="Curl" onChangeText={onChangeText} placeholder="Zercher" />,
  );
  const input = screen.getByLabelText("Name");
  expect(input.props).toMatchObject({ value: "Curl", placeholder: "Zercher" });
  expect(styleOf(input)).toMatchObject({
    fontFamily: "HankenGrotesk-Medium",
    fontSize: 16,
    color: "#12344d",
    borderColor: "#cbe1ec",
  });
  expect(styleOf(input).minHeight).toBeGreaterThanOrEqual(44);
  fireEvent.changeText(input, "Curls");
  expect(onChangeText).toHaveBeenCalledWith("Curls");
  fireEvent(input, "focus");
  expect(styleOf(screen.getByLabelText("Name")).borderColor).toBe("#12344d");
});
