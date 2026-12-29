/** The three numbers above the list of workouts, and the bars of the weeks. */
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { Numbers } from "../core/lookingBack";
import { FONT, SIZE, useTheme } from "../theme";
import { dayText } from "./pastWords";
import { LARGE_TEXT } from "./TrainRow";

const HEIGHT = 120;

/** One chart for each line, when one of the weeks shown has something of it. */
const CHARTS = [
  {
    of: "kg",
    title: "Kg lifted each week",
    unit: "kg",
    note: "Only finished sets count, without warm-ups. Two dumbbells count as two.",
  },
  { of: "meters", title: "Meters each week", unit: "m", note: undefined },
  { of: "minutes", title: "Cardio minutes each week", unit: "min", note: undefined },
] as const;

export function WorkoutNumbers({ numbers }: { numbers: Numbers }) {
  const { colors } = useTheme();
  // Three side by side would break the words of large text
  const isLarge = useWindowDimensions().fontScale > LARGE_TEXT;
  const { weeksInRow, workouts, sets, weeks } = numbers;
  const all: [number, string][] = [
    [weeksInRow, weeksInRow === 1 ? "week in a row" : "weeks in a row"],
    [workouts, `${workouts === 1 ? "workout" : "workouts"} this week`],
  ];
  if (sets !== null) all.push([sets, `${sets === 1 ? "set" : "sets"} this week`]);
  return (
    <>
      <View style={[styles.three, isLarge && styles.rows]}>
        {all.map(([value, label], index) => {
          const [back, ink] = index ? [colors.soft, colors.ink] : [colors.now, colors.onNow];
          return (
            <View
              key={label}
              accessible
              accessibilityLabel={`${value} ${label}`}
              style={[styles.one, isLarge && styles.full, { backgroundColor: back }]}
            >
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.big, { color: ink }]}>
                {value}
              </Text>
              <Text style={[styles.sub, { color: ink }]}>{label}</Text>
            </View>
          );
        })}
      </View>
      {CHARTS.filter(({ of }) => weeks.some((week) => (week[of] ?? 0) > 0)).map(
        ({ of, ...chart }) => (
          <WeekBars
            key={of}
            {...chart}
            weeks={weeks.map((week) => ({ monday: week.monday, value: week[of] ?? 0 }))}
          />
        ),
      )}
    </>
  );
}

const short = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(1)}k` : `${value}`);

/** One bar for each week, the oldest first. */
function WeekBars({
  title,
  unit,
  weeks,
  note,
}: {
  title: string;
  unit: string;
  weeks: { monday: string; value: number }[];
  note?: string;
}) {
  const { colors } = useTheme();
  const most = Math.max(...weeks.map((week) => week.value));
  const said = weeks
    .map(({ monday, value }) => `week of ${dayText(monday)} ${value} ${unit}`)
    .join(", ");
  return (
    <>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        {title}
      </Text>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${title}: ${said}`}
        style={note ? undefined : styles.noNote}
      >
        <View style={styles.bars}>
          {weeks.map(({ monday, value }, index) => {
            const now = index === weeks.length - 1;
            return (
              <View key={monday} style={styles.column}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.value, { color: colors.ink }]}
                >
                  {now || value === most ? short(value) : " "}
                </Text>
                <View
                  style={[
                    styles.bar,
                    { height: Math.max(2, (value / most) * HEIGHT) },
                    { backgroundColor: now ? colors.mus : colors.soft2 },
                  ]}
                />
              </View>
            );
          })}
        </View>
        <View style={styles.ends}>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{dayText(weeks[0]!.monday)}</Text>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{dayText(weeks.at(-1)!.monday)}</Text>
        </View>
      </View>
      {note && <Text style={[styles.sub, styles.note, { color: colors.ink2 }]}>{note}</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  three: { flexDirection: "row", gap: 10 },
  one: { flex: 1, paddingVertical: 14, paddingHorizontal: 10, borderRadius: 18 },
  rows: { flexDirection: "column" },
  full: { flex: 0 },
  big: { fontFamily: FONT.bold, fontSize: SIZE.title },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  heading: { marginTop: 24, marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  column: { flex: 1, justifyContent: "flex-end" },
  value: { fontFamily: FONT.bold, fontSize: SIZE.small, textAlign: "center" },
  bar: { borderRadius: 6 },
  ends: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginTop: 4 },
  note: { marginTop: 6, marginBottom: 16 },
  // So that the calendar under it doesn't stick to the dates
  noNote: { marginBottom: 16 },
});
