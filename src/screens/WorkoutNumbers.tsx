/** The three numbers above the list of workouts, and the kg lifted in each week. */
import { StyleSheet, Text, View } from "react-native";
import type { Numbers } from "../core/lookingBack";
import { FONT, SIZE, useTheme } from "../theme";
import { dayText } from "./pastWords";

const HEIGHT = 120;

export function WorkoutNumbers({ numbers }: { numbers: Numbers }) {
  const { colors } = useTheme();
  const { weeksInRow, workouts, sets, weeks } = numbers;
  const all = [
    [weeksInRow, weeksInRow === 1 ? "week in a row" : "weeks in a row"],
    [workouts, `${workouts === 1 ? "workout" : "workouts"} this week`],
    [sets, `${sets === 1 ? "set" : "sets"} this week`],
  ] as const;
  return (
    <>
      <View style={styles.three}>
        {all.map(([value, label], index) => {
          const [back, ink] = index ? [colors.soft, colors.ink] : [colors.now, colors.onNow];
          return (
            <View
              key={label}
              accessible
              accessibilityLabel={`${value} ${label}`}
              style={[styles.one, { backgroundColor: back }]}
            >
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.big, { color: ink }]}>
                {value}
              </Text>
              <Text style={[styles.sub, { color: ink }]}>{label}</Text>
            </View>
          );
        })}
      </View>
      {weeks.some((week) => week.kg > 0) && <KgChart weeks={weeks} />}
    </>
  );
}

const short = (kg: number) => (kg >= 1000 ? `${(kg / 1000).toFixed(1)}k` : `${kg}`);

function KgChart({ weeks }: { weeks: Numbers["weeks"] }) {
  const { colors } = useTheme();
  const most = Math.max(...weeks.map((week) => week.kg));
  const said = weeks.map(({ monday, kg }) => `week of ${dayText(monday)} ${kg} kg`).join(", ");
  return (
    <>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Kg lifted each week
      </Text>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Kg lifted each week: ${said}`}
      >
        <View style={styles.bars}>
          {weeks.map(({ monday, kg }, index) => {
            const now = index === weeks.length - 1;
            return (
              <View key={monday} style={styles.column}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.value, { color: colors.ink }]}
                >
                  {now || kg === most ? short(kg) : " "}
                </Text>
                <View
                  style={[
                    styles.bar,
                    { height: Math.max(2, (kg / most) * HEIGHT) },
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
      <Text style={[styles.sub, styles.note, { color: colors.ink2 }]}>
        Only finished sets count, without warm-ups. Two dumbbells count as two.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  three: { flexDirection: "row", gap: 10 },
  one: { flex: 1, paddingVertical: 14, paddingHorizontal: 10, borderRadius: 18 },
  big: { fontFamily: FONT.bold, fontSize: SIZE.title },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  heading: { marginTop: 24, marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  column: { flex: 1, justifyContent: "flex-end" },
  value: { fontFamily: FONT.bold, fontSize: SIZE.small, textAlign: "center" },
  bar: { borderRadius: 6 },
  ends: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginTop: 4 },
  note: { marginTop: 6, marginBottom: 16 },
});
