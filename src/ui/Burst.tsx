import { useEffect, useEffectEvent } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "../theme";

const TIME = 700;

/** Bits that fly from a point and are gone. `big` is for the last set of an exercise. */
export function Burst(p: { x: number; y: number; big: boolean; onDone: () => void }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const gone = useSharedValue(0);
  const done = useEffectEvent(p.onDone);
  useEffect(() => {
    gone.set(withTiming(1, { duration: TIME, easing: Easing.bezier(0.1, 0.8, 0.3, 1) }));
    const timer = setTimeout(() => done(), TIME + 50);
    return () => clearTimeout(timer);
  }, [gone]);
  if (reduced) return null;
  const bands = [colors.now, colors.mus, colors.green, colors.goal, colors.timer];
  const count = p.big ? 22 : 12;
  const far = p.big ? 74 : 44;
  return (
    <View testID="burst" pointerEvents="none" style={[styles.from, { left: p.x, top: p.y }]}>
      {Array.from({ length: count }, (_, i) => {
        const turn = (i / count) * 2 * Math.PI + 0.2;
        const reach = far * (0.7 + ((i * 37) % 10) / 18);
        return (
          <Bit
            key={i}
            gone={gone}
            x={Math.cos(turn) * reach}
            y={Math.sin(turn) * reach}
            turn={i * 47}
            color={bands[i % bands.length]!}
            round={i % 3 === 0}
          />
        );
      })}
    </View>
  );
}

function Bit(p: {
  gone: SharedValue<number>;
  x: number;
  y: number;
  turn: number;
  color: string;
  round: boolean;
}) {
  const { gone, x, y, turn } = p;
  const flying = useAnimatedStyle(() => ({
    opacity: gone.value < 0.65 ? 1 : (1 - gone.value) / 0.35,
    transform: [
      { translateX: x * gone.value },
      { translateY: y * gone.value },
      { rotate: `${turn * gone.value}deg` },
      { scale: 1 - 0.6 * gone.value },
    ],
  }));
  return (
    <Animated.View
      style={[styles.bit, { backgroundColor: p.color, borderRadius: p.round ? 5 : 2 }, flying]}
    />
  );
}

const styles = StyleSheet.create({
  from: { position: "absolute" },
  bit: { position: "absolute", width: 9, height: 9, margin: -4 },
});
