import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Change, DayItem } from "../core/targetTypes";
import { FONT, SIZE, useTheme } from "../theme";

const SHORT: Record<Change["kind"], string> = {
  out: "Left out",
  light: "Lighter",
  hold: "Same as last time",
};

/** The reason that all the changes share, or `null`. */
function sharedReason(changes: Change[], items: DayItem[]): string | null {
  const [first] = changes;
  if (!first || changes.length < 2) return null;
  if (changes.every(({ why }) => why === first.why)) return first.why;
  const becauseOf = (key: string) => items.find((item) => item.key === key)?.because ?? null;
  const because = becauseOf(first.key);
  if (because === null || changes.some(({ key }) => becauseOf(key) !== because)) return null;
  const stop = changes.every(({ why }) => /stop if/i.test(why)) ? " Stop if it hurts." : "";
  return `${because}.${stop}`;
}

/** What isn't as planned today. A reason that is the same for all stands once, on top. */
export function TodayList({
  changes,
  items,
  line,
  under,
}: {
  changes: Change[];
  items: DayItem[];
  line?: ((change: Change) => string | undefined) | undefined;
  under?: ((change: Change) => ReactNode) | undefined;
}) {
  const { colors } = useTheme();
  const shared = sharedReason(changes, items);
  return (
    <View>
      {shared && <Text style={[styles.shared, { color: colors.ink }]}>{shared}</Text>}
      {changes.map((change) => (
        <View key={change.key} style={[styles.row, { borderColor: colors.line }]}>
          <Text style={[styles.name, { color: colors.ink }]}>{change.name}</Text>
          <Text style={[styles.why, { color: colors.ink2 }]}>
            {line?.(change) ?? (shared ? SHORT[change.kind] : change.why)}
          </Text>
          {under?.(change)}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  shared: { fontFamily: FONT.semibold, fontSize: SIZE.text, paddingBottom: 8 },
  row: { paddingVertical: 10, borderBottomWidth: 1, gap: 2 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.h3 },
  why: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
