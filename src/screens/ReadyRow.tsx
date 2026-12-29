/** One row for every list of ready-made ones: picture, name, one line or two, chevron. */
import type { ReactNode } from "react";
import { type AccessibilityState, StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon, type IconName } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Pic } from "./Pic";

export function ReadyRow(p: {
  picture?: ReactNode;
  icon?: IconName;
  name: string;
  line?: string;
  /** A second line, such as how long it is. */
  more?: string;
  /** The line says why it waits. */
  waits?: boolean;
  /** What a screen reader says, when it is more than the name and the line. */
  label?: string;
  /** Null has nothing at the end. */
  end?: IconName | null;
  state?: AccessibilityState;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Press
      label={p.label ?? [p.name, p.line, p.more].filter(Boolean).join(", ")}
      onPress={p.onPress}
      state={p.state}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <Pic>{p.icon ? <Icon name={p.icon} /> : p.picture}</Pic>
      <View style={styles.grow}>
        <Text style={[styles.name, { color: colors.ink }]}>{p.name}</Text>
        {!!p.line && (
          <Text style={[styles.sub, { color: p.waits ? colors.redInk : colors.ink2 }]}>
            {p.line}
          </Text>
        )}
        {!!p.more && <Text style={[styles.sub, { color: colors.ink2 }]}>{p.more}</Text>}
      </View>
      {p.end !== null && <Icon name={p.end ?? "chevron-right"} />}
    </Press>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
