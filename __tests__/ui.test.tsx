import { BottomSheetModalProvider, type BottomSheetModalProps } from "@gorhom/bottom-sheet";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, BackHandler, StyleSheet, Text, View } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Circle, Path, Rect } from "react-native-svg";
import { Bands } from "../src/ui/Bands";
import { Button } from "../src/ui/Button";
import { Icon, ICONS, type IconName } from "../src/ui/Icon";
import { BehindSheet, Sheet } from "../src/ui/Sheet";
import { SheetInput } from "../src/ui/SheetInput";
import { ToastProvider, useToast } from "../src/ui/Toast";

type MockInner = Omit<BottomSheetModalProps, "children"> & {
  ref: unknown;
  onClose: () => void;
  children: ReactNode;
};
/** The sheet on the screen, moved by timers. */
type MockSheet = {
  props: Omit<BottomSheetModalProps, "children">;
  swipe: () => void;
  catch: () => void;
};
const mockPhone: { sheet?: MockSheet; closings: unknown[]; place: number; moved: Set<() => void> } =
  { closings: [], place: -1, moved: new Set() };

// The modal, its provider and the portal are the real ones. Only the moving part is ours, after
// BottomSheet.tsx of 5.2.14: 530 (the ends), 1265 (forceClose) and 1211 (close).
jest.mock("@gorhom/bottom-sheet/lib/commonjs/components/bottomSheet", () => {
  const { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } =
    jest.requireActual("react");
  function MockBottomSheet({ ref, children, ...props }: MockInner) {
    const latestRef = useRef(props);
    const [sheet] = useState(() => {
      let index = props.animateOnMount ? -1 : 0;
      let ready = false;
      let target: number | undefined;
      let timers: ReturnType<typeof setTimeout>[] = [];
      const later = (run: () => void, ms: number) => timers.push(setTimeout(run, ms));
      const stop = () => {
        timers.forEach(clearTimeout);
        timers = [];
      };
      const move = (place: number) => {
        mockPhone.place = place;
        mockPhone.moved.forEach((react) => react());
      };
      const go = (to: number, ms: number) => {
        stop();
        target = to;
        if (to !== index) latestRef.current.onAnimate?.(index, to, 0, 0);
        move(-0.5);
        if (to === 0) later(() => move(0), ms / 3);
        later(() => {
          const changed = to !== index;
          index = to;
          target = undefined;
          move(to);
          if (changed) latestRef.current.onChange?.(to, 0, 0);
          if (to === -1) latestRef.current.onClose();
        }, ms);
      };
      const close = (config?: { duration?: number }) => {
        if (ready && target !== -1) go(-1, config?.duration ?? 500);
      };
      return {
        start() {
          later(() => {
            ready = true;
            if (latestRef.current.animateOnMount) go(0, 700);
            else move(0);
          }, 30);
        },
        stop,
        close,
        forceClose(config?: { duration?: number }) {
          mockPhone.closings.push(config);
          close(config);
        },
        swipe: () => go(-1, 300),
        catch: () => go(0, 300),
      };
    });
    useLayoutEffect(() => {
      latestRef.current = props;
      mockPhone.sheet = { props, swipe: sheet.swipe, catch: sheet.catch };
    });
    useImperativeHandle(ref, () => sheet);
    useEffect(() => {
      mockPhone.place = -1;
      sheet.start();
      return sheet.stop;
    }, [sheet]);
    return children;
  }
  return { __esModule: true, default: MockBottomSheet };
});

jest.mock("@gorhom/bottom-sheet", () => {
  const { ScrollView, TextInput } = jest.requireActual("react-native");
  const from = "@gorhom/bottom-sheet/lib/commonjs/components";
  return {
    __esModule: true,
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ScrollView,
    BottomSheetTextInput: TextInput,
    BottomSheetModal: jest.requireActual(`${from}/bottomSheetModal`).default,
    BottomSheetModalProvider: jest.requireActual(`${from}/bottomSheetModalProvider`).default,
    useBottomSheet: () => ({
      animatedIndex: {
        get value() {
          return mockPhone.place;
        },
      },
    }),
  };
});

