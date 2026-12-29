/** This week on Train: its dates, and the workouts of a day with a tap. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { CardioSheet } from "../cardio/screens/Detail";
import { dayBefore, momentOf } from "../core/body";
import { mondayOf, type WorkoutEntry } from "../core/pastWorkouts";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { PastRow } from "./PastWorkouts";
import { dayText } from "./pastWords";
import { WorkoutSheet } from "./WorkoutSheet";

const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const log = (error: unknown) =>
  addLog(`[Lifting] Could not read the workouts: ${String(error)}`, "ERROR");

/** `onChanged`: a workout was corrected, deleted or brought back. */
export function Week({ onChanged }: { onChanged: () => void }) {
  const { colors } = useTheme();
  const { history } = useServices();
  const { show: say } = useToast();
  const [days, setDays] = useState<string[]>([]);
  const [day, setDay] = useState<{ date: string; entries: WorkoutEntry[] } | null>(null);
  const [open, setOpen] = useState<WorkoutRecord | null>(null);
  const [cardio, setCardio] = useState<string | null>(null);
  const [today, setToday] = useState(() => momentOf(new Date()).day);
  const monday = mondayOf(today);

  const load = useCallback(() => {
    const now = momentOf(new Date()).day;
    setToday(now);
    history.past(1, now).then((past) => setDays(past.days), log);
  }, [history]);
  useFocusEffect(load);
  // The app is often opened again on the next day with Train still in front
  useEffect(() => {
    const change = AppState.addEventListener("change", (state) => state === "active" && load());
    return () => change.remove();
  }, [load]);

  const changed = () => {
    load();
    onChanged();
  };
  const failed = (error: unknown) => {
    log(error);
    say("The workout couldn’t be opened. Try again.");
  };
  const show = ({ sessionId, sport }: WorkoutEntry) => {
    setDay(null);
    if (sport === "cardio") return setCardio(sessionId);
    history.workout(sessionId).then((found) => {
      if (found) setOpen(found);
      else failed(`no workout ${sessionId}`);
    }, failed);
  };
  const openDay = (date: string) =>
    void history.onDay(date).then((entries) => {
      const [only, ...more] = entries;
      if (only && !more.length) show(only);
      else setDay({ date, entries });
    }, failed);

  return (
    <View style={styles.week}>
      {NAMES.map((name, i) => {
        const date = dayBefore(monday, -i);
        const done = days.includes(date);
        const said = `${dayText(date)}${date === today ? ", today" : ""}`;
        const inside = (
          <>
            <Text style={[styles.name, { color: colors.onNow2 }]} maxFontSizeMultiplier={1.3}>
              {name}
            </Text>
            <View
              // A new view: Android draws it square when the ring comes after the first draw
              key={String(date === today)}
              style={[
                styles.dot,
                done && { backgroundColor: colors.green },
                date === today && { borderWidth: 2.5, borderColor: colors.onNow },
              ]}
            >
              <Text
                style={[styles.date, { color: done ? colors.bg : colors.onNow }]}
                maxFontSizeMultiplier={1.3}
              >
                {Number(date.slice(8))}
              </Text>
            </View>
          </>
        );
        return done ? (
          <Press
            key={date}
            label={`Workouts of ${said}`}
            onPress={() => openDay(date)}
            style={styles.day}
          >
            {inside}
          </Press>
        ) : (
          <View key={date} accessible accessibilityLabel={`${name}, ${said}`} style={styles.day}>
            {inside}
          </View>
        );
      })}
      {day && (
        <Sheet title={dayText(day.date)} open onClose={() => setDay(null)}>
          {day.entries.map((entry) => (
            <PastRow key={entry.sessionId} entry={entry} onPress={show} />
          ))}
        </Sheet>
      )}
      {open && (
        <WorkoutSheet key={open.id} workout={open} onClose={() => setOpen(null)} onDone={changed} />
      )}
      {cardio && <CardioSheet uid={cardio} onClose={() => setCardio(null)} onDone={changed} />}
    </View>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: "row", marginTop: 8, marginHorizontal: -8 },
  day: { flex: 1, alignItems: "center", gap: 4, minHeight: SIZE.touch },
  name: { fontFamily: FONT.medium, fontSize: SIZE.small },
  dot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  date: { fontFamily: FONT.semibold, fontSize: SIZE.text },
});
