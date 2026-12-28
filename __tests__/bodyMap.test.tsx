import { fireEvent, render, screen } from "@testing-library/react-native";
import { readFileSync } from "fs";
import { join } from "path";
import * as ReactNative from "react-native";
import { StyleSheet } from "react-native";
import { Path } from "react-native-svg";
import { MUSCLES, type Muscle } from "../src/catalog/types";
import { BodyMap, NOT_ON_BODY, type BodyLevels } from "../src/ui/BodyMap";
import { BODY } from "../src/ui/bodyPaths";

const RED = "#e2382b";
const ORANGE = "#f79a4b";
const PLAIN = "#d5e4ec";

const paint = (region: string) => {
  const path = screen.UNSAFE_getAllByType(Path).find(({ props }) => props.testID === region);
  return { fill: path?.props.fill, fillOpacity: path?.props.fillOpacity };
};
const fillOf = (region: string) => paint(region).fill;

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
    ["front-delts", RED, PLAIN],
    ["rear-delts", PLAIN, RED],
    ["side-delts", RED, RED],
    ["rotator-cuff", PLAIN, RED],
  ])("%s", (muscle, front, back) => {
    render(<BodyMap levels={{ [muscle]: "main" }} />);
    expect([fillOf("front front-delts"), fillOf("back rear-delts")]).toEqual([front, back]);
  });

  test("a muscle on both sides has its color on both", () => {
    render(<BodyMap levels={{ calves: "helping" }} />);
    expect([fillOf("front calves"), fillOf("back calves")]).toEqual([ORANGE, ORANGE]);
  });

  test.each<[string, BodyLevels]>([
    ["first", { "front-delts": "main", "side-delts": "helping" }],
    ["last", { "side-delts": "helping", "front-delts": "main" }],
  ])("in a shared region the stronger one wins, named %s", (_, levels) => {
    render(<BodyMap levels={levels} />);
    expect([fillOf("front front-delts"), fillOf("back rear-delts")]).toEqual([RED, ORANGE]);
  });

  test("low and ok are lighter reds", () => {
    render(<BodyMap levels={{ chest: "low", quads: "ok", abs: "main" }} />);
    expect(paint("front chest")).toEqual({ fill: RED, fillOpacity: 0.32 });
    expect(paint("front quads")).toEqual({ fill: RED, fillOpacity: 0.65 });
    expect(paint("front abs")).toEqual({ fill: RED, fillOpacity: 1 });
  });

  test("dark has its own", () => {
    jest.spyOn(ReactNative, "useColorScheme").mockReturnValue("dark");
    render(<BodyMap levels={{ chest: "main", triceps: "helping" }} />);
    expect(["front chest", "back triceps", "front abs"].map(fillOf)).toEqual([
      "#f0564a",
      "#f5a460",
      "#37586b",
    ]);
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

  test("gets a button for each muscle, and its press needs no place", () => {
    const onPress = pick({ chest: "main" });
    fireEvent.press(screen.getByRole("button", { name: "Chest", value: { text: "Main" } }));
    fireEvent.press(screen.getByRole("button", { name: "Rear Delts" }));
    fireEvent.press(screen.getByRole("button", { name: "Calves, front" }));
    fireEvent.press(screen.getByRole("button", { name: "Calves, back" }), { nativeEvent: {} });
    expect(onPress.mock.calls).toEqual([
      ["chest", "front"],
      ["rear-delts", "back"],
      ["calves", "front"],
      ["calves", "back"],
    ]);
    const regions = [BODY.front, BODY.back].flatMap((side) => Object.keys(side.muscles));
    expect(screen.getAllByRole("button")).toHaveLength(regions.length);
  });
});

describe("a tap", () => {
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
    ["next to the calf", 40, 370, "calves", "front"],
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
    tap(115, 480, 535); // the feet are 50 below the calves
    expect(onPress).not.toHaveBeenCalled();
    tap(46, 370, 535); // the edge of the calf is at 70
    expect(onPress).not.toHaveBeenCalled();
    tap(50, 370, 535);
    expect(onPress.mock.calls).toEqual([["calves", "front"]]);
  });
});
