import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { FONT, SIZE, SPRING, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";

type StepperProps = {
  label: string;
  value: string;
  /** `null` at the end of the range. */
  onLess: (() => void) | null;
  onMore: (() => void) | null;
};

export function Stepper({ label, value, onLess, onMore }: StepperProps) {
  const { colors } = useTheme();
  const what = label.toLowerCase();
  return (
    <View style={styles.stepper}>
      <Text
        accessible={false}
        importantForAccessibility="no"
        style={[styles.label, { color: colors.ink2 }]}
      >
        {label}
      </Text>
      <View style={[styles.bar, { backgroundColor: colors.soft }]}>
        <Step label={`Less ${what}`} icon="minus" onPress={onLess} />
        <Value label={`${label}, ${value}`} value={value} />
        <Step label={`More ${what}`} icon="plus" onPress={onMore} />
      </View>
    </View>
  );
}

function Step(p: { label: string; icon: "minus" | "plus"; onPress: (() => void) | null }) {
  return (
    <Press
      label={p.label}
      disabled={!p.onPress}
      onPress={() => p.onPress?.()}
      scale={0.85}
      style={{ ...styles.step, opacity: p.onPress ? 1 : 0.35 }}
    >
      <Icon name={p.icon} size={18} />
    </Press>
  );
}

/** A new value jumps a little. */
function Value({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const shown = useRef(value);
  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    if (!reduced)
      scale.set(withSequence(withTiming(1.18, { duration: 70 }), withSpring(1, SPRING)));
  }, [reduced, scale, value]);
  const moving = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[styles.value, moving]}>
      <Text
        accessibilityLabel={label}
        accessibilityLiveRegion="polite"
        style={[styles.number, { color: colors.ink }]}
      >
        {value}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stepper: { gap: 4 },
  label: { fontFamily: FONT.medium, fontSize: SIZE.small },
  bar: { flexDirection: "row", alignItems: "center", borderRadius: 24 },
  step: { width: 48, minHeight: 46, alignItems: "center", justifyContent: "center" },
  value: { flex: 1 },
  number: { textAlign: "center", fontFamily: FONT.bold, fontSize: SIZE.text },
});
