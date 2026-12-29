/** The Workouts part of Progress: the days of the last weeks, and every workout. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CardioSheet } from "../cardio/screens/Detail";
import { dayBefore, momentOf } from "../core/body";
import { firstDayShown, type WorkoutEntry } from "../core/pastWorkouts";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { Past } from "../services/historyTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Gear } from "../ui/Gear";
import { Icon } from "../ui/Icon";
import { NotOpened } from "../ui/NotOpened";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { dayText, factsOf } from "./pastWords";
import { WorkoutNumbers } from "./WorkoutNumbers";
import { WorkoutSheet } from "./WorkoutSheet";

const log = (error: unknown) =>
  addLog(`[Lifting] Could not read the workouts: ${String(error)}`, "ERROR");

export function PastWorkouts() {
  const { colors } = useTheme();
  const { history } = useServices();
  const [read, setRead] = useState<Past | "failed" | null>(null);
  const { show: say } = useToast();
  const [day, setDay] = useState<{ date: string; entries: WorkoutEntry[] } | null>(null);
  const [open, setOpen] = useState<WorkoutRecord | null>(null);
  const [cardio, setCardio] = useState<string | null>(null);
  const pages = useRef(1);

  const load = useCallback(() => {
    history.past(pages.current, momentOf(new Date()).day).then(setRead, (error: unknown) => {
      log(error);
      setRead("failed");
    });
  }, [history]);
  useFocusEffect(load);

  const failed = (error: unknown) => {
    log(error);
    say("The workout couldn’t be opened. Try again.");
  };
  const show = ({ sessionId, sport }: WorkoutEntry) => {
    setDay(null);
    if (sport === "cardio") setCardio(sessionId);
    else {
      history.workout(sessionId).then((found) => {
        if (found) setOpen(found);
        else failed(`no workout ${sessionId}`);
      }, failed);
    }
  };
  if (!read) return null;
  if (read === "failed") {
    return <NotOpened text="Your workouts couldn’t be opened." again={load} />;
  }
  return (
    <>
      {read.entries.length > 0 && <WorkoutNumbers numbers={read.numbers} />}
      <Calendar
        days={read.days}
        onDay={(date) =>
          void history.onDay(date).then((entries) => setDay({ date, entries }), failed)
        }
      />
      <View>
        {read.entries.map((entry) => (
          <PastRow key={entry.sessionId} entry={entry} onPress={show} />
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
            <PastRow key={entry.sessionId} entry={entry} onPress={show} />
          ))}
        </Sheet>
      )}
      {open && (
        <WorkoutSheet key={open.id} workout={open} onClose={() => setOpen(null)} onDone={load} />
      )}
      {cardio && <CardioSheet uid={cardio} onClose={() => setCardio(null)} onDone={load} />}
    </>
  );
}

export function PastRow({
  entry,
  onPress,
}: {
  entry: WorkoutEntry;
  onPress: (entry: WorkoutEntry) => void;
}) {
  const { colors } = useTheme();
  const said = `${dayText(entry.date)}, ${factsOf(entry)}`;
  return (
    <Press
      label={`${entry.name}, ${said}`}
      onPress={() => onPress(entry)}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <View style={styles.grow}>
        <Text style={[styles.name, { color: colors.ink }]}>{entry.name}</Text>
        <Text style={[styles.sub, { color: colors.ink2 }]}>{said}</Text>
      </View>
      {entry.gear.length > 0 && (
        <View style={styles.minis}>
          {entry.gear.map((kind, index) => (
            <Gear key={index} kind={kind} still={40} />
          ))}
        </View>
      )}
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
        <Text key={index} style={[styles.sub, styles.cell, { color: colors.ink2 }]}>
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
    flexWrap: "wrap",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  // The drawings go to a second line when large text needs the room
  grow: { flex: 1, minWidth: 150 },
  minis: { flexDirection: "row" },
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
