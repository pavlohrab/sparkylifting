import { useEffect } from "react";
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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

/** The status bar for which the bands are drawn. Below a higher one they move down. */
const STATUS_BAR = 24;
const FADE = 28;

/** They fade behind the status bar, so that the clock and the battery stay readable. */
export function Bands({ height }: { height: number }) {
  const { colors } = useTheme();
  const { top } = useSafeAreaInsets();
  const down = Math.max(0, top - STATUS_BAR);
  const end = top - down + FADE;
  return (
    <Svg
      style={{ marginTop: down }}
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
          <Stop offset={0} stopColor={colors.now} stopOpacity={1} />
          <Stop offset={1 - FADE / end} stopColor={colors.now} stopOpacity={0.75} />
          <Stop offset={1} stopColor={colors.now} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width={210} height={(end * 120) / height} fill="url(#fade)" />
    </Svg>
  );
}
