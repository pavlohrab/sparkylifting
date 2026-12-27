import type { BottomSheetModalProps } from "@gorhom/bottom-sheet";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { useState } from "react";
import { AccessibilityInfo, BackHandler, StyleSheet, Text } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Circle, Path, Rect } from "react-native-svg";
import { Bands } from "../src/ui/Bands";
import { Button } from "../src/ui/Button";
import { Icon, ICONS, type IconName } from "../src/ui/Icon";
import { Sheet } from "../src/ui/Sheet";
import { ToastProvider, useToast } from "../src/ui/Toast";

const mockSheet: { props?: BottomSheetModalProps; present: jest.Mock; dismiss: jest.Mock } = {
  present: jest.fn(),
  dismiss: jest.fn(),
};

jest.mock("@gorhom/bottom-sheet", () => {
  const { useImperativeHandle } = jest.requireActual("react");
  const { ScrollView } = jest.requireActual("react-native");
  return {
    __esModule: true,
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ScrollView,
    BottomSheetModal: (props: BottomSheetModalProps & { ref: unknown }) => {
      useImperativeHandle(props.ref, () => mockSheet);
      mockSheet.props = props;
      return props.children;
    },
  };
});

const reduceMotion = () => jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
const styleOf = (element: { props: { style?: unknown } }) =>
  StyleSheet.flatten(element.props.style as object) as Record<string, unknown>;

afterEach(() => {
  jest.restoreAllMocks();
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
  const sheet = (open: boolean, onClose = jest.fn()) => (
    <Sheet title="Your plan" open={open} onClose={onClose} footer={<Text>Done</Text>}>
      <Text>Days a week</Text>
    </Sheet>
  );
  /** A screen that closes its sheet when it is asked to. */
  function Screen({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(true);
    return sheet(
      open,
      jest.fn(() => {
        onClose();
        setOpen(false);
      }),
    );
  }

  test("draws nothing while it is closed", () => {
    render(sheet(false));
    expect(screen.queryByText("Your plan")).toBeNull();
    expect(screen.queryByText("Days a week")).toBeNull();
  });

  test("opens with its title, content and footer", () => {
    mockSheet.present.mockClear();
    render(sheet(true));
    expect(mockSheet.present).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("header", { name: "Your plan" })).toBeTruthy();
    expect(screen.getByText("Days a week")).toBeTruthy();
    expect(screen.getByText("Done")).toBeTruthy();
  });

  test("the close button is easy to hit and closes once", () => {
    const onClose = jest.fn();
    render(sheet(true, onClose));
    const close = screen.getByRole("button", { name: "Close" });
    expect(styleOf(close).minHeight).toBeGreaterThanOrEqual(44);
    fireEvent.press(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a swipe or a tap beside it closes once, as soon as it starts to leave", () => {
    const onClose = jest.fn();
    render(sheet(true, onClose));
    act(() => mockSheet.props?.onAnimate?.(-1, 0, 900, 400));
    expect(onClose).not.toHaveBeenCalled();
    act(() => mockSheet.props?.onAnimate?.(0, -1, 400, 900));
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => mockSheet.props?.onDismiss?.());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a swipe before it is fully open closes once", () => {
    const onClose = jest.fn();
    render(sheet(true, onClose));
    act(() => mockSheet.props?.onDismiss?.());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("the end of the animation doesn't close a second time", () => {
    const onClose = jest.fn();
    render(<Screen onClose={onClose} />);
    const last = mockSheet.props;
    fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Your plan")).toBeNull();
    act(() => last?.onDismiss?.());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("the back button closes it, and is free again afterwards", () => {
    const remove = jest.fn();
    const listen = jest.spyOn(BackHandler, "addEventListener").mockReturnValue({ remove });
    const onClose = jest.fn();
    render(sheet(true, jest.fn()));
    screen.rerender(sheet(true, onClose));
    expect(listen).toHaveBeenCalledTimes(1);
    expect(listen.mock.calls[0]?.[0]).toBe("hardwareBackPress");
    expect(listen.mock.calls[0]?.[1]({ type: "hardwareBackPress", timeStamp: 0 })).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
    screen.rerender(sheet(false, onClose));
    expect(remove).toHaveBeenCalledTimes(1);
  });

  test("slides in, and is there at once with reduced motion", () => {
    render(sheet(true));
    expect(mockSheet.props?.animateOnMount).toBe(true);
    screen.unmount();
    reduceMotion();
    render(sheet(true));
    expect(mockSheet.props?.animateOnMount).toBe(false);
  });
});

describe("Toast", () => {
  let toast: ReturnType<typeof useToast>;
  function Grab() {
    toast = useToast();
    return null;
  }
  const start = () => {
    jest.useFakeTimers();
    const insets = { top: 24, bottom: 30, left: 0, right: 0 };
    render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <ToastProvider>
          <Grab />
        </ToastProvider>
      </SafeAreaInsetsContext.Provider>,
    );
  };
  const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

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
