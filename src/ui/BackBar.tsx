import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";
import { Press } from "./Press";

type Props = {
  title?: string;
  onBack: () => void;
  /** The most lines the title gets. */
  lines?: number;
  icon?: IconName;
};

/** The top of a screen that opens above the tabs. */
export function BackBar({ title, onBack, lines, icon = "chevron-left" }: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar}>
      <Press label="Back" onPress={onBack} style={styles.back}>
        <Icon name={icon} />
      </Press>
      {!!title && (
        <Text
          accessibilityRole="header"
          numberOfLines={lines}
          style={[styles.title, { color: colors.ink }]}
        >
          {title}
        </Text>
      )}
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
