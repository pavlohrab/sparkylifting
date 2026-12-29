import { act, fireEvent, render, renderHook, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import * as ReactNative from "react-native";
import { AccessibilityInfo, StyleSheet } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Circle, LinearGradient, Path, Rect, Stop, Svg } from "react-native-svg";
import { Bands } from "../src/ui/Bands";
import { Button } from "../src/ui/Button";
import { Icon, ICONS, type IconName } from "../src/ui/Icon";
import { Screen } from "../src/ui/Screen";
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

  test("stays 8 seconds when there is something to take back", () => {
    jest.spyOn(AccessibilityInfo, "getRecommendedTimeoutMillis").mockResolvedValue(0);
    start();
    act(() => toast.show("Bench removed.", { undo: jest.fn() }));
    wait(7900);
    expect(screen.queryByText("Bench removed.")).toBeTruthy();
    wait(200);
    expect(screen.queryByText("Bench removed.")).toBeNull();
  });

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
  // A touch goes through them.
  expect(screen.UNSAFE_getByType(Svg).props.pointerEvents).toBe("none");
  // With reduced motion they are all there at once.
  if (reduced)
    expect(lines.map((line) => line.props.animatedProps.strokeDashoffset)).toEqual([0, 0, 0, 0, 0]);
});

describe("Bands under the status bar", () => {
  const HEIGHT = 114;
  const bands = (top: number) => {
    render(
      <SafeAreaInsetsContext.Provider value={{ top, bottom: 0, left: 0, right: 0 }}>
        <Screen top="now">
          <Bands height={HEIGHT} />
        </Screen>
      </SafeAreaInsetsContext.Provider>,
    );
    const svg = screen.UNSAFE_getByType(Svg);
    const fade = screen.UNSAFE_getByType(Rect);
    const from = top + Number(styleOf(svg)?.marginTop ?? 0);
    const dp = HEIGHT / 120;
    const stops = screen
      .UNSAFE_getAllByType(Stop)
      .map(({ props }) => [from + props.offset * fade.props.height * dp, props.stopOpacity]);
    return { svg, fade, from, stops };
  };

  test.each([
    ["light", "#a9d8ef"],
    ["dark", "#1c5270"],
  ] as const)("fade into the color of the screen, %s", (scheme, now) => {
    jest.spyOn(ReactNative, "useColorScheme").mockReturnValue(scheme);
    const { svg, fade } = bands(24);
    const colors = screen.UNSAFE_getAllByType(Stop).map(({ props }) => props.stopColor);
    expect(new Set(colors)).toEqual(new Set([now]));
    expect(fade.props.fill).toBe(`url(#${screen.UNSAFE_getByType(LinearGradient).props.id})`);
    // What is drawn last lies on top.
    const drawn = svg.findAll(({ type }) => type === Path || type === Rect);
    expect(drawn).toHaveLength(6);
    expect(drawn[5]).toBe(fade);
    expect(fade.props).toMatchObject({ width: 210 });
  });

  test.each([0, 24, 36, 52, 60])("come softly out below a status bar of %i", (top) => {
    const { from, stops } = bands(top);
    // Nothing of them is behind the clock, whatever the height of the status bar.
    expect(from).toBeCloseTo(top);
    expect(stops.length).toBeGreaterThanOrEqual(5);
    expect(stops[0]).toEqual([expect.closeTo(top), 1]);
    expect(stops.at(-1)).toEqual([expect.closeTo(top + 28), 0]);
    const slopes = stops.slice(1).map(([y, opacity], i) => {
      const [before, was] = stops[i]!;
      return (was - opacity) / (y! - before!);
    });
    expect(Math.min(...slopes)).toBeGreaterThan(0);
    // Slow at both ends, so that nobody sees where it begins or ends.
    const steepest = Math.max(...slopes);
    expect(slopes[0]).toBeLessThan(steepest * 0.6);
    expect(slopes.at(-1)).toBeLessThan(steepest * 0.6);
  });

  test("have most of their area in full color, and the bottom of the orange one", () => {
    const { fade } = bands(24);
    const end = fade.props.height;
    let all = 0;
    let full = 0;
    let lowest = 0;
    for (const { props } of screen.UNSAFE_getAllByType(Path)) {
      const [x0, y0, x1, y1, x2, y2, x3, y3] = props.d.match(/-?\d+/g).map(Number);
      const at = (t: number, a: number, b: number, c: number, d: number) =>
        a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + d * t ** 3;
      lowest = 0; // the orange one is the last
      for (let i = 0; i < 400; i++) {
        const [x, y] = [at(i / 400, x0, x1, x2, x3), at(i / 400, y0, y1, y2, y3)];
        const dx = at((i + 1) / 400, x0, x1, x2, x3) - x;
        const dy = at((i + 1) / 400, y0, y1, y2, y3) - y;
        const long = Math.hypot(dx, dy);
        for (let side = -6.5; side <= 6.5; side++) {
          const [px, py] = [x - (side * dy) / long, y + (side * dx) / long];
          if (px > 210 || py < 0) continue;
          all += long;
          if (py >= end) full += long;
          if (px < 200) lowest = Math.max(lowest, py);
        }
      }
    }
    expect(lowest).toBeGreaterThan(end);
    expect(full / all).toBeGreaterThanOrEqual(0.6);
  });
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
