import { useEffect } from "react";
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { Path, Svg } from "react-native-svg";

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

export function Bands({ height }: { height: number }) {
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
    </Svg>
  );
}
