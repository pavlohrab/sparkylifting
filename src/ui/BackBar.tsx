import { type ReactNode, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { type ColorName, FONT, SIZE, TOUCH_SLOP, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";
import { Press } from "./Press";

type Props = {
  title?: string;
  onBack: () => void;
  icon?: IconName;
  /** Stands at the end of the bar. */
  right?: ReactNode;
  /** The color of the bar, on the blue head of a running workout. */
  back?: ColorName;
};

/** A letter of a title is about this wide, in dp at the usual text size. */
const LETTER = 11;

/** The top of a screen that opens above the tabs. */
export function BackBar({ title, onBack, icon = "chevron-left", right, back = "bg" }: Props) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  /** The title that would have broken inside a word. */
  const [cut, setCut] = useState<string>();
  const ink = back === "now" ? colors.onNow : colors.ink;
  const longest = Math.max(0, ...(title?.split(" ").map((word) => word.length) ?? []));
  return (
    <View style={[styles.bar, { backgroundColor: colors[back] }]}>
      <Press
        label="Back"
        onPress={onBack}
        hitSlop={{ ...TOUCH_SLOP, left: 2, right: 2 }}
        style={styles.back}
      >
        <Icon name={icon} color={ink} />
      </Press>
      {title ? (
        <Text
          accessibilityRole="header"
          numberOfLines={cut === title ? 1 : undefined}
          onTextLayout={({ nativeEvent: { lines } }) => {
            // A line that ends without a space or a hyphen ends inside a word
            if (lines.slice(0, -1).some(({ text }) => !/[\s-]$/.test(text))) setCut(title);
          }}
          style={[
            styles.title,
            // With no room for its longest word here, what follows goes to the next row
            { flexBasis: longest * LETTER * fontScale, color: ink },
          ]}
        >
          {title}
        </Text>
      ) : (
        right && <View style={styles.title} />
      )}
      {right && <View style={styles.right}>{right}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    minHeight: 60,
    paddingVertical: 8,
    paddingHorizontal: SIZE.gutter,
  },
  back: {
    width: SIZE.touch,
    height: SIZE.touch,
    marginLeft: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { flexGrow: 1, flexShrink: 1, flexBasis: 0, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  right: { marginLeft: "auto" },
});
