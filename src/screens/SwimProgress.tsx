/** The Swim part of Progress: the meters of each week, and every swim. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { dayBefore, momentOf } from "../core/body";
import { firstDayShown, mondayOf, WEEKS } from "../core/pastWorkouts";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import type { Past, PastSwim } from "../services/historyTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Row } from "./PastWorkouts";
import { WeekBars } from "./WorkoutNumbers";
import { WorkoutSheet } from "./WorkoutSheet";

const failed = (error: unknown) =>
  addLog(`[Lifting] Could not read the swims: ${String(error)}`, "ERROR");

function metersByWeek(swims: PastSwim[], today: string) {
  const first = firstDayShown(today);
  return Array.from({ length: WEEKS }, (_, i) => {
    const monday = dayBefore(first, -7 * i);
    const value = swims
      .filter(({ date }) => date <= today && mondayOf(date) === monday)
      .flatMap(({ parts }) => parts)
      .reduce((sum, { done, meters = 0 }) => sum + done * meters, 0);
    return { monday, value };
  });
}

export function SwimProgress() {
  const { colors } = useTheme();
  const { history } = useServices();
  const [read, setRead] = useState<(Past & { swims: PastSwim[] }) | null>(null);
  const [open, setOpen] = useState<WorkoutRecord | null>(null);
  const pages = useRef(1);

  const load = useCallback(() => {
    const today = momentOf(new Date()).day;
    Promise.all([
      history.past(pages.current, today, true),
      history.pool(firstDayShown(today)),
    ]).then(([past, swims]) => setRead({ ...past, swims }), failed);
  }, [history]);
  useFocusEffect(load);

  if (!read) return null;
  const weeks = metersByWeek(read.swims, momentOf(new Date()).day);
  return (
    <>
      {weeks.some(({ value }) => value > 0) && (
        <WeekBars title="Meters each week" unit="m" weeks={weeks} />
      )}
      {read.entries.map((entry) => (
        <Row
          key={entry.sessionId}
          entry={entry}
          onPress={(id) => void history.workout(id).then(setOpen, failed)}
        />
      ))}
      {!read.entries.length && <Text style={[styles.sub, { color: colors.ink2 }]}>No swims</Text>}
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
      {open && (
        <WorkoutSheet key={open.id} workout={open} onClose={() => setOpen(null)} onDone={load} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
