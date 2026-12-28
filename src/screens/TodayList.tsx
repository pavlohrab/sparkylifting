import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Change, DayItem } from "../core/targetTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { LIGHTER } from "./painWords";

const SHORT: Record<Change["kind"], string> = {
  out: "Left out",
  light: "Lighter",
  hold: "Same as last time",
};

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
  // A lift that is lighter says only that. A swim has no items, and keeps its reasons.
  const isLighter = ({ kind }: Change) => items.length > 0 && kind === "light";
  const others = changes.filter((one) => !isLighter(one));
  const [first] = others;
  const shared =
    others.length > 1 && others.every((one) => one.why === first!.why) ? first!.why : null;
  return (
    <View>
      {shared && <Text style={[styles.shared, { color: colors.ink }]}>{shared}</Text>}
      {changes.map((change) => (
        <View key={change.key} style={[styles.row, { borderColor: colors.line }]}>
          <Text style={[styles.name, { color: colors.ink }]}>{change.name}</Text>
          <Text style={[styles.why, { color: colors.ink2 }]}>
            {line?.(change) ??
              (isLighter(change) ? LIGHTER : shared ? SHORT[change.kind] : change.why)}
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
