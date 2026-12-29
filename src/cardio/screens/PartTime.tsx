/** A part of an empty workout and its time. */
import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../../theme";
import { clockText } from "./words";

export function PartTime(p: { name: string; sec: number }) {
  const { colors } = useTheme();
  return (
    <View accessible style={styles.part}>
      <Text style={[styles.name, { color: colors.ink }]}>{p.name}</Text>
      <Text style={[styles.time, { color: colors.ink2 }]}>{clockText(p.sec)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  part: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  name: { flexShrink: 1, fontFamily: FONT.medium, fontSize: SIZE.text },
  time: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
