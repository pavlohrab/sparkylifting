/** The Workouts part of Progress: the days of the last weeks, and every workout. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { dayBefore, momentOf } from "../core/body";
import { firstDayShown, type WorkoutEntry } from "../core/pastWorkouts";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { dayText, factsOf } from "./pastWords";
import { WorkoutSheet } from "./WorkoutSheet";

const PAGE = 20;
type Read = { entries: WorkoutEntry[]; more: boolean; days: string[] };

const failed = (error: unknown) =>
  addLog(`[Lifting] Could not read the workouts: ${String(error)}`, "ERROR");

export function PastWorkouts() {
  const { colors } = useTheme();
  const { history } = useServices();
  const [read, setRead] = useState<Read | null>(null);
  const [day, setDay] = useState<{ date: string; entries: WorkoutEntry[] } | null>(null);
  const [open, setOpen] = useState<WorkoutRecord | null>(null);
  const pages = useRef(1);

  const load = useCallback(() => {
    const numbers = Array.from({ length: pages.current }, (_, page) => page);
    Promise.all([
      Promise.all(numbers.map((page) => history.workouts(page))),
      history.days(momentOf(new Date()).day),
    ]).then(([found, days]) => {
      const more = found.at(-1)!.length === PAGE;
      setRead({ entries: found.flat(), more, days });
    }, failed);
  }, [history]);
  useFocusEffect(load);

  const show = (id: string) => {
    setDay(null);
    history.workout(id).then(setOpen, failed);
  };
  if (!read) return null;
  return (
    <>
      <Calendar
        days={read.days}
        onDay={(date) =>
          void history.onDay(date).then((entries) => setDay({ date, entries }), failed)
        }
      />
      <View>
        {read.entries.map((entry) => (
          <Row key={entry.sessionId} entry={entry} onPress={show} />
        ))}
      </View>
      {!read.entries.length && (
        <Text style={[styles.sub, { color: colors.ink2 }]}>No workouts</Text>
      )}
      {read.more && (
        <Button
          kind="soft"
          label="Show more"
          onPress={() => {
            pages.current += 1;
            load();
          }}
        />
      )}
      {day && (
        <Sheet title={dayText(day.date)} open onClose={() => setDay(null)}>
          {day.entries.map((entry) => (
            <Row key={entry.sessionId} entry={entry} onPress={show} />
          ))}
        </Sheet>
      )}
      {open && (
        <WorkoutSheet key={open.id} workout={open} onClose={() => setOpen(null)} onDone={load} />
      )}
    </>
  );
}

function Row({ entry, onPress }: { entry: WorkoutEntry; onPress: (id: string) => void }) {
  const { colors } = useTheme();
  const said = `${dayText(entry.date)}, ${factsOf(entry)}`;
  return (
    <Press
      label={`${entry.name}, ${said}`}
      onPress={() => onPress(entry.sessionId)}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <View style={styles.grow}>
        <Text style={[styles.name, { color: colors.ink }]}>{entry.name}</Text>
        <Text style={[styles.sub, { color: colors.ink2 }]}>{said}</Text>
      </View>
      <Icon name="chevron-right" />
    </Press>
  );
}

/** Eight weeks from Monday on. A day with a workout can be tapped. */
function Calendar({ days, onDay }: { days: string[]; onDay: (date: string) => void }) {
  const { colors } = useTheme();
  const today = momentOf(new Date()).day;
  const first = firstDayShown(today);
  const all = Array.from({ length: 56 }, (_, index) => dayBefore(first, -index));
  return (
    <View style={styles.calendar}>
      {["M", "T", "W", "T", "F", "S", "S"].map((letter, index) => (
        <Text key={index} style={[styles.cell, styles.sub, { color: colors.ink2 }]}>
          {letter}
        </Text>
      ))}
      {all.map((date) =>
        days.includes(date) ? (
          <Press
            key={date}
            label={`Workouts of ${dayText(date)}`}
            onPress={() => onDay(date)}
            style={styles.cell}
          >
            <View style={[styles.dot, { backgroundColor: colors.red }]} />
          </Press>
        ) : (
          <View key={date} style={styles.cell}>
            <View
              style={[styles.dot, { backgroundColor: date > today ? undefined : colors.soft2 }]}
            />
          </View>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  grow: { flex: 1 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small, textAlign: "left" },
  calendar: { flexDirection: "row", flexWrap: "wrap", marginBottom: 12 },
  cell: {
    width: `${100 / 7}%`,
    minHeight: SIZE.touch,
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
  },
  dot: { width: 18, height: 18, borderRadius: 9 },
});
