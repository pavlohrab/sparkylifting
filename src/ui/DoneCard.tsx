/** The top of Finish: what was used, the one number on blue, and the other numbers under it. */
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { FONT, SIZE, useTheme } from "../theme";
import { Stat } from "./Stat";

export function DoneCard(p: {
  /** The drawing of what was used, such as the equipment or the lanes. */
  children?: ReactNode;
  value: string;
  unit: string;
  /** Not there where the screen says the rest itself. */
  stats?: { name: string; value: string }[];
}) {
  const { colors } = useTheme();
  return (
    <>
      <View style={[styles.card, { backgroundColor: colors.now }]}>
        {p.children}
        <View accessible>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.3}
            style={[styles.number, { color: colors.onNow }]}
          >
            {p.value}
          </Text>
          <Text style={[styles.unit, { color: colors.onNow }]}>{p.unit}</Text>
        </View>
      </View>
      {p.stats && (
        <View style={[styles.stats, { borderColor: colors.line }]}>
          {p.stats.map((stat) => (
            <Stat key={stat.name} {...stat} />
          ))}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, marginBottom: 14, borderRadius: 24 },
  number: {
    fontFamily: FONT.bold,
    fontSize: 74,
    letterSpacing: -3,
    fontVariant: ["tabular-nums"],
  },
  unit: { fontFamily: FONT.semibold, fontSize: 18 },
  stats: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 28,
    rowGap: 8,
    paddingBottom: SIZE.gutter - 4,
    borderBottomWidth: 1,
  },
});
