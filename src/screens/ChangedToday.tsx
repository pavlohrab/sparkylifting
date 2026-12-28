/** The sheet with what isn't as planned today, in a workout and on Train. */
import type { ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import type { Change, DayItem } from "../core/targetTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Sheet } from "../ui/Sheet";
import { TodayList } from "./TodayList";

export function ChangedToday(p: {
  open: boolean;
  onClose: () => void;
  changes: Change[];
  items: DayItem[];
  /** In place of the line of a change. */
  line?: (change: Change) => string | undefined;
  under?: (change: Change) => ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Sheet title="Changed for today" open={p.open} onClose={p.onClose}>
      <Text style={[styles.note, { color: colors.ink2 }]}>
        Only today. Your routine and your targets stay.
      </Text>
      <TodayList changes={p.changes} items={p.items} line={p.line} under={p.under} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  note: { fontFamily: FONT.medium, fontSize: SIZE.small, paddingBottom: 8 },
});
