import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, TOUCH_SLOP, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";
import { Press } from "./Press";

type Props = {
  title?: string;
  onBack: () => void;
  icon?: IconName;
  /** Stands at the end of the bar. */
  right?: ReactNode;
};

/** The top of a screen that opens above the tabs. */
export function BackBar({ title, onBack, icon = "chevron-left", right }: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar}>
      <Press
        label="Back"
        onPress={onBack}
        hitSlop={{ ...TOUCH_SLOP, left: 2, right: 2 }}
        style={styles.back}
      >
        <Icon name={icon} />
      </Press>
      {title ? (
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
          {title}
        </Text>
      ) : (
        right && <View style={styles.title} />
      )}
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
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
  title: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.h2 },
});
