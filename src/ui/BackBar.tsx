import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";

type Props = {
  title: string;
  onBack: () => void;
  /** One line, for a page that has the whole title as its header. */
  short?: boolean;
};

/** The top of a screen that opens above the tabs. */
export function BackBar({ title, onBack, short }: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar}>
      <Press label="Back" onPress={onBack} style={styles.back}>
        <Icon name="chevron-left" />
      </Press>
      <Text
        accessibilityRole={short ? undefined : "header"}
        numberOfLines={short ? 1 : undefined}
        accessibilityElementsHidden={short}
        importantForAccessibility={short ? "no-hide-descendants" : "auto"}
        style={[styles.title, { color: colors.ink }]}
      >
        {title}
      </Text>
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
