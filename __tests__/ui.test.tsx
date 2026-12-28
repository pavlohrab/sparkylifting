import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { AccessibilityInfo, StyleSheet } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Circle, Path, Rect, Svg } from "react-native-svg";
import { Bands } from "../src/ui/Bands";
import { Button } from "../src/ui/Button";
import { Icon, ICONS, type IconName } from "../src/ui/Icon";
import { ToastProvider, useToast } from "../src/ui/Toast";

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

test.each([24, 48])("Bands stays below a status bar of %i", (top) => {
  render(
    <SafeAreaInsetsContext.Provider value={{ top, bottom: 0, left: 0, right: 0 }}>
      <Bands height={114} />
    </SafeAreaInsetsContext.Provider>,
  );
  expect(styleOf(screen.UNSAFE_getByType(Svg))).toMatchObject({
    position: "absolute",
    top,
    right: 0,
  });
  for (const { props } of screen.UNSAFE_getAllByType(Path)) {
    const numbers = props.d.match(/-?[\d.]+/g).map(Number);
    // A curve stays within its points, and half of its width is around it.
    const highest = Math.min(...numbers.filter((_: number, i: number) => i % 2 === 1));
    expect(highest - props.strokeWidth / 2).toBeGreaterThanOrEqual(0);
    // It comes in from outside the right edge, and its other end is round.
    expect(numbers[0] - props.strokeWidth / 2).toBeGreaterThan(210);
    expect(props.strokeLinecap).toBe("round");
  }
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
