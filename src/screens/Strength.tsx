/** The Strength part of Progress: the best set of each week of an exercise. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Polyline, Svg } from "react-native-svg";
import { momentOf } from "../core/body";
import type { StrengthLine } from "../core/pastWorkouts";
import type { HistoryServices } from "../services/historyTypes";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { NotOpened } from "../ui/NotOpened";
import { NewBests } from "./NewBests";

const WIDTH = 120;
const HEIGHT = 44;

export function Strength() {
  const { colors } = useTheme();
  const { history } = useServices();
  const [read, setRead] = useState<Awaited<ReturnType<HistoryServices["strength"]>> | null>(null);
  const [isUnread, setUnread] = useState(false);
  const load = useCallback(() => {
    history.strength(momentOf(new Date()).day).then(setRead, (error: unknown) => {
      addLog(`[Lifting] Could not read the strength: ${String(error)}`, "ERROR");
      setUnread(true);
    });
  }, [history]);
  useFocusEffect(load);
  if (!read) {
    return isUnread ? <NotOpened text="Your workouts couldn’t be opened." again={load} /> : null;
  }
  const { lines, bests } = read;
  return (
    <>
      <NewBests bests={bests} />
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Your exercises
      </Text>
      <Text style={[styles.sub, { color: colors.ink2 }]}>
        {lines.length
          ? "Best set each week, last 8 weeks"
          : "A line shows here after you do an exercise in two weeks."}
      </Text>
      {lines.map((line) => (
        <Line key={line.key} name={line.name} help={line.help} kgs={line.kgs} />
      ))}
    </>
  );
}

function Line({ kgs, help, name }: Omit<StrengthLine, "key">) {
  const { colors } = useTheme();
  const now = kgs.at(-1)!;
  const change = Math.round((now - kgs[0]!) * 100) / 100;
  const low = Math.min(...kgs);
  const range = Math.max(...kgs) - low || 1;
  const points = kgs.map((kg, index) => {
    // With help, less of it is drawn higher
    const part = help ? 1 - (kg - low) / range : (kg - low) / range;
    const x = 2 + (index * (WIDTH - 4)) / (kgs.length - 1);
    return `${x},${HEIGHT - 4 - part * (HEIGHT - 8)}`;
  });
  return (
    <View style={[styles.row, { borderColor: colors.line }]}>
      <View style={styles.grow}>
        <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
        <Text style={[styles.name, { color: colors.ink }]}>
          {help ? `${now} kg help` : `${now} kg`}
        </Text>
        <Text style={[styles.sub, { color: colors.ink2 }]}>
          {`${change > 0 ? "+" : ""}${change} kg${help ? " help" : ""}`}
        </Text>
      </View>
      <Svg width={WIDTH} height={HEIGHT}>
        <Polyline points={points.join(" ")} fill="none" stroke={colors.ink} strokeWidth={2.5} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  grow: { flexGrow: 1, flexShrink: 1 },
  heading: { marginBottom: 4, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
