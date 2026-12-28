import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { Circle, Path, Rect, Svg } from "react-native-svg";
import catalog from "../src/catalog/catalog.json";
import { Gear } from "../src/ui/Gear";
import { WelcomeArt } from "../src/ui/WelcomeArt";

const hidden = { includeHiddenElements: true };
const DRAWINGS = [
  ["barbell", "bar"],
  ["ez-bar", "ez"],
  ["trap-bar", "trap"],
  ["smith-machine", "smith"],
  ["dumbbell", "dumbbell"],
  ["kettlebell", "kettlebell"],
  ["cable-machine", "stack"],
  ["weight-plate", "plate"],
  ["medicine-ball", "ball"],
  ["resistance-band", "band"],
  ["pull-up-bar", "pullup"],
  ["dip-station", "dips"],
  ["gymnastic-rings", "rings"],
  ["ab-wheel", "wheel"],
] as const;

const drawn = () => screen.queryByTestId(/^gear-(?!move)/, hidden)?.props.testID.slice(5) ?? null;
const shapes = () =>
  screen.UNSAFE_queryAllByType(Rect).length +
  screen.UNSAFE_queryAllByType(Path).length +
  screen.UNSAFE_queryAllByType(Circle).length;
const moves = () =>
  screen
    .queryAllByTestId("gear-move", hidden)
    .map((layer) => StyleSheet.flatten(layer.props.style));
const offset = (style: ReturnType<typeof moves>[number]) =>
  (style.transform as Record<string, number | string>[]).some((step) =>
    Object.entries(step).some(([key, value]) =>
      key === "scaleX" ? value !== 1 : parseFloat(String(value)) !== 0,
    ),
  );

afterEach(() => jest.restoreAllMocks());

describe("the drawing of the equipment", () => {
  test.each(DRAWINGS)("of %s is %s", (word, kind) => {
    render(<Gear equipment={[word]} />);
    expect(drawn()).toBe(kind);
    expect(shapes()).toBeGreaterThan(0);
  });

  test("of the stack fits in its box, since Android cuts off the rest", () => {
    render(<Gear equipment={["machine"]} />);
    for (const { props } of screen.UNSAFE_getAllByType(Rect)) {
      expect(props.y + props.height).toBeLessThanOrEqual(120);
    }
  });

  test("of the stack has its cable whole while the stack rises", () => {
    render(<Gear equipment={["machine"]} />);
    const still = screen.UNSAFE_getAllByType(Svg)[0]!;
    const cable = still.findAllByType(Rect).filter(({ props }) => props.x === 78.5);
    expect(cable.map(({ props }) => [props.y, props.width, props.height, props.fill])).toEqual([
      [0, 3, 14, "#5f6267"],
    ]);
  });

  test("is the mat for an exercise without equipment, the last of the 15", () => {
    render(<Gear equipment={[]} />);
    expect(drawn()).toBe("mat");
    expect(shapes()).toBeGreaterThan(0);
  });

  test.each([
    ["machine", "stack"],
    ["suspension-trainer", "rings"],
  ])("of %s is that of %s", (word, kind) => {
    render(<Gear equipment={[word]} />);
    expect(drawn()).toBe(kind);
  });

  test("is that of the first word that has one", () => {
    render(<Gear equipment={["bench", "dumbbell", "pull-up-bar"]} />);
    expect(drawn()).toBe("dumbbell");
  });

  test("is nothing for an unknown word, also one that every object has", () => {
    render(<Gear equipment={["unicycle", "constructor"]} />);
    expect(screen.toJSON()).toBeNull();
  });

  test("is missing for these words of the catalog only", () => {
    const words = [...new Set(catalog.flatMap((exercise) => exercise.equipment))];
    const without = words.filter((word) => {
      const { unmount } = render(<Gear equipment={[word]} />);
      const none = screen.toJSON() === null;
      unmount();
      return none;
    });
    expect(without.sort()).toEqual(
      [
        ...["adjustable-bench", "arm-ergometer", "battle-rope", "bench", "bosu-ball", "box"],
        ...["elliptical", "foam-roller", "hyperextension-bench", "jump-rope", "preacher-bench"],
        ...["rowing-machine", "sandbag", "ski-erg", "sled", "sledgehammer", "stability-ball"],
        ...["stair-climber", "stationary-bike", "tire", "treadmill"],
      ].sort(),
    );
  });

  test("is skipped by a screen reader", () => {
    render(<Gear equipment={["barbell"]} />);
    expect(screen.queryByTestId("gear-bar")).toBeNull();
    const root = screen.getByTestId("gear-bar", hidden);
    expect(root.props.accessibilityElementsHidden).toBe(true);
    expect(root.props.importantForAccessibility).toBe("no-hide-descendants");
  });

  test("is larger when asked", () => {
    const width = () =>
      StyleSheet.flatten(screen.getByTestId("gear-bar", hidden).props.style).width as number;
    const small = render(<Gear equipment={["barbell"]} />);
    const before = width();
    small.unmount();
    render(<Gear equipment={["barbell"]} large />);
    expect(width()).toBeGreaterThan(before);
  });

  test("comes in with a spring", () => {
    const spring = jest.spyOn(Reanimated, "withSpring");
    render(<Gear equipment={["barbell"]} />);
    expect(moves()).toHaveLength(6);
    expect(moves().every(offset)).toBe(true);
    expect(moves().every((style) => style.opacity === 0)).toBe(true);
    expect(spring).toHaveBeenCalledTimes(6);
  });

  test.each([...DRAWINGS.map(([word]) => [word]), []])(
    "stands still with reduced motion: %s",
    (...equipment) => {
      jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
      const spring = jest.spyOn(Reanimated, "withSpring");
      render(<Gear equipment={equipment as string[]} />);
      expect(moves().length).toBeGreaterThan(0);
      expect(moves().some(offset)).toBe(false);
      expect(moves().every((style) => style.opacity === 1)).toBe(true);
      expect(spring).not.toHaveBeenCalled();
    },
  );
});

describe("the barbell", () => {
  const rects = () =>
    screen.UNSAFE_getAllByType(Rect).map(({ props }) => ({
      from: Number((props.x - 80).toFixed(2)),
      to: Number((props.x + props.width - 80).toFixed(2)),
      look: [props.y, props.height, props.rx, props.fill, props.stroke].join(),
    }));
  // Welcome also has the bands, whose fade is a rect without a place.
  const sorted = () =>
    rects()
      .filter((rect) => !Number.isNaN(rect.from))
      .map((rect) => JSON.stringify(rect))
      .sort();

  test("is the one of Welcome", () => {
    const welcome = render(<WelcomeArt />);
    const there = sorted();
    welcome.unmount();
    render(<Gear equipment={["barbell"]} />);
    expect(sorted()).toEqual(there);
  });

  test.each(["barbell", "ez-bar", "trap-bar", "smith-machine", "dumbbell"])(
    "and its like are the same on both sides: %s",
    (word) => {
      render(<Gear equipment={[word]} />);
      for (const { from, to, look } of rects()) {
        expect(rects()).toContainEqual({ from: 0 - to, to: 0 - from, look });
      }
    },
  );

  test("of the EZ bar bends the same way on both sides", () => {
    render(<Gear equipment={["ez-bar"]} />);
    const d: string = screen.UNSAFE_getByType(Path).props.d;
    expect(d).toBe("M-10 60H52L62 50L74 68H86L98 50L108 60H170");
  });
});
