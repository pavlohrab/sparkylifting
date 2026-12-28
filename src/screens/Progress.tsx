import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { type NavigationProp, useFocusEffect, useNavigation } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Muscle } from "../catalog/types";
import { momentOf } from "../core/body";
import { steadyPace } from "../core/swimNow";
import { addLog } from "../log";
import type { LiftingStackParamList, LiftingTabParamList } from "../navigation";
import type { HistoryServices, Week } from "../services/historyTypes";
import { TRACKED } from "../services/remindersTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { NotOpened } from "../ui/NotOpened";
import { Press } from "../ui/Press";
import { Screen } from "../ui/Screen";
import { Tabs } from "../ui/Tabs";
import { useToast } from "../ui/Toast";
import { PastWorkouts } from "./PastWorkouts";
import { ProgressMuscles } from "./ProgressMuscles";
import { Strength } from "./Strength";

const PARTS = ["Muscles", "Strength", "Workouts"] as const;

function readWeek(history: HistoryServices): Promise<Week> {
  const now = new Date();
  // The week starts on Monday, and `getDay` starts on Sunday.
  return history.week(((now.getDay() + 6) % 7) + 1, momentOf(now).day);
}

export function Progress() {
  const { colors } = useTheme();
  const { history, reminders, swims } = useServices();
  const [swimming, setSwimming] = useState<{ on: boolean; pace: number | null } | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  const [watched, setWatched] = useState<readonly Muscle[]>(TRACKED);
  const [week, setWeek] = useState<Week | null>(null);
  const [isUnread, setUnread] = useState(false);
  const { show } = useToast();
  const [part, setPart] = useState<(typeof PARTS)[number]>("Muscles");
  const load = useCallback(() => {
    let gone = false;
    readWeek(history).then(
      (read) => {
        if (gone) return;
        setUnread(false);
        setWeek(read);
      },
      (error: unknown) => {
        addLog(`[Lifting] Could not read the week: ${String(error)}`, "ERROR");
        if (!gone) setUnread(true);
      },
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
      ({ on, pace }) => !gone && setSwimming({ on, pace }),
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
    reminders.setGoal(next).catch((error: unknown) => {
      addLog(`[Lifting] Could not save the goal: ${String(error)}`, "ERROR");
      show("The goal couldn’t be saved. Try again.");
      load();
    });
  };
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
        {!week && isUnread && (
          <NotOpened text="Your workouts couldn’t be opened." again={() => void load()} />
        )}
        {week && !week.first && (
          <View style={styles.tabs}>
            {/* Without a lifted exercise there is no strength to show */}
            <Tabs
              names={week.lifted ? PARTS : PARTS.filter((name) => name !== "Strength")}
              open={part}
              onOpen={openPart}
            />
          </View>
        )}
        {week?.first && <Nothing />}
        {week && !week.first && part === "Muscles" && goal !== null && (
          <ProgressMuscles
            week={week}
            pace={swimming?.on && week.swam ? steadyPace(swimming.pace) : null}
            goal={goal}
            watched={watched}
            onGoal={change}
          />
        )}
        {week && !week.first && part === "Strength" && <Strength />}
        {week && !week.first && part === "Workouts" && <PastWorkouts />}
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
  heading: { marginTop: 24, marginBottom: 8, fontFamily: FONT.bold, fontSize: SIZE.h2 },
});
