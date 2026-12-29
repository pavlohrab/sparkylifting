import { StyleSheet, Text } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Press } from "./Press";

/** The line under a table of sets, in lifting and in the pool. */
export function AddSet(p: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Press label={p.label} onPress={p.onPress} style={styles.add}>
      <Icon name="plus" size={18} />
      <Text style={[styles.text, { color: colors.ink }]}>Add set</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  add: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: SIZE.button,
  },
  text: { fontFamily: FONT.bold, fontSize: SIZE.text },
});
