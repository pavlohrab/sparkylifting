import { fireEvent, render, screen } from "@testing-library/react-native";
import { readFileSync } from "fs";
import { join } from "path";
import * as ReactNative from "react-native";
import { StyleSheet } from "react-native";
import { Path } from "react-native-svg";
import { MUSCLES, type Muscle } from "../src/catalog/types";
import { BodyMap, NOT_ON_BODY, type BodyLevels } from "../src/ui/BodyMap";
import { BODY } from "../src/ui/bodyPaths";

const MAIN = "#bd2618";
const HELPING = "#f79a4b";
const PLAIN = "#d5e4ec";

const paint = (region: string) => {
  const path = screen.UNSAFE_getAllByType(Path).find(({ props }) => props.testID === region);
  return { fill: path?.props.fill, fillOpacity: path?.props.fillOpacity };
};
const fillOf = (region: string) => paint(region).fill;

/** WCAG relative luminance of a `#rrggbb` color over the body. */
function luminance(hex: string, opacity: number, under: string): number {
  const channels = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const below = channels(under);
  const [r = 0, g = 0, b = 0] = channels(hex).map((value, i) => {
    const v = (value * opacity + below[i]! * (1 - opacity)) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** 288 is what a phone of 320 wide leaves. */
function pick(levels: BodyLevels = {}, width = 288) {
  const onPress = jest.fn();
  render(<BodyMap levels={levels} onPress={onPress} />);
  const layout = { x: 0, y: 0, width, height: (width * 462) / 535 };
  fireEvent(screen.getByTestId("body"), "layout", { nativeEvent: { layout } });
  return onPress;
}
/** A tap at a point of the drawing. */
const tap = (x: number, y: number, width = 288) =>
  fireEvent.press(screen.getByTestId("body-tap"), {
    nativeEvent: { locationX: (x * width) / 535, locationY: (y * width) / 535 },
  });

afterEach(() => jest.restoreAllMocks());

describe("the regions", () => {
  test("every muscle has a region or is in NOT_ON_BODY, and never both", () => {
    const drawn = [...Object.keys(BODY.front.muscles), ...Object.keys(BODY.back.muscles)];
    expect([...new Set(drawn), ...NOT_ON_BODY].sort()).toEqual([...MUSCLES].sort());
  });

  test("the ones without a region", () => {
    expect(NOT_ON_BODY).toEqual(["serratus", "side-delts", "rotator-cuff", "hip-flexors", "neck"]);
  });

  test("the outline is a path of its own, or the head and hands become holes in it", () => {
    render(<BodyMap levels={{}} />);
    const drawn = screen.UNSAFE_getAllByType(Path).map(({ props }) => props.d);
    for (const { outline, rest } of Object.values(BODY)) {
      expect(outline.match(/M/g)).toHaveLength(1);
      expect(drawn.indexOf(outline)).toBeGreaterThanOrEqual(0);
      expect(drawn.indexOf(rest)).toBeGreaterThan(drawn.indexOf(outline));
    }
  });

  test("the paths have at most one decimal and stay small", () => {
    const file = readFileSync(join(__dirname, "../src/ui/bodyPaths.ts"), "utf8");
    const paths = Object.values(BODY).flatMap((side) => [
      side.outline,
      side.rest,
      ...Object.values(side.muscles),
    ]);
    expect(paths.filter((d) => /\.\d\d/.test(d))).toEqual([]);
    expect(file.length).toBeLessThan(40_000);
  });
});

describe("the colors", () => {
  test.each<[Muscle, string, string]>([
    ["front-delts", MAIN, PLAIN],
    ["rear-delts", PLAIN, MAIN],
    ["side-delts", MAIN, MAIN],
    ["rotator-cuff", PLAIN, MAIN],
  ])("%s", (muscle, front, back) => {
    render(<BodyMap levels={{ [muscle]: "main" }} />);
    expect([fillOf("front front-delts"), fillOf("back rear-delts")]).toEqual([front, back]);
  });

  test("a muscle on both sides has its color on both", () => {
    render(<BodyMap levels={{ forearms: "helping" }} />);
    expect([fillOf("front forearms"), fillOf("back forearms")]).toEqual([HELPING, HELPING]);
  });

  test.each<[string, BodyLevels]>([
    ["first", { "front-delts": "main", "side-delts": "helping" }],
    ["last", { "side-delts": "helping", "front-delts": "main" }],
  ])("in a shared region the stronger one wins, named %s", (_, levels) => {
    render(<BodyMap levels={levels} />);
    expect([fillOf("front front-delts"), fillOf("back rear-delts")]).toEqual([MAIN, HELPING]);
  });

  const colored = () =>
    screen
      .UNSAFE_getAllByType(Path)
      .filter(({ props }) => props.testID && props.fill !== PLAIN)
      .map(({ props }) => props.testID)
      .sort();

  test.each<[Muscle, string[]]>([
    ["serratus", []],
    ["adductors", ["front adductors"]],
    ["abductors", ["back abductors"]],
    ["quads", ["front quads"]],
    ["glutes", ["back glutes"]],
    ["lats", ["back lats"]],
    ["obliques", ["back obliques", "front obliques"]],
    ["shins", ["front shins"]],
    ["calves", ["back calves"]],
  ])("%s colors only where it lies", (muscle, regions) => {
    render(<BodyMap levels={{ [muscle]: "main" }} />);
    expect(colored()).toEqual(regions);
  });

  test.each(["light", "dark"] as const)("in %s the levels differ in brightness", (scheme) => {
    jest.spyOn(ReactNative, "useColorScheme").mockReturnValue(scheme);
    render(<BodyMap levels={{ chest: "low", quads: "ok", abs: "main", lats: "helping" }} />);
    const body = luminance(fillOf("front biceps"), 1, "#000000");
    const [low, ok, main, helping] = ["front chest", "front quads", "front abs", "back lats"].map(
      (region) => {
        const { fill, fillOpacity = 1 } = paint(region);
        return luminance(fill, fillOpacity, fillOf("front biceps"));
      },
    );
    for (const level of [low, ok, main, helping]) {
      expect(contrast(level!, body)).toBeGreaterThanOrEqual(1.6);
    }
    const sorted = [low!, ok!, main!, helping!].sort((a, b) => a - b);
    sorted.slice(1).forEach((each, i) => {
      expect(contrast(each, sorted[i]!)).toBeGreaterThanOrEqual(1.3);
    });
  });

  test("dark has its own", () => {
    jest.spyOn(ReactNative, "useColorScheme").mockReturnValue("dark");
    render(<BodyMap levels={{ chest: "main", triceps: "helping" }} />);
    expect(["front chest", "back triceps", "front abs"].map(fillOf)).toEqual([
      "#ff8a80",
      "#ffc08a",
      "#37586b",
    ]);
  });

  test("an unchanged figure is not drawn again when its parent is", () => {
    const scheme = jest.spyOn(ReactNative, "useColorScheme");
    const levels: BodyLevels = { chest: "main" };
    const { rerender } = render(<BodyMap levels={levels} />);
    const drawn = scheme.mock.calls.length;
    rerender(<BodyMap levels={levels} />);
    expect(scheme.mock.calls.length).toBe(drawn);
  });
});

describe("a screen reader", () => {
  test.each<[string, BodyLevels]>([
    [
      "Main: chest. Helping: front delts, triceps.",
      { "front-delts": "helping", chest: "main", triceps: "helping" },
    ],
    ["Main: neck.", { neck: "main" }],
    ["OK: quads. Low: abs.", { abs: "low", quads: "ok" }],
    ["Front and back of the body", {}],
  ])("hears %s", (sentence, levels) => {
    render(<BodyMap levels={levels} />);
    expect(screen.getByRole("image", { name: sentence })).toBeOnTheScreen();
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.queryByTestId("body-tap")).toBeNull();
  });

  test("a button says only the level of its own muscle", () => {
    pick({ "side-delts": "main" });
    const button = screen.getByRole("button", { name: "Front Delts" });
    expect(button.props.accessibilityValue?.text).toBeUndefined();
  });

  test("gets a button for each muscle, and its press needs no place", () => {
    const onPress = pick({ chest: "main" });
    fireEvent.press(screen.getByRole("button", { name: "Chest", value: { text: "Main" } }));
    fireEvent.press(screen.getByRole("button", { name: "Rear Delts" }));
    fireEvent.press(screen.getByRole("button", { name: "Shins" }));
    fireEvent.press(screen.getByRole("button", { name: "Calves" }), { nativeEvent: {} });
    expect(onPress.mock.calls).toEqual([
      ["chest", "front"],
      ["rear-delts", "back"],
      ["shins", "front"],
      ["calves", "back"],
    ]);
    const regions = [BODY.front, BODY.back].flatMap((side) => Object.keys(side.muscles));
    expect(screen.getAllByRole("button")).toHaveLength(regions.length);
  });
});

/** One point inside each region, in the units of the drawing. */
const POINTS: ["front" | "back", Muscle, number, number][] = [
  ["front", "traps", 134, 78],
  ["front", "front-delts", 163, 99],
  ["front", "chest", 96, 105],
  ["front", "biceps", 56, 130],
  ["front", "forearms", 40, 175],
  ["front", "abs", 124, 168],
  ["front", "obliques", 86, 131],
  ["front", "adductors", 129, 232],
  ["front", "quads", 144, 268],
  ["front", "shins", 77, 376],
  ["back", "traps", 412, 67],
  ["back", "rear-delts", 364, 95],
  ["back", "upper-back", 397, 91],
  ["back", "lats", 385, 128],
  ["back", "lower-back", 400, 165],
  ["back", "obliques", 376, 173],
  ["back", "triceps", 349, 145],
  ["back", "forearms", 489, 179],
  ["back", "glutes", 430, 217],
  ["back", "abductors", 438, 180],
  ["back", "hamstrings", 446, 254],
  ["back", "calves", 434, 365],
];

describe("a tap", () => {
  test("has a point here for each region", () => {
    const regions = (["front", "back"] as const).flatMap((side) =>
      Object.keys(BODY[side].muscles).map((muscle) => `${side} ${muscle}`),
    );
    expect(POINTS.map(([side, muscle]) => `${side} ${muscle}`).sort()).toEqual(regions.sort());
  });

  test.each(POINTS)("on the %s %s", (side, muscle, x, y) => {
    const onPress = pick();
    tap(x, y);
    expect(onPress.mock.calls).toEqual([[muscle, side]]);
  });

  test("the buttons come from the largest to the smallest", () => {
    pick();
    const names = screen.getAllByRole("button").map(({ props }) => props.accessibilityLabel);
    expect(names).toEqual([
      "Quads",
      "Forearms, back",
      "Forearms, front",
      "Hamstrings",
      "Shins",
      "Calves",
      "Biceps",
      "Obliques, front",
      "Triceps",
      "Lats",
      "Hip Adductors",
      "Upper Back",
      "Front Delts",
      "Glutes",
      "Abs",
      "Rear Delts",
      "Lower Back",
      "Chest",
      "Traps, back",
      "Hip Abductors",
      "Traps, front",
      "Obliques, back",
    ]);
  });

  test.each([288, 380, 126])("every button is at least 44 by 44, at %s wide", (width) => {
    pick({}, width);
    for (const button of screen.getAllByRole("button")) {
      const size = StyleSheet.flatten(button.props.style);
      expect(size.width).toBeGreaterThanOrEqual(44);
      expect(size.height).toBeGreaterThanOrEqual(44);
    }
  });

  test.each<[string, number, number, Muscle, string]>([
    ["the left biceps", 55, 140, "biceps", "front"],
    ["the right biceps", 175, 140, "biceps", "front"],
    ["the neck of the back", 411, 65, "traps", "back"],
    ["between the shoulder blades", 400, 95, "upper-back", "back"],
    ["just above the small front traps", 90, 66, "traps", "front"],
    ["next to the shin", 40, 370, "shins", "front"],
    ["the skin beside the triceps", 497, 125, "triceps", "back"],
  ])("on %s", (_, x, y, muscle, side) => {
    const onPress = pick();
    tap(x, y);
    expect(onPress.mock.calls).toEqual([[muscle, side]]);
  });

  test("where the box of another muscle lies gives the muscle under the finger", () => {
    const onPress = pick();
    const box = screen.getByRole("button", { name: "Biceps" });
    const { left, top } = StyleSheet.flatten(box.props.style);
    const at = (x: number, y: number) => ({
      nativeEvent: { locationX: (x * 288) / 535 - left, locationY: (y * 288) / 535 - top },
    });
    fireEvent.press(box, at(105, 130));
    expect(onPress.mock.calls).toEqual([["abs", "front"]]);
  });

  test("reaches 22 px from the edge, at any size", () => {
    const onPress = pick({}, 535);
    tap(115, 480, 535); // the feet are 50 below the shins
    expect(onPress).not.toHaveBeenCalled();
    tap(46, 370, 535); // the edge of the shin is at 70
    expect(onPress).not.toHaveBeenCalled();
    tap(50, 370, 535);
    expect(onPress.mock.calls).toEqual([["shins", "front"]]);
  });
});
