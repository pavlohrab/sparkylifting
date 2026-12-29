import { useEffect } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { FONT, SHEET_SPRING, SIZE, TOUCH_SLOP, useTheme } from "../theme";
import { Press } from "./Press";

const PAD = 4;
/** A letter of a name is about this wide, in dp at the usual text size. */
const LETTER = 9;

/** Two or more views of one thing. The light part slides to the open one. */
export function Tabs<Name extends string>({
  names,
  open,
  onOpen,
}: {
  names: readonly Name[];
  open: Name;
  onOpen: (name: Name) => void;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const room = (width - 2 * SIZE.gutter - 2 * PAD) / names.length - 2 * PAD;
  const fits = (name: string) =>
    name.split(" ").every((word) => word.length * LETTER * fontScale <= room);
  const index = names.indexOf(open);
  const at = useSharedValue(index);
  // Also when the open one changes without a tap, as when the last tab is read
  useEffect(() => {
    at.set(reduced ? index : withSpring(index, SHEET_SPRING));
  }, [at, index, reduced]);
  const sliding = useAnimatedStyle(() => ({ transform: [{ translateX: `${at.value * 100}%` }] }));
  return (
    <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: colors.soft }]}>
      <View style={styles.under}>
        <Animated.View
          style={[
            styles.open,
            { width: `${100 / names.length}%`, backgroundColor: colors.bg },
            sliding,
          ]}
        />
      </View>
      {names.map((name) => (
        <Press
          key={name}
          role="tab"
          label={name}
          state={{ selected: name === open }}
          hitSlop={TOUCH_SLOP}
          onPress={() => onOpen(name)}
          style={styles.tab}
        >
          {/* With no room for a word it gets smaller, with a line for each, and is never cut */}
          <Text
            numberOfLines={fits(name) ? undefined : name.split(" ").length}
            adjustsFontSizeToFit={!fits(name)}
            style={[styles.name, { color: name === open ? colors.ink : colors.ink2 }]}
          >
            {name}
          </Text>
        </Press>
      ))}
    </View>
  );
}

const RADIUS = SIZE.touch / 2;

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", padding: PAD, borderRadius: RADIUS + PAD },
  under: { position: "absolute", top: PAD, right: PAD, bottom: PAD, left: PAD },
  open: { height: "100%", borderRadius: RADIUS },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: SIZE.touch,
    paddingHorizontal: PAD,
  },
  name: { fontFamily: FONT.semibold, fontSize: 15, textAlign: "center" },
});
