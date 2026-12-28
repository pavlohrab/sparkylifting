import { useEffect } from "react";
import { StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Path, Svg } from "react-native-svg";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const DRAW = { duration: 900, easing: Easing.bezier(0.16, 1, 0.3, 1) };

/**
 * Each comes in at the right edge and ends in a round tip below the status bar.
 * The lengths are measured in a browser, with 1 to 2 to spare. A dash that is too short would show
 * its round end before the drawing starts.
 */
const LINES = [
  { color: "#3f9fd1", d: "M230 76C130 62 72 50 64 9", length: 190 },
  { color: "#0b7a4b", d: "M230 62.5C140 53 90 45 82 9", length: 167 },
  { color: "#93bf2f", d: "M230 49C150 44 108 40 100 9", length: 145 },
  { color: "#fbd13d", d: "M230 35.5C160 35 126 35 118 9", length: 123 },
  { color: "#f39a2e", d: "M230 22C170 26 144 30 136 9", length: 102 },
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
      strokeLinecap="round"
      strokeDasharray={[length, length]}
      animatedProps={drawing}
    />
  );
}

/** In the right upper corner of what it is in, which begins at the top of the screen. */
export function Bands({ height }: { height: number }) {
  const { top } = useSafeAreaInsets();
  return (
    <Svg
      style={[styles.corner, { top }]}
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
    </Svg>
  );
}

const styles = StyleSheet.create({
  corner: { position: "absolute", right: 0 },
});
