/** A label with its switch, the whole row to tap. */
import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "./Press";

export function SwitchRow(p: { label: string; on: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Press
      role="switch"
      label={p.label}
      state={{ checked: p.on }}
      onPress={p.onPress}
      scale={0.98}
      style={styles.row}
    >
      <Text style={[styles.text, { color: colors.ink }]}>{p.label}</Text>
      <View style={[styles.track, { backgroundColor: p.on ? colors.action : colors.line }]}>
        <View style={[styles.knob, { backgroundColor: colors.bg }, p.on && styles.atEnd]} />
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  text: { flex: 1, fontFamily: FONT.semibold, fontSize: SIZE.text },
  track: { width: 52, height: 30, padding: 3, borderRadius: 15 },
  knob: { width: 24, height: 24, borderRadius: 12 },
  atEnd: { alignSelf: "flex-end" },
});
