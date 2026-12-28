import { render, screen } from "@testing-library/react-native";
import { StyleSheet, useColorScheme } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { Circle, Path, Rect, Svg } from "react-native-svg";
import { byId, CATALOG } from "../src/catalog/types";
import { gearOf, type GearKind } from "../src/core/gear";
import { Gear } from "../src/ui/Gear";
import { WelcomeArt } from "../src/ui/WelcomeArt";

jest.mock("react-native/Libraries/Utilities/useColorScheme", () => ({
  __esModule: true,
  default: jest.fn(() => "light"),
}));

const hidden = { includeHiddenElements: true };
/** The exercises of each drawing in the catalog. */
const COUNTS = {
  bar: 139,
  dumbbell: 180,
  stack: 172,
  mat: 118,
  band: 71,
  kettlebell: 51,
  pullup: 44,
  smith: 42,
  plate: 34,
  rings: 27,
  ez: 20,
  ball: 12,
  dips: 12,
  trap: 4,
  wheel: 3,
  null: 228,
};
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

const kinds: GearKind[] = [...DRAWINGS.map(([, kind]) => kind), "mat"];
const of = (id: string) => gearOf(byId(id)!);
const withWords = (...equipment: string[]) => gearOf({ ...byId("running")!, equipment });

afterEach(() => {
  jest.restoreAllMocks();
  jest.mocked(useColorScheme).mockReturnValue("light");
});

