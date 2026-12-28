import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { type NavigationProp, useFocusEffect, useNavigation } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Muscle } from "../catalog/types";
import { momentOf } from "../core/body";
import { setsPerMuscle } from "../core/volume";
import { addLog } from "../log";
import type { LiftingStackParamList, LiftingTabParamList } from "../navigation";
import type { HistoryServices, RecentSets } from "../services/historyTypes";
import { MAX_GOAL, MIN_GOAL, TRACKED } from "../services/remindersTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { MuscleTile } from "../ui/MuscleTile";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { Stepper } from "../ui/Stepper";
import { Tabs } from "../ui/Tabs";
import { PastWorkouts } from "./PastWorkouts";
import { Strength } from "./Strength";
import { SwimProgress } from "./SwimProgress";

/** At least so many a week, as Iversen 2021 recommends. */
const ENOUGH = 4;
/** Far enough back to hold every workout. */
const ALL_DAYS = 36_500;
const PARTS = ["Muscles", "Strength", "Swim", "Workouts"] as const;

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
  const { history, reminders, swims } = useServices();
  const [swimming, setSwimming] = useState(false);
  const [goal, setGoal] = useState<number | null>(null);
  const [watched, setWatched] = useState<readonly Muscle[]>(TRACKED);
  const [week, setWeek] = useState<Week | null>(null);
  const [part, setPart] = useState<(typeof PARTS)[number]>("Muscles");
  const load = useCallback(() => {
    let gone = false;
    readWeek(history).then(
      (read) => !gone && setWeek(read),
      (error: unknown) => addLog(`[Lifting] Could not read the week: ${String(error)}`, "ERROR"),
    );
    reminders.read().then(
      (read) => {
        if (gone) return;
        setGoal(read.goal);
        setWatched(read.watched);
      },
      (error: unknown) => addLog(`[Lifting] Could not read the goal: ${String(error)}`, "ERROR"),
    );
    swims.settings().then(
      ({ on }) => !gone && setSwimming(on),
      (error: unknown) =>
        addLog(`[Lifting] Could not read the swim settings: ${String(error)}`, "ERROR"),
    );
    return () => {
      gone = true;
    };
  }, [history, reminders, swims]);
  useFocusEffect(load);
  // A workout can be deleted or changed in Workouts, so it is read again
  const openPart = (next: (typeof PARTS)[number]) => {
    setPart(next);
    load();
  };
  const change = (next: number) => {
    setGoal(next);
    reminders
      .setGoal(next)
      .catch((error: unknown) =>
        addLog(`[Lifting] Could not save the goal: ${String(error)}`, "ERROR"),
      );
  };
  const names = PARTS.filter((name) => name !== "Swim" || swimming);
  // Swimming can be switched off while its part is open
  const shown = names.includes(part) ? part : "Muscles";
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
        <ToBody />
        {week && !week.first && (
          <View style={styles.tabs}>
            {/* Drawn anew when a tab comes or goes, so that the light part is at its place */}
            <Tabs key={names.length} names={names} open={shown} onOpen={openPart} />
          </View>
        )}
        {week?.first && <Nothing />}
        {week && !week.first && shown === "Muscles" && goal !== null && (
          <Muscles sets={week.sets} goal={goal} watched={watched} onGoal={change} />
        )}
        {week && !week.first && shown === "Strength" && <Strength />}
        {week && !week.first && shown === "Swim" && <SwimProgress />}
        {week && !week.first && shown === "Workouts" && <PastWorkouts />}
      </ScrollView>
    </Screen>
  );
}

function ToBody() {
  const { colors } = useTheme();
  const { navigate } = useNavigation<NavigationProp<LiftingStackParamList>>();
  return (
    <Press
      label="Your body"
      onPress={() => navigate("YourBody")}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <Text style={[styles.rowText, { color: colors.ink }]}>Your body</Text>
      <Icon name="chevron-right" />
    </Press>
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

function levelOf(sets: number, goal: number): "main" | "ok" | "low" {
  if (sets >= goal) return "main";
  return sets >= ENOUGH ? "ok" : "low";
}

function Muscles({
  sets,
  goal,
  watched,
  onGoal,
}: {
  sets: RecentSets[];
  goal: number;
  watched: readonly Muscle[];
  onGoal: (goal: number) => void;
}) {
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
        Object.entries(got).flatMap(([muscle, count]) =>
          count ? [[muscle, levelOf(count, goal)]] : [],
        ),
      ),
    [got, goal],
  );
  const others = (Object.keys(got) as Muscle[]).filter((m) => got[m] && !TRACKED.includes(m));
  const rows = [...TRACKED, ...others]
    .map((muscle) => [muscle, got[muscle] ?? 0] as const)
    .sort(([, a], [, b]) => b - a);
  // With none to watch, all count
  const counted = watched.length ? watched : TRACKED;
  const hit = counted.filter((muscle) => (got[muscle] ?? 0) >= ENOUGH).length;
  return (
    <>
      <View style={[styles.stage, { backgroundColor: colors.now }]}>
        <Text style={[styles.hit, { color: colors.onNow }]}>
          {hit} of {counted.length}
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
          <Text style={[styles.sub, { color: colors.onNow2 }]}>{goal}+ sets</Text>
        </View>
      </View>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        Sets this week
      </Text>
      <View style={styles.goal}>
        <Stepper
          label="Weekly goal"
          value={String(goal)}
          unit="sets"
          onLess={goal > MIN_GOAL ? () => onGoal(goal - 1) : null}
          onMore={goal < MAX_GOAL ? () => onGoal(goal + 1) : null}
        />
      </View>
      <View style={styles.tiles}>
        {rows.map(([muscle, count]) => (
          <MuscleTile key={muscle} muscle={muscle} sets={count} goal={goal} onPress={open} />
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  inside: { paddingTop: 12, paddingHorizontal: SIZE.gutter, paddingBottom: 24 },
  title: { marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.title, letterSpacing: -1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    marginBottom: 12,
    borderBottomWidth: 1,
  },
  rowText: { flex: 1, fontFamily: FONT.bold, fontSize: 18 },
  tabs: { marginBottom: 12 },
  nothing: { gap: 14, alignItems: "flex-start" },
  ghost: { alignSelf: "stretch", opacity: 0.8 },
  stage: { padding: 16, borderRadius: 24 },
  hit: { fontFamily: FONT.bold, fontSize: SIZE.heading },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  figure: { marginTop: 14, marginBottom: 8 },
  scale: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 },
  key: { width: 18, height: 12, borderRadius: 4 },
  heading: { marginTop: 24, marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.h2 },
  goal: { marginBottom: 12 },
  tiles: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
});
