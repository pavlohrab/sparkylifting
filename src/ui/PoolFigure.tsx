import { NavigationContext } from "@react-navigation/native";
import { useContext, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Path, Svg } from "react-native-svg";
import { PARTS } from "../core/poolParts";
import type { PoolPartId } from "../core/poolTypes";
import { type Theme, useTheme } from "../theme";
import { frame } from "./pool/frame";
import type { Color, Item, Paint } from "./pool/geom";
import { howOf } from "./pool/how";
import { type Slot, slots } from "./pool/slots";

const AnimatedPath = Animated.createAnimatedComponent(Path);
/** Milliseconds from one frame to the next. */
const FRAME = 42;
/** How long the making of frames may hold up a tap. */
const SLICE = 8;

// The swimmer and the pool keep their own colors in both themes.
const colorsOf = ({ colors }: Theme): Record<Color | "wall" | "ball", string> => ({
  red: colors.red,
  orange: colors.orange,
  sign: colors.ink,
  redDark: "#bb2f25",
  orangeDark: "#d98545",
  ink: "#46525d",
  line: "#46525d",
  skin: "#e9ecef",
  far: "#c9d0d6",
  suit: "#6d7780",
  farSuit: "#5c656e",
  white: "#fff",
  cap: "#fbd13d",
  ball: "#fbd13d",
  seam: "#12344d",
  water: "#46b7d6",
  board: "#f39a2e",
  boardSide: "#c9771b",
  wall: "#cfe3ee",
});

function propsOf({ fill, stroke, width, soft, dash }: Paint, color: ReturnType<typeof colorsOf>) {
  return {
    fill: fill ? color[fill] : "none",
    fillOpacity: fill ? soft : undefined,
    stroke: stroke ? color[stroke] : "none",
    strokeOpacity: stroke ? soft : undefined,
    strokeWidth: width,
    strokeDasharray: dash,
    // The posts of a goal and the dashes of a path end square.
    strokeLinecap: dash || width === 6 ? ("butt" as const) : ("round" as const),
    strokeLinejoin: "round" as const,
  };
}
type Drawn = ReturnType<typeof propsOf>;

function Moving({ slot, clock, paint }: { slot: Slot; clock: SharedValue<number>; paint: Drawn }) {
  const { d, o } = slot;
  const moving = useAnimatedProps(() => {
    const i = Math.floor(clock.value) % d.length;
    return { d: d[i], opacity: o[i] };
  });
  return <AnimatedPath testID="pool-path" {...paint} animatedProps={moving} />;
}

/** Whether the screen of the drawing is the one in front. */
function useInFront(): boolean {
  const navigation = useContext(NavigationContext);
  const [front, setFront] = useState(() => navigation?.isFocused() ?? true);
  useEffect(() => {
    if (!navigation) return;
    const offs = [
      navigation.addListener("focus", () => setFront(true)),
      navigation.addListener("blur", () => setFront(false)),
    ];
    return () => offs.forEach((off) => off());
  }, [navigation]);
  return front;
}

/** The swimmer of a part of the pool. It moves only while `moving`, such as when its part is open. */
export function PoolFigure({
  part,
  moving,
  large,
  bare,
  lowHands,
  alone,
}: {
  part: PoolPartId;
  moving: boolean;
  large?: boolean;
  /** Without its own ground, on a color. */
  bare?: boolean;
  lowHands?: boolean;
  /** One person in a public pool. */
  alone?: boolean;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const inFront = useInFront();
  const run = moving && !reduced && inFront;
  const color = colorsOf(theme);
  const { ms, still } = howOf(part, { lowHands, alone });
  const standing = useMemo(
    () => slots([frame(part, still, { lowHands, alone })]),
    [part, still, lowHands, alone],
  );
  const clock = useSharedValue(0);
  const [film, setFilm] = useState<{ of: string; slots: Slot[] }>();
  const of = `${part} ${!!lowHands} ${!!alone}`;
  const made = film?.of === of;
  const playing = run && made ? film.slots : undefined;

  // The frames are made after the first paint and a few at a time, so that a tap never waits.
  useEffect(() => {
    if (!run || made) return;
    const length = Math.round(ms / FRAME);
    const frames: Item[][] = [];
    const make = () => {
      const from = Date.now();
      while (frames.length < length && Date.now() - from < SLICE) {
        frames.push(frame(part, frames.length / length, { lowHands, alone }));
      }
      if (frames.length < length) {
        later = setTimeout(make, 0);
        return;
      }
      setFilm({ of, slots: slots(frames) });
    };
    let later = setTimeout(make, 0);
    return () => clearTimeout(later);
  }, [run, made, of, part, lowHands, alone, ms]);

  useEffect(() => {
    if (!playing) return;
    const length = playing[0]!.d.length;
    clock.set(0);
    clock.set(withRepeat(withTiming(length, { duration: ms, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(clock);
  }, [playing, ms, clock]);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={PARTS[part].name}
      style={[
        styles.box,
        large ? styles.large : styles.small,
        { backgroundColor: bare ? undefined : theme.colors.soft },
      ]}
    >
      <Svg width="100%" height="100%" viewBox={large ? "0 -30 240 180" : "36 -30 180 180"}>
        {playing
          ? playing.map((slot, i) => (
              <Moving
                key={`${of} ${i}`}
                slot={slot}
                clock={clock}
                paint={propsOf(slot.paint, color)}
              />
            ))
          : standing.map((slot, i) => (
              <Path
                key={i}
                testID="pool-path"
                {...propsOf(slot.paint, color)}
                d={slot.d[0]}
                opacity={slot.o[0]}
              />
            ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden" },
  large: { width: "100%", aspectRatio: 4 / 3, borderRadius: 20 },
  small: { width: 52, aspectRatio: 1, borderRadius: 12 },
});
