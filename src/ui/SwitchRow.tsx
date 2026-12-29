/** A label with its switch, the whole row to tap. */
import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "./Press";

export function SwitchRow(p: {
  label: string;
  on: boolean;
  onPress: () => void;
  /** What it does, under the label. */
  note?: string | undefined;
  /** The note says that something is wrong. */
  warns?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Press
      role="switch"
      label={p.label}
      state={{ checked: p.on }}
      onPress={p.onPress}
      {...(p.note && { hint: p.note })}
      scale={0.98}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <View style={styles.words}>
        <Text style={[styles.text, { color: colors.ink }]}>{p.label}</Text>
        {p.note && (
          <Text style={[styles.note, { color: p.warns ? colors.redInk : colors.ink2 }]}>
            {p.note}
          </Text>
        )}
      </View>
      <View style={[styles.track, { backgroundColor: p.on ? colors.action : colors.line }]}>
        <View style={[styles.knob, { backgroundColor: colors.bg }, p.on && styles.atEnd]} />
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  words: { flex: 1, gap: 4 },
  note: { fontFamily: FONT.medium, fontSize: SIZE.small },
  text: { fontFamily: FONT.semibold, fontSize: SIZE.text },
  track: { width: 52, height: 30, padding: 3, borderRadius: 15 },
  knob: { width: 24, height: 24, borderRadius: 12 },
  atEnd: { alignSelf: "flex-end" },
});
