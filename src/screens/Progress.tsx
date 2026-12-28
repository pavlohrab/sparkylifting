import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Muscle } from "../catalog/types";
import { momentOf } from "../core/body";
import { setsPerMuscle } from "../core/volume";
import { addLog } from "../log";
import type { LiftingTabParamList } from "../navigation";
import type { HistoryServices, RecentSets } from "../services/historyTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";
import { Button } from "../ui/Button";
import { MuscleTile } from "../ui/MuscleTile";
import { Screen } from "../ui/Screen";

/** The muscles that always have a tile. Others have one in a week in which they got sets. */
const TRACKED: readonly Muscle[] = [
  "chest",
  "lats",
  "upper-back",
  "front-delts",
  "side-delts",
  "rear-delts",
  "biceps",
  "triceps",
  "abs",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
];
/** Sets a week for each muscle. */
const GOAL = 10;
/** At least so many a week, as Iversen 2021 recommends. */
const ENOUGH = 4;
/** Far enough back to hold every workout. */
const ALL_DAYS = 36_500;

/** `first`: there is no workout yet. */
type Week = { sets: RecentSets[]; first: boolean };

async function readWeek(history: HistoryServices): Promise<Week> {
  const now = new Date();
  const today = momentOf(now).day;
  // The week starts on Monday, and `getDay` starts on Sunday.
  const sets = await history.recentSets(((now.getDay() + 6) % 7) + 1, today);
  const first = !sets.length && !(await history.recentSets(ALL_DAYS, today)).length;
  return { sets, first };
}

export function Progress() {
  const { colors } = useTheme();
  const { history } = useServices();
  const [week, setWeek] = useState<Week | null>(null);
  useFocusEffect(
    useCallback(() => {
      let gone = false;
      readWeek(history).then(
        (read) => !gone && setWeek(read),
        (error: unknown) => addLog(`[Lifting] Could not read the week: ${String(error)}`, "ERROR"),
      );
      return () => {
        gone = true;
      };
    }, [history]),
  );
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.inside}>
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={1.5}
          style={[styles.title, { color: colors.ink }]}
        >
          Progress
        </Text>
        {week && (week.first ? <Nothing /> : <Muscles sets={week.sets} />)}
      </ScrollView>
    </Screen>
  );
}

function Nothing() {
  const { colors } = useTheme();
  const navigation = useNavigation<BottomTabNavigationProp<LiftingTabParamList>>();
  return (
    <View style={styles.nothing}>
      <View style={styles.ghost}>
        <BodyMap levels={NO_LEVELS} />
      </View>
      <Text style={[styles.heading, { color: colors.ink }]}>Your first workout fills this in</Text>
      <Button kind="main" label="Go to Train" onPress={() => navigation.navigate("Train")} />
    </View>
  );
}

const NO_LEVELS: BodyLevels = {};

function levelOf(sets: number): "main" | "ok" | "low" {
  if (sets >= GOAL) return "main";
  return sets >= ENOUGH ? "ok" : "low";
}

function Muscles({ sets }: { sets: RecentSets[] }) {
  const { colors } = useTheme();
  const navigation = useNavigation<BottomTabNavigationProp<LiftingTabParamList>>();
  const open = useCallback(
    (muscle: Muscle) => navigation.navigate("Exercises", { muscle }),
    [navigation],
  );
  const got = useMemo(() => setsPerMuscle(sets), [sets]);
  const levels = useMemo<BodyLevels>(
    () =>
      Object.fromEntries(
        Object.entries(got).flatMap(([muscle, count]) => (count ? [[muscle, levelOf(count)]] : [])),
      ),
    [got],
  );
  const others = (Object.keys(got) as Muscle[]).filter((m) => got[m] && !TRACKED.includes(m));
  const rows = [...TRACKED, ...others]
    .map((muscle) => [muscle, got[muscle] ?? 0] as const)
    .sort(([, a], [, b]) => b - a);
  const hit = TRACKED.filter((muscle) => (got[muscle] ?? 0) >= ENOUGH).length;
  return (
    <>
      <View style={[styles.stage, { backgroundColor: colors.now }]}>
        <Text style={[styles.hit, { color: colors.onNow }]}>
          {hit} of {TRACKED.length}
        </Text>
        <Text style={[styles.sub, { color: colors.onNow2 }]}>
          muscles got {ENOUGH} sets or more this week
        </Text>
        <View style={styles.figure}>
          <BodyMap levels={levels} onPress={open} />
        </View>
        {/* The figure says its levels to a screen reader. */}
        <View importantForAccessibility="no-hide-descendants" style={styles.scale}>
          <Text style={[styles.sub, { color: colors.onNow2 }]}>0</Text>
          {[colors.body, colors.bodyLow, colors.red, colors.redInk].map((color) => (
            <View key={color} style={[styles.key, { backgroundColor: color }]} />
          ))}
          <Text style={[styles.sub, { color: colors.onNow2 }]}>{GOAL}+ sets</Text>
        </View>
      </View>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Sets this week
      </Text>
      <View style={styles.tiles}>
        {rows.map(([muscle, count]) => (
          <MuscleTile key={muscle} muscle={muscle} sets={count} goal={GOAL} onPress={open} />
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  inside: { paddingTop: 12, paddingHorizontal: SIZE.gutter, paddingBottom: 24 },
  title: { marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.title, letterSpacing: -1 },
  nothing: { gap: 14, alignItems: "flex-start" },
  ghost: { alignSelf: "stretch", opacity: 0.8 },
  stage: { padding: 16, borderRadius: 24 },
  hit: { fontFamily: FONT.bold, fontSize: SIZE.heading },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  figure: { marginTop: 14, marginBottom: 8 },
  scale: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 },
  key: { width: 18, height: 12, borderRadius: 4 },
  heading: { marginTop: 24, marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  tiles: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
});
