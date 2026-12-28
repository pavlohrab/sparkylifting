import type { ReactNode } from "react";
import { type AccessibilityState, Pressable, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { SPRING } from "../theme";
import { takeTyped } from "./typing";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** The press of every button: it goes in at once and springs back. A number being typed counts. */
export function Press(p: {
  label: string;
  onPress: () => void;
  disabled?: boolean | undefined;
  role?: "button" | "link" | "switch" | "tab" | "checkbox";
  state?: AccessibilityState | undefined;
  style: ViewStyle;
  scale?: number;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const moving = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const to = p.scale ?? 0.95;
  return (
    <AnimatedPressable
      accessibilityRole={p.role ?? "button"}
      accessibilityLabel={p.label}
      accessibilityState={p.state}
      disabled={p.disabled}
      onPress={() => {
        takeTyped();
        p.onPress();
      }}
      onPressIn={() => {
        if (!reduced) scale.set(withTiming(to, { duration: 80, easing: Easing.out(Easing.quad) }));
      }}
      onPressOut={() => scale.set(withSpring(1, SPRING))}
      style={[p.style, moving]}
    >
      {p.children}
    </AnimatedPressable>
  );
}
