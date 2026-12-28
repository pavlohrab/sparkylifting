import { memo, useState } from "react";
import { Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { Path, Svg } from "react-native-svg";
import { MUSCLE_NAME } from "../catalog/labels";
import { MUSCLES, type Muscle } from "../catalog/types";
import { SIZE, useTheme } from "../theme";
import { BODY } from "./bodyPaths";

type Side = "front" | "back";
/** A half of the person's own body. */
type Half = "left" | "right";
const HALVES: Half[] = ["left", "right"];
/**
 * `low` and `ok` are for the sets of a week, and `main` is then the goal. `little`, `some` and `lot`
 * are for a week of all sports. The others say what the body is like today, and never stand next to
 * the sets.
 */
type Today = "injury" | "hurt" | "back" | "sore" | "tired" | "main" | "helping";
type Level = Today | "low" | "ok" | "little" | "some" | "lot";
export type BodyLevels = Partial<Record<Muscle, Level>>;
/** The levels of the left and of the right half. */
export type SidedLevels = Record<Half, BodyLevels>;

/** From strong to weak. The stronger one wins in a region that muscles share. */
const LEVELS = [
  ...(["injury", "hurt", "back", "sore", "tired", "main", "helping", "ok", "low"] as const),
  ...(["lot", "some", "little"] as const),
];
const LEVEL_NAME: Record<Level, string> = {
  injury: "Injured",
  hurt: "Hurts",
  back: "Just healed",
  sore: "Sore",
  tired: "May not be rested",
  main: "Main",
  helping: "Helping",
  ok: "OK",
  low: "Low",
  lot: "A lot",
  some: "Some",
  little: "A little",
};
/** They differ in brightness too, for eyes that don't tell red from orange. */
const PAINT = {
  injury: "red",
  hurt: "red",
  back: "actionSoft",
  sore: "actionSoft",
  tired: "timer",
  main: "redInk",
  helping: "bodyHelping",
  ok: "red",
  low: "bodyLow",
  lot: "level3",
  some: "level2",
  little: "level1",
} as const;

/** Muscles without a region of their own color the region they lie in. */
const SHARES: Partial<Record<Muscle, `${Side} ${Muscle}`[]>> = {
  "side-delts": ["front front-delts", "back rear-delts"],
  "rotator-cuff": ["back rear-delts"],
};

const WIDTH = 535;
const HEIGHT = 462;

const REGIONS = (["front", "back"] as const).flatMap((side) =>
  MUSCLES.flatMap((muscle) => {
    const d = BODY[side].muscles[muscle];
    return d === undefined ? [] : [{ side, muscle, d }];
  }),
);
type Region = (typeof REGIONS)[number];

/** Muscles that can't be tapped on the figure. A screen shows them in a row under it. */
export const NOT_ON_BODY: readonly Muscle[] = MUSCLES.filter(
  (muscle) => !REGIONS.some((region) => region.muscle === muscle),
);

type Point = [x: number, y: number];
type Shape = Region & { outlines: Point[][]; box: Record<"x" | "y" | "width" | "height", number> };

/** The outline of each part of a path, with four points on each curve. */
function outlinesOf(d: string): Point[][] {
  return d
    .split("M")
    .slice(1)
    .map((part) => {
      const [x = 0, y = 0, ...steps] = (part.match(/-?[\d.]+/g) ?? []).map(Number);
      let from: Point = [x, y];
      const points = [from];
      for (let i = 0; i < steps.length; i += 6) {
        const [ax, ay, bx, by, cx, cy] = steps.slice(i, i + 6) as [...Point, ...Point, ...Point];
        const [fx, fy] = from;
        const at = (t: number, a: number, b: number, c: number) =>
          3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3 * c;
        for (const t of [0.25, 0.5, 0.75, 1]) {
          points.push([fx + at(t, ax, bx, cx), fy + at(t, ay, by, cy)]);
        }
        from = [fx + cx, fy + cy];
      }
      return points;
    });
}

let known: Shape[] | undefined;
/** The largest first, so that a small button lies on top. Only a figure to tap needs them. */
function shapes(): Shape[] {
  known ??= REGIONS.map((region) => {
    const outlines = outlinesOf(region.d);
    const xs = outlines.flat().map(([x]) => x);
    const ys = outlines.flat().map(([, y]) => y);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    const box = { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
    return { ...region, outlines, box };
  }).sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height);
  return known;
}

/** 0 inside the outline. */
function distance([x, y]: Point, outline: Point[]): number {
  let inside = false;
  let nearest = Infinity;
  outline.forEach(([bx, by], i) => {
    const [ax, ay] = outline.at(i - 1)!;
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside;
    const [dx, dy] = [bx - ax, by - ay];
    const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
    const t = Math.min(1, Math.max(0, along));
    nearest = Math.min(nearest, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  });
  return inside ? 0 : nearest;
}

function regionAt(point: Point, reach: number): Region | undefined {
  let best: Region | undefined;
  let least = reach;
  for (const shape of shapes()) {
    const away = Math.min(...shape.outlines.map((outline) => distance(point, outline)));
    if (away < least) [best, least] = [shape, away];
  }
  return best;
}

/** The middle of each figure, from left to right. */
let middles: Record<Side, number> | undefined;
function middleOf(view: Side): number {
  const middle = (side: Side) => {
    const xs = outlinesOf(BODY[side].outline)
      .flat()
      .map(([x]) => x);
    return (Math.min(...xs) + Math.max(...xs)) / 2;
  };
  middles ??= { front: middle("front"), back: middle("back") };
  return middles[view];
}

/** The parts of a region that lie on one half. Seen from the front, the right half is on the left. */
function halfOf({ side: view, d }: Region, half: Half): string {
  const onTheLeft = (view === "front") === (half === "right");
  return d
    .split(/(?=M)/)
    .filter((part) => {
      const xs = outlinesOf(part)
        .flat()
        .map(([x]) => x);
      return (Math.min(...xs) + Math.max(...xs)) / 2 < middleOf(view) === onTheLeft;
    })
    .join("");
}

function levelOf({ side, muscle }: Region, levels: BodyLevels): Level | undefined {
  const here = MUSCLES.filter(
    (each) => each === muscle || SHARES[each]?.includes(`${side} ${muscle}`),
  );
  return LEVELS.find((level) => here.some((each) => levels[each] === level));
}

export function sentence({ left, right }: SidedLevels): string {
  const parts = LEVELS.flatMap((level) => {
    const names = MUSCLES.flatMap((muscle) => {
      const name = MUSCLE_NAME[muscle].toLowerCase();
      const on = [left, right].map((levels) => levels[muscle] === level);
      if (on[0] && on[1]) return [name];
      return HALVES.flatMap((half, i) => (on[i] ? [`${half} ${name}`] : []));
    });
    return names.length ? [`${LEVEL_NAME[level]}: ${names.join(", ")}.`] : [];
  });
  return parts.join(" ") || "Front and back of the body";
}

type OnPress = (muscle: Muscle, side: Side) => void;

/** What a screen reader says of a muscle. A level on one half only names the half. */
function valueOf(muscle: Muscle, { left, right }: SidedLevels): string | undefined {
  const [a, b] = [left[muscle], right[muscle]];
  if (a === b) return a && LEVEL_NAME[a];
  return [a && `Left: ${LEVEL_NAME[a]}`, b && `Right: ${LEVEL_NAME[b]}`].filter(Boolean).join(", ");
}

/** The whole figure can be tapped. A tap goes to the nearest region, whichever button it hits. */
function Buttons({
  levels,
  width,
  onPress,
}: {
  levels: SidedLevels;
  width: number;
  onPress: OnPress;
}) {
  const scale = width / WIDTH;
  const tap = (left: number, top: number, own?: Region) => (event?: GestureResponderEvent) => {
    const { locationX, locationY } = event?.nativeEvent ?? {};
    // The press of a screen reader has no place.
    const hit =
      locationX === undefined || locationY === undefined
        ? own
        : regionAt([(left + locationX) / scale, (top + locationY) / scale], SIZE.touch / 2 / scale);
    if (hit) onPress(hit.muscle, hit.side);
  };
  return (
    <>
      <Pressable
        testID="body-tap"
        style={StyleSheet.absoluteFill}
        accessible={false}
        importantForAccessibility="no"
        onPress={tap(0, 0)}
      />
      {shapes().map((shape) => {
        const { side, muscle, box } = shape;
        const value = valueOf(muscle, levels);
        const twice = BODY.front.muscles[muscle] && BODY.back.muscles[muscle];
        const size = {
          width: Math.max(SIZE.touch, box.width * scale),
          height: Math.max(SIZE.touch, box.height * scale),
        };
        const left = (box.x + box.width / 2) * scale - size.width / 2;
        const top = (box.y + box.height / 2) * scale - size.height / 2;
        return (
          <Pressable
            key={`${side} ${muscle}`}
            style={[styles.button, { left, top, ...size }]}
            accessibilityRole="button"
            accessibilityLabel={MUSCLE_NAME[muscle] + (twice ? `, ${side}` : "")}
            accessibilityValue={value ? { text: value } : undefined}
            onPress={tap(left, top, shape)}
          />
        );
      })}
    </>
  );
}

/** `levels` colors both halves alike, and `sides` each half by itself. */
type Given = { levels: BodyLevels; sides?: never } | { sides: SidedLevels; levels?: never };

/** The paths of both figures, also for a drawing of another screen. It is `FIGURE` large. */
export function Figure({ levels, sides }: Given) {
  const { colors } = useTheme();
  const line = { stroke: colors.bodyLine, strokeWidth: 0.8 };
  const paint = (region: Region, on: BodyLevels) => {
    const level = levelOf(region, on);
    return colors[level ? PAINT[level] : "body"];
  };
  return (
    <>
      {[BODY.front.outline, BODY.front.rest, BODY.back.outline, BODY.back.rest].map((d) => (
        <Path key={d} d={d} fill={colors.body} {...line} />
      ))}
      {REGIONS.flatMap((region) => {
        const name = `${region.side} ${region.muscle}`;
        if (!sides) {
          const fill = paint(region, levels);
          return <Path key={name} testID={name} d={region.d} fill={fill} {...line} />;
        }
        return HALVES.map((half) => (
          <Path
            key={`${name} ${half}`}
            testID={`${name} ${half}`}
            d={halfOf(region, half)}
            fill={paint(region, sides[half])}
            {...line}
          />
        ));
      })}
    </>
  );
}

/** The front and the back of a body, as wide as its place. */
export const BodyMap = memo(function BodyMap({ onPress, ...given }: Given & { onPress?: OnPress }) {
  const [width, setWidth] = useState(0);
  const sided = given.sides ?? { left: given.levels, right: given.levels };
  return (
    <View
      testID="body"
      style={styles.body}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <View accessible accessibilityRole="image" accessibilityLabel={sentence(sided)}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
          <Figure {...given} />
        </Svg>
      </View>
      {onPress && width > 0 && <Buttons levels={sided} width={width} onPress={onPress} />}
    </View>
  );
});

const styles = StyleSheet.create({
  body: { width: "100%", aspectRatio: WIDTH / HEIGHT },
  button: { position: "absolute" },
});
