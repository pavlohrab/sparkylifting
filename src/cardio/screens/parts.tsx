/** Small parts that the cardio screens share. */
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../../theme";
import { Icon } from "../../ui/Icon";
import { Press } from "../../ui/Press";
import { Foot } from "../../ui/Screen";

/** The workout as blocks, as wide as they are long and as high as they are hard. */
export function Shape(p: { steps: readonly { sec: number; effort: number }[]; at?: number }) {
  const { colors } = useTheme();
  const starts = p.steps.map((_, i) => p.steps.slice(0, i).reduce((a, s) => a + s.sec, 0));
  return (
    <View style={styles.shape} importantForAccessibility="no-hide-descendants">
      {p.steps.map((step, i) => {
        const gone = Math.min(1, Math.max(0, ((p.at ?? 0) - starts[i]!) / step.sec));
        return (
          <View
            key={i}
            style={{ flex: step.sec, height: 12 + step.effort * 9, backgroundColor: colors.soft2 }}
          >
            {gone > 0 && (
              <View
                testID="done"
                style={{ flex: 1, width: `${gone * 100}%`, backgroundColor: colors.action }}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

/** The shape as the picture of a row. */
export function SmallShape(p: { steps: readonly { sec: number; effort: number }[]; at?: number }) {
  return (
    <View style={styles.small}>
      <Shape {...p} />
    </View>
  );
}

export function Heading({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
      {text}
    </Text>
  );
}

export function Row(p: { label: string; right?: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Press
      label={p.right ? `${p.label}, ${p.right}` : p.label}
      onPress={p.onPress}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <Text style={[styles.label, { color: colors.ink }]}>{p.label}</Text>
      {p.right && <Text style={[styles.right, { color: colors.ink2 }]}>{p.right}</Text>}
      <Icon name="chevron-right" size={16} color={colors.ink2} />
    </Press>
  );
}

/** What scrolls, and the buttons that stay under it. */
export function Page(p: { children: ReactNode; foot?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <>
      <ScrollView contentContainerStyle={styles.content}>{p.children}</ScrollView>
      {p.foot && (
        <Foot space={16} style={[styles.foot, { borderColor: colors.line }]}>
          {p.foot}
        </Foot>
      )}
    </>
  );
}

export function Note({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.note, { color: colors.ink }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  small: { width: 52 },
  heading: { fontFamily: FONT.bold, fontSize: SIZE.h2, marginTop: 12 },
  shape: { flexDirection: "row", alignItems: "flex-end", gap: 1, alignSelf: "stretch" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: SIZE.button,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  label: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.text },
  right: { flexShrink: 1, fontFamily: FONT.medium, fontSize: SIZE.text },
  content: { flexGrow: 1, gap: 12, paddingHorizontal: SIZE.gutter, paddingBottom: 16 },
  foot: { gap: 10, borderTopWidth: 1, paddingTop: 10, paddingHorizontal: SIZE.gutter },
  note: { fontFamily: FONT.medium, fontSize: SIZE.text },
});