describe("which drawing an exercise shows", () => {
  test.each<readonly [string, string]>([
    ...DRAWINGS,
    ["machine", "stack"],
    ["suspension-trainer", "rings"],
  ])("with %s is %s", (word, kind) => {
    expect(withWords(word)).toBe(kind);
  });

  test("is that of the first word that has one", () => {
    expect(withWords("bench", "dumbbell", "pull-up-bar")).toBe("dumbbell");
  });

  test("is nothing for an unknown word, also one that every object has", () => {
    expect(withWords("unicycle", "constructor")).toBeNull();
  });

  test("is missing for these words of the catalog only", () => {
    const words = [...new Set(CATALOG.flatMap((exercise) => exercise.equipment))];
    expect(words.filter((word) => withWords(word) === null).sort()).toEqual(
      [
        ...["adjustable-bench", "arm-ergometer", "battle-rope", "bench", "bosu-ball", "box"],
        ...["elliptical", "foam-roller", "hyperextension-bench", "jump-rope", "preacher-bench"],
        ...["rowing-machine", "sandbag", "ski-erg", "sled", "sledgehammer", "stability-ball"],
        ...["stair-climber", "stationary-bike", "tire", "treadmill"],
      ].sort(),
    );
  });

  test.each([
    "leg-press",
    "single-leg-press",
    "wide-stance-leg-press",
    "alternating-leg-press",
    "leg-press-calf-raise",
    "single-leg-leg-press-calf-raise",
    "hack-squat",
    "close-stance-hack-squat",
    "hack-squat-calf-raise",
    "single-leg-hack-squat-calf-raise",
    "pendulum-squat",
    "belt-squat",
    "machine-t-bar-row",
    "machine-reverse-grip-t-bar-row",
  ])("is the weight plate for a machine loaded with plates: %s", (id) => {
    expect(of(id)).toBe("plate");
  });

  test.each([
    "running",
    "walking",
    "sprint",
    "swimming",
    "stair-climbing",
    "stair-running",
    "rope-climb",
    "a-skip",
    "bodyweight-squat",
    "burpee",
    "wall-sit",
    "sit-to-stand",
    "ankle-circle",
    "neck-rotation",
    "bear-crawl",
    "crab-walk",
    "handstand",
    "handstand-push-up",
    "sliding-leg-curl",
    "stalder-press",
  ])("is nothing without equipment off the floor: %s", (id) => {
    expect(of(id)).toBeNull();
  });

  test.each([
    "crunch",
    "push-up",
    "plank",
    "cat-cow",
    "kneeling-plank",
    "childs-pose",
    "butterfly-stretch",
    "russian-twist",
    "l-sit",
    "cross-body-mountain-climber",
    "rocking-frog-stretch",
  ])("is the mat without equipment on the floor: %s", (id) => {
    expect(of(id)).toBe("mat");
  });

  test("counts so over the whole catalog", () => {
    const counts: Record<string, number> = {};
    for (const exercise of CATALOG) {
      const kind = String(gearOf(exercise));
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    expect(CATALOG).toHaveLength(1157);
    expect(counts).toEqual(COUNTS);
  });
});

describe("the drawing of the equipment", () => {
  test.each(kinds)("of %s draws", (kind) => {
    render(<Gear kind={kind} />);
    expect(screen.getByTestId(`gear-${kind}`, hidden)).toBeTruthy();
    expect(shapes()).toBeGreaterThan(0);
  });

  test("of the stack fits in its box, since Android cuts off the rest", () => {
    render(<Gear kind="stack" />);
    for (const { props } of screen.UNSAFE_getAllByType(Rect)) {
      expect(props.y + props.height).toBeLessThanOrEqual(120);
    }
  });

  // The highest and the lowest point of each drawing, in its own units.
  test.each<[GearKind, number, number]>([
    ["mat", 67, 102],
    ["ball", 24, 108],
    ["wheel", 28, 104],
    ["dips", 26, 112],
    ["pullup", 0, 100],
    ["rings", 0, 102],
    ["kettlebell", 6, 108],
    ["bar", 9, 111],
    ["stack", 0, 120],
  ])("of %s stands on the middle of its box, and all its parts with it", (kind, top, bottom) => {
    render(<Gear kind={kind} />);
    for (const { props } of screen.UNSAFE_getAllByType(Svg)) {
      const [, from, , height] = String(props.viewBox).split(" ").map(Number);
      expect(Math.abs(from! + height! / 2 - (top + bottom) / 2)).toBeLessThanOrEqual(0.5);
    }
  });

  test("of the mat stretches around its own middle", () => {
    render(<Gear kind="mat" />);
    // 93 in the drawing is 68.5 in the box, and the box is drawn at half its size.
    expect(moves()[0]!.transformOrigin).toEqual([12, 34.25, 0]);
  });

  test("is skipped by a screen reader", () => {
    render(<Gear kind="bar" />);
    expect(screen.queryByTestId("gear-bar")).toBeNull();
    const root = screen.getByTestId("gear-bar", hidden);
    expect(root.props.accessibilityElementsHidden).toBe(true);
    expect(root.props.importantForAccessibility).toBe("no-hide-descendants");
  });

  test("is larger when asked", () => {
    const width = () =>
      StyleSheet.flatten(screen.getByTestId("gear-bar", hidden).props.style).width as number;
    const small = render(<Gear kind="bar" />);
    const before = width();
    small.unmount();
    render(<Gear kind="bar" large />);
    expect(width()).toBeGreaterThan(before);
  });

  test("of the stack has its cable whole while the stack rises", () => {
    render(<Gear kind="stack" />);
    const still = screen.UNSAFE_getAllByType(Svg)[0]!;
    const cable = still.findAllByType(Rect).filter(({ props }) => props.x === 78.5);
    expect(cable.map(({ props }) => [props.y, props.width, props.height, props.fill])).toEqual([
      [0, 3, 14, "#5f6267"],
    ]);
  });

  test.each([
    ["ez", ["#1b8a4d", "#eceff3"]],
    ["trap", ["#1257c9"]],
  ] as const)("of the %s bar has plates of these colors", (kind, colors) => {
    render(<Gear kind={kind} />);
    const plates = screen.UNSAFE_getAllByType(Rect).filter(({ props }) => props.rx === 4);
    expect([...new Set(plates.map(({ props }) => props.fill))]).toEqual(colors);
  });

  test("has a light ring around the black parts in the dark", () => {
    const strokes = () => screen.UNSAFE_getAllByType(Circle).map(({ props }) => props.stroke);
    const light = render(<Gear kind="ball" />);
    expect(strokes()).not.toContain("rgba(255,255,255,.4)");
    light.unmount();
    jest.mocked(useColorScheme).mockReturnValue("dark");
    render(<Gear kind="ball" />);
    expect(strokes()).toContain("rgba(255,255,255,.4)");
  });

  test("brings its plates one after the other", () => {
    const delay = jest.spyOn(Reanimated, "withDelay");
    render(<Gear kind="bar" />);
    expect(delay.mock.calls.map(([ms]) => ms)).toEqual([0, 70, 140, 0, 70, 140]);
  });

  test.each([
    [false, 35],
    [true, 84],
  ])("starts farther out when large: %s", (large, far) => {
    render(<Gear kind="bar" large={large} />);
    expect(moves()[0]!.transform).toEqual([{ translateX: far }]);
  });

  test("comes in with a spring", () => {
    const spring = jest.spyOn(Reanimated, "withSpring");
    render(<Gear kind="bar" />);
    expect(moves()).toHaveLength(6);
    expect(moves().every(offset)).toBe(true);
    expect(moves().every((style) => style.opacity === 0)).toBe(true);
    expect(spring).toHaveBeenCalledTimes(6);
  });

  test.each(kinds)("stands still with reduced motion: %s", (kind) => {
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    const spring = jest.spyOn(Reanimated, "withSpring");
    render(<Gear kind={kind} />);
    expect(moves().length).toBeGreaterThan(0);
    expect(moves().some(offset)).toBe(false);
    expect(moves().every((style) => style.opacity === 1)).toBe(true);
    expect(spring).not.toHaveBeenCalled();
  });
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
    render(<Gear kind="bar" />);
    expect(sorted()).toEqual(there);
  });

  test.each(["bar", "ez", "trap", "smith", "dumbbell"] as const)(
    "and its like are the same on both sides: %s",
    (kind) => {
      render(<Gear kind={kind} />);
      for (const { from, to, look } of rects()) {
        expect(rects()).toContainEqual({ from: 0 - to, to: 0 - from, look });
      }
    },
  );

  test("of the EZ bar bends the same way on both sides", () => {
    render(<Gear kind="ez" />);
    const d: string = screen.UNSAFE_getByType(Path).props.d;
    expect(d).toBe("M-10 60H52L62 50L74 68H86L98 50L108 60H170");
  });
});