/** Runs a reaction when the sheet moves. The mock of Reanimated never does. */
function useMockReaction<T>(read: () => T, react: (now: T, before: T | null) => void) {
  const latest = useRef({ read, react });
  useEffect(() => {
    latest.current = { read, react };
  });
  useEffect(() => {
    let before: T | null = null;
    const run = () => {
      const now = latest.current.read();
      latest.current.react(now, before);
      before = now;
    };
    mockPhone.moved.add(run);
    return () => void mockPhone.moved.delete(run);
  }, []);
}

/** In steps, so that what is drawn in between can start its own timers. */
const wait = (ms: number) => {
  for (let step = 0; step < ms; step += 10) act(() => jest.advanceTimersByTime(10));
};
const reduceMotion = () => jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, unknown>;

function Grab({ give }: { give: (toast: ReturnType<typeof useToast>) => void }) {
  const toast = useToast();
  useEffect(() => {
    give(toast);
  });
  return null;
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe("Button", () => {
  test.each(["main", "soft", "quiet", "danger"] as const)("%s is easy to hit", (kind) => {
    render(<Button label="Start" kind={kind} onPress={jest.fn()} />);
    expect(styleOf(screen.getByRole("button")).minHeight).toBeGreaterThanOrEqual(44);
  });

  test("a press calls onPress once", () => {
    const onPress = jest.fn();
    render(<Button label="Start" kind="main" onPress={onPress} />);
    fireEvent.press(screen.getByRole("button", { name: "Start" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("disabled, it does nothing and says so", () => {
    const onPress = jest.fn();
    render(<Button label="Start" kind="main" onPress={onPress} disabled />);
    fireEvent.press(screen.getByRole("button", { disabled: true }));
    expect(onPress).not.toHaveBeenCalled();
    expect(styleOf(screen.getByRole("button")).opacity).toBe(0.45);
  });

  test("main is green in light", () => {
    render(<Button label="Start" kind="main" onPress={jest.fn()} />);
    expect(styleOf(screen.getByRole("button")).backgroundColor).toBe("#0b7a4b");
  });

  test.each([
    ["shrinks while it is held", false, 0.95],
    ["keeps its size with reduced motion", true, 1],
  ])("%s", (_, reduced, scale) => {
    if (reduced) reduceMotion();
    const button = <Button label="Start" kind="main" onPress={jest.fn()} />;
    render(button);
    fireEvent(screen.getByRole("button"), "pressIn");
    screen.rerender(<Button label="Start" kind="main" onPress={jest.fn()} />);
    expect(styleOf(screen.getByRole("button")).transform).toEqual([{ scale }]);
    fireEvent(screen.getByRole("button"), "pressOut");
    screen.rerender(button);
    expect(styleOf(screen.getByRole("button")).transform).toEqual([{ scale: 1 }]);
  });
});

describe("Sheet", () => {
  type Options = { title?: string; onClose?: () => void };
  const sheet = (open: boolean, { title = "Your plan", onClose = jest.fn() }: Options = {}) => (
    <BottomSheetModalProvider>
      <BehindSheet>
        <Text>Train</Text>
        <Sheet title={title} open={open} onClose={onClose} footer={<Text>Done</Text>}>
          <Text>Days a week</Text>
          <Button label="Save" kind="main" onPress={onSave} />
        </Sheet>
      </BehindSheet>
    </BottomSheetModalProvider>
  );
  const onSave = jest.fn();
  /** A screen that closes its sheet when it is asked to, after `late` ms. */
  function Screen({ onClose, late = 0 }: { onClose: () => void; late?: number }) {
    const [open, setOpen] = useState(true);
    return (
      <>
        <Text onPress={() => setOpen(true)}>Open</Text>
        {sheet(open, {
          onClose: () => {
            onClose();
            if (late) setTimeout(() => setOpen(false), late);
            else setOpen(false);
          },
        })}
      </>
    );
  }
  const title = () => screen.queryByText("Your plan", { includeHiddenElements: true });
  const pressClose = () => fireEvent.press(screen.getByRole("button", { name: "Close" }));
  const hidden = () =>
    screen.UNSAFE_getByType(BehindSheet).findByType(View).props.importantForAccessibility;

  let back: (() => boolean | null | undefined)[];
  const pressBack = () => {
    let done: boolean | null | undefined;
    act(() => {
      done = back.at(-1)?.();
    });
    return done;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Reanimated, "useAnimatedReaction").mockImplementation(useMockReaction as never);
    back = [];
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, listener) => {
      const run = () => listener({ type: "hardwareBackPress", timeStamp: 0 });
      back.push(run);
      return { remove: () => void back.splice(back.indexOf(run), 1) };
    });
    Object.assign(mockPhone, { sheet: undefined, closings: [], place: -1 });
    mockPhone.moved.clear();
    onSave.mockClear();
  });

  test("draws nothing while it is closed", () => {
    render(sheet(false));
    wait(1000);
    expect(title()).toBeNull();
    expect(screen.queryByText("Days a week")).toBeNull();
    expect(back).toHaveLength(0);
  });

  test("opens with its title, content and footer", () => {
    render(sheet(true));
    wait(1000);
    expect(screen.getByRole("header", { name: "Your plan" })).toBeTruthy();
    expect(screen.getByText("Days a week")).toBeTruthy();
    expect(screen.getByText("Done")).toBeTruthy();
  });

  test("the close button is easy to hit and closes once", () => {
    const onClose = jest.fn();
    render(sheet(true, { onClose }));
    wait(1000);
    expect(styleOf(screen.getByRole("button", { name: "Close" })).minHeight).toBeGreaterThanOrEqual(
      44,
    );
    pressClose();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("it slides out in 200 ms, and only then it is gone", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    wait(1000);
    pressClose();
    expect(mockPhone.closings).toEqual([{ duration: 200 }]);
    wait(150);
    expect(title()).toBeTruthy();
    wait(100);
    expect(title()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a swipe or a tap beside it closes once, when it is gone", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    wait(1000);
    act(() => mockPhone.sheet?.swipe());
    wait(200);
    expect(onClose).not.toHaveBeenCalled();
    wait(200);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(title()).toBeNull();
    expect(back).toHaveLength(0);
  });

  test("a swipe before it is fully open closes once", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    wait(300);
    act(() => mockPhone.sheet?.swipe());
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(title()).toBeNull();
  });

  test("a sheet that is caught stays open and works", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    wait(1000);
    act(() => mockPhone.sheet?.swipe());
    wait(100);
    act(() => mockPhone.sheet?.catch());
    wait(1000);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(pressBack()).toBe(true);
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(title()).toBeNull();
  });

  test("a sheet that is closed and caught still goes away", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    wait(1000);
    pressClose();
    wait(100);
    act(() => mockPhone.sheet?.catch());
    wait(1000);
    expect(title()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("Close works while a swipe takes it away", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    wait(1000);
    act(() => mockPhone.sheet?.swipe());
    wait(100);
    pressClose();
    expect(onClose).toHaveBeenCalledTimes(1);
    wait(1000);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(title()).toBeNull();
  });

  test.each([0, 20, 40, 100, 400])("closed %i ms after opening, it slides out", (ms) => {
    render(sheet(true));
    wait(ms);
    screen.rerender(sheet(false));
    const early = ms < 50;
    if (!early) {
      wait(150);
      expect(title()).toBeTruthy();
    }
    wait(1000);
    expect(title()).toBeNull();
    expect(mockPhone.closings).toEqual([{ duration: 200 }]);
    expect(back).toHaveLength(0);
    screen.rerender(sheet(true));
    wait(1000);
    expect(title()).toBeTruthy();
  });

  test("with reduced motion it closes at once after opening too", () => {
    reduceMotion();
    render(sheet(true));
    wait(20);
    screen.rerender(sheet(false));
    wait(1000);
    expect(title()).toBeNull();
  });

  test.each([1000, 300])("opened while it leaves, it comes back (open for %i ms)", (ms) => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    wait(ms);
    pressClose();
    wait(100);
    fireEvent.press(screen.getByText("Open", { includeHiddenElements: true }));
    wait(1000);
    expect(title()).toBeTruthy();
    expect(back).toHaveLength(1);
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
    wait(1500);
    expect(title()).toBeTruthy();
    expect(mockPhone.closings).toEqual([]);
  });

  test("open, close, open, close ends closed", () => {
    render(sheet(true));
    wait(1000);
    screen.rerender(sheet(false));
    wait(50);
    screen.rerender(sheet(true));
    wait(50);
    screen.rerender(sheet(false));
    wait(2000);
    expect(title()).toBeNull();
    expect(back).toHaveLength(0);
  });

  test("a screen that closes late is asked once", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} late={500} />);
    wait(1000);
    pressClose();
    pressClose();
    expect(pressBack()).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    wait(1500);
    expect(title()).toBeNull();
    fireEvent.press(screen.getByText("Open"));
    wait(1000);
    expect(title()).toBeTruthy();
    act(() => mockPhone.sheet?.swipe());
    wait(2000);
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(title()).toBeNull();
  });

  test.each([0, 20, 40, 300, 1000])("taken away %i ms after opening, nothing stays", (ms) => {
    const onClose = jest.fn();
    render(sheet(true, { onClose }));
    wait(ms);
    screen.rerender(
      <BottomSheetModalProvider>
        <BehindSheet>
          <Text>Train</Text>
        </BehindSheet>
      </BottomSheetModalProvider>,
    );
    wait(2000);
    expect(title()).toBeNull();
    expect(back).toHaveLength(0);
    expect(hidden()).toBe("auto");
    expect(onClose).not.toHaveBeenCalled();
  });

  test("with reduced motion, nothing stays either", () => {
    reduceMotion();
    render(sheet(true));
    wait(20);
    screen.rerender(<BottomSheetModalProvider>{null}</BottomSheetModalProvider>);
    wait(2000);
    expect(title()).toBeNull();
  });

  test("back twice quickly closes only the sheet", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    wait(1000);
    expect(pressBack()).toBe(true);
    expect(pressBack()).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    wait(1000);
    expect(back).toHaveLength(0);
    expect(title()).toBeNull();
  });

  test("while it leaves it keeps its text, and a second tap does nothing", () => {
    render(sheet(true));
    wait(1000);
    screen.rerender(sheet(false, { title: "" }));
    expect(title()).toBeTruthy();
    fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(onSave).not.toHaveBeenCalled();
  });

  test("slides in with its own spring, and is there at once with reduced motion", () => {
    render(sheet(true));
    wait(1000);
    expect(mockPhone.sheet?.props.animateOnMount).toBe(true);
    expect(mockPhone.sheet?.props.animationConfigs).toEqual({
      mass: 1,
      stiffness: 230,
      damping: 25,
      energyThreshold: 1e-6,
    });
    screen.unmount();
    reduceMotion();
    render(sheet(true));
    wait(1000);
    expect(mockPhone.sheet?.props.animateOnMount).toBe(false);
  });

  test.each([false, true])("a screen reader goes to the title once, reduced %s", (reduced) => {
    if (reduced) reduceMotion();
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockReturnValue();
    render(sheet(true));
    wait(20);
    expect(focus).not.toHaveBeenCalled();
    wait(1000);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0]?.[1]).toBe("focus");
    expect(focus.mock.calls[0]?.[0]).toMatchObject({ props: { children: "Your plan" } });
  });

  test("a screen reader doesn't reach the screen behind it", () => {
    render(sheet(false));
    expect(hidden()).toBe("auto");
    screen.rerender(sheet(true));
    wait(1000);
    expect(hidden()).toBe("no-hide-descendants");
    screen.rerender(sheet(false));
    wait(1000);
    expect(hidden()).toBe("auto");
  });

  test("it goes back to its place after the keyboard", () => {
    render(sheet(true));
    wait(1000);
    expect(mockPhone.sheet?.props.keyboardBlurBehavior).toBe("restore");
  });

  test("a toast lies above the footer of an open sheet", () => {
    let toast: ReturnType<typeof useToast> | undefined;
    const app = (open: boolean) => (
      <ToastProvider>
        <Grab give={(it) => (toast = it)} />
        {sheet(open)}
      </ToastProvider>
    );
    render(app(true));
    wait(1000);
    const foot = screen.getByTestId("foot");
    fireEvent(foot, "layout", { nativeEvent: { layout: { height: 90 } } });
    act(() => toast?.show("Saved"));
    expect(styleOf(screen.getByTestId("toast")).bottom).toBe(102);
    screen.rerender(app(false));
    expect(styleOf(screen.getByTestId("toast")).bottom).toBe(12);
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

describe("Toast", () => {
  let toast: ReturnType<typeof useToast>;
  const start = () => {
    jest.useFakeTimers();
    const insets = { top: 24, bottom: 30, left: 0, right: 0 };
    render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <ToastProvider>
          <Grab give={(it) => (toast = it)} />
        </ToastProvider>
      </SafeAreaInsetsContext.Provider>,
    );
  };

  test("shows the text above the bottom inset, and a screen reader reads it", () => {
    const read = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockReturnValue();
    start();
    act(() => toast.show("Push is deleted"));
    expect(screen.getByText("Push is deleted")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(styleOf(screen.getByTestId("toast"))).toMatchObject({ bottom: 42, left: 16, right: 16 });
    expect(read.mock.calls).toEqual([["Push is deleted"]]);
  });

  test("Undo calls undo once and closes it", () => {
    start();
    const undo = jest.fn();
    act(() => toast.show("Push is deleted", { undo }));
    const button = screen.getByRole("button", { name: "Undo" });
    expect(styleOf(button).minHeight).toBeGreaterThanOrEqual(44);
    fireEvent.press(button);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Push is deleted")).toBeNull();
  });

  test("a toast from undo stays", () => {
    start();
    act(() => toast.show("Push is deleted", { undo: () => toast.show("Push is back") }));
    fireEvent.press(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("Push is back")).toBeTruthy();
  });

  test("closes after 4.5 seconds", () => {
    start();
    act(() => toast.show("Push is deleted"));
    wait(4400);
    expect(screen.getByText("Push is deleted")).toBeTruthy();
    wait(100);
    expect(screen.queryByText("Push is deleted")).toBeNull();
  });

  test("stays as long as the phone asks for", async () => {
    const ask = jest.spyOn(AccessibilityInfo, "getRecommendedTimeoutMillis");
    ask.mockResolvedValue(10000);
    start();
    act(() => toast.show("Push is deleted"));
    await act(async () => {});
    expect(ask).toHaveBeenCalledWith(4500);
    wait(9900);
    expect(screen.getByText("Push is deleted")).toBeTruthy();
    wait(100);
    expect(screen.queryByText("Push is deleted")).toBeNull();
  });

  test("a new one takes its place and gets its own time", () => {
    start();
    act(() => toast.show("Push is deleted"));
    wait(3000);
    act(() => toast.show("Pull is deleted"));
    expect(screen.queryByText("Push is deleted")).toBeNull();
    wait(4000);
    expect(screen.getByText("Pull is deleted")).toBeTruthy();
    wait(500);
    expect(screen.queryByText("Pull is deleted")).toBeNull();
  });

  test("needs its provider", () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(useToast)).toThrow("ToastProvider is missing");
  });
});

test.each([false, true])("Bands draws five lines, reduced motion %s", (reduced) => {
  if (reduced) reduceMotion();
  render(<Bands height={60} />);
  const lines = screen.UNSAFE_getAllByType(Path);
  expect(lines.map((line) => line.props.stroke)).toEqual([
    "#3f9fd1",
    "#0b7a4b",
    "#93bf2f",
    "#fbd13d",
    "#f39a2e",
  ]);
});

test("Icon has the 32 names of the prototype", () => {
  expect(Object.keys(ICONS)).toHaveLength(32);
});

test.each(Object.keys(ICONS) as IconName[])("Icon draws %s", (name) => {
  render(<Icon name={name} />);
  const shapes = [
    ...screen.UNSAFE_queryAllByType(Path),
    ...screen.UNSAFE_queryAllByType(Circle),
    ...screen.UNSAFE_queryAllByType(Rect),
  ];
  expect(shapes.length).toBeGreaterThan(0);
});
