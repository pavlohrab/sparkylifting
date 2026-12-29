import { StyleSheet, Text } from "react-native";
import { FONT, SIZE, TOUCH_SLOP, useTheme } from "../theme";
import { Icon, type IconName } from "./Icon";
import { Press } from "./Press";

type ChipProps = {
  label: string;
  /** What a screen reader says in place of the label. */
  spoken?: string;
  onPress: () => void;
  /** Leave it out for a chip that opens something. */
  on?: boolean;
  /** Chosen to be left out. */
  out?: boolean;
  /** A tap takes it away. */
  removes?: boolean;
  icon?: IconName;
};

export function Chip({ label, spoken, onPress, on, out, removes, icon }: ChipProps) {
  const { colors } = useTheme();
  const ink = on && !out ? colors.onSel : colors.ink;
  const back = on && !out ? colors.sel : colors.soft;
  return (
    <Press
      label={removes ? `Remove ${label}` : (spoken ?? label)}
      state={on === undefined || removes ? undefined : { selected: on }}
      onPress={onPress}
      hitSlop={TOUCH_SLOP}
      style={{ ...styles.chip, backgroundColor: back, borderColor: out ? colors.ink2 : back }}
    >
      {icon && <Icon name={icon} size={16} color={ink} />}
      <Text style={[styles.text, out && styles.out, { color: ink }]}>{label}</Text>
      {removes && <Icon name="x" size={16} color={ink} />}
    </Press>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    maxWidth: "100%",
    minHeight: SIZE.touch,
    paddingHorizontal: 12,
    borderWidth: 2,
    borderRadius: SIZE.touch / 2,
  },
  text: { flexShrink: 1, fontFamily: FONT.semibold, fontSize: 15 },
  out: { textDecorationLine: "line-through" },
});
