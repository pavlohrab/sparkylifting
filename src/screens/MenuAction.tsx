/** One line of the menu of a row on Train. */
import { StyleSheet, Text } from "react-native";
import { FONT, useTheme } from "../theme";
import { Icon, type IconName } from "../ui/Icon";
import { Press } from "../ui/Press";

export function Action(p: {
  icon: IconName;
  label: string;
  danger?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const color = p.danger ? colors.redInk : colors.ink;
  return (
    <Press label={p.label} onPress={p.onPress} style={styles.action}>
      <Icon name={p.icon} color={color} />
      <Text style={[styles.name, { color }]}>{p.label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  action: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  name: { flex: 1, fontFamily: FONT.bold, fontSize: 18 },
});
