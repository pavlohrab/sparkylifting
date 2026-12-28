import { useEffect } from "react";
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { Defs, LinearGradient, Path, Rect, Stop, Svg } from "react-native-svg";
import { useTheme } from "../theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const DRAW = { duration: 900, easing: Easing.bezier(0.16, 1, 0.3, 1) };

/** The lengths are measured in a browser and rounded up. */
const LINES = [
  { color: "#3f9fd1", d: "M60 -10C70 50 130 70 230 84", length: 209 },
  { color: "#0b7a4b", d: "M78 -10C88 50 140 61 230 67", length: 187 },
  { color: "#93bf2f", d: "M96 -10C106 50 150 52 230 50", length: 165 },
  { color: "#fbd13d", d: "M114 -10C124 50 160 43 230 33", length: 145 },
  { color: "#f39a2e", d: "M132 -10C142 50 170 34 230 16", length: 127 },
];

function Line({ color, d, length, delay }: (typeof LINES)[number] & { delay: number }) {
  const reduced = useReducedMotion();
  const hidden = useSharedValue(reduced ? 0 : length);
  useEffect(() => {
    if (!reduced) hidden.set(withDelay(delay, withTiming(0, DRAW)));
  }, [reduced, hidden, delay]);
  const drawing = useAnimatedProps(() => ({ strokeDashoffset: hidden.value }));
  return (
    <AnimatedPath
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={14}
      strokeDasharray={[length, length]}
      animatedProps={drawing}
    />
  );
}

/** The cover ends so far below the status bar, in dp. It is slow at both ends, so no edge shows. */
const FADE = 28;
const COVER = [
  [0, 1],
  [0.15, 0.9],
  [0.3, 0.7],
  [0.45, 0.49],
  [0.6, 0.29],
  [0.8, 0.08],
  [0.9, 0.02],
  [1, 0],
];

/** They come out from under the status bar, so nothing is behind the clock and the battery. */
export function Bands({ height }: { height: number }) {
  const { colors } = useTheme();
  return (
    <Svg
      width={(height * 210) / 120}
      height={height}
      viewBox="0 0 210 120"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {LINES.map((line, i) => (
        <Line key={line.color} {...line} delay={i * 50} />
      ))}
      <Defs>
        <LinearGradient id="fade" x1={0} y1={0} x2={0} y2={1}>
          {COVER.map(([offset, opacity]) => (
            <Stop key={offset} offset={offset} stopColor={colors.now} stopOpacity={opacity} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width={210} height={(FADE * 120) / height} fill="url(#fade)" />
    </Svg>
  );
}
