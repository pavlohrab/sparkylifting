/** Two hard days in a row for the same muscles, on Your plan. */
import { StyleSheet, Text, View } from "react-native";
import type { HardDays } from "../core/better";
import { partOf } from "../core/body";
import { FONT, SIZE, useTheme } from "../theme";
import { DAYS } from "./upNext";

/** The order in which a text names the parts. */
const PARTS_NAMED = ["shoulders", "chest", "back", "legs"];

/** Such as "Push on Monday and Chest day on Tuesday both work your chest." */
function twoDaysText({ first, second, names, muscles }: HardDays): string {
  const worked = muscles.map(partOf);
  const parts = PARTS_NAMED.filter((part) => worked.includes(part));
  const listed =
    parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts.join();
  const [a, b] = names;
  return `${a} on ${DAYS[first]} and ${b} on ${DAYS[second]} both work your ${listed}.`;
}

export function TwoDays({ days }: { days: HardDays[] }) {
  const { colors } = useTheme();
  if (days.length === 0) return null;
  return (
    <View style={styles.all}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Two days in a row
      </Text>
      <Text style={[styles.text, { color: colors.ink }]}>
        {days.slice(0, 2).map(twoDaysText).join(" ")} A day between them is better.
      </Text>
      <Text style={[styles.sub, { color: colors.ink2 }]}>
        This is a rule of thumb, so how you feel counts more.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 8 },
  heading: { marginTop: 12, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
