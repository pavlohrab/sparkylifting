import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import type { Routine } from "../core/routineTypes";
import type { Change, DayItem } from "../core/targetTypes";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { TodayList } from "./TodayList";
import { useRunning, useSecondsSince } from "./useRunning";
import { clock } from "./words";

type Navigation = NativeStackNavigationProp<LiftingStackParamList>;
type LeftOut = { changes: Change[]; items: DayItem[] };

/** Starts a routine. When the body leaves out all of it, `leftOut` says what and why. */
export function useStart() {
  const { workout } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<Navigation>();
  const [leftOut, setLeftOut] = useState<LeftOut | null>(null);
  const busy = useRef(false);
  const start = async (routine: Routine) => {
    if (busy.current || routine.sport !== "lift") return;
    busy.current = true;
    try {
      const result = await workout.start(routine, momentOf(new Date()).day, []);
      if (result.state !== "left-out") navigation.navigate("Workout");
      else {
        const changes = result.items.map((item): Change => {
          const exercise = routine.exercises.find((e) => (e.catalogId ?? e.ownId) === item.key);
          return { key: item.key, name: exercise?.name ?? "", kind: "out", why: item.why };
        });
        setLeftOut({ changes, items: result.items });
      }
    } catch (error) {
      addLog(`[Lifting] Could not start the workout: ${error}`, "ERROR");
      show("The workout couldn’t be started. Try again.");
    } finally {
      busy.current = false;
    }
  };
  return { start, leftOut, close: () => setLeftOut(null) };
}

export function LeftOutSheet({
  leftOut,
  onClose,
}: {
  leftOut: LeftOut | null;
  onClose: () => void;
}) {
  return (
    <Sheet title="Left out today" open={leftOut !== null} onClose={onClose}>
      {leftOut && <TodayList changes={leftOut.changes} items={leftOut.items} />}
    </Sheet>
  );
}

/** The workout that is going on, and the way back to it. */
export function RunningCard() {
  const { colors } = useTheme();
  const navigation = useNavigation<Navigation>();
  const running = useRunning();
  const seconds = useSecondsSince(running?.session.startedAt);
  if (!running) return null;
  const { name, exercises } = running.session;
  const sets = exercises.flatMap((e) => e.sets).filter((set) => !set.warmup);
  const done = sets.filter((set) => set.completedAt !== null).length;
  return (
    <View style={[styles.card, { backgroundColor: colors.soft }]}>
      <Text accessibilityRole="header" style={[styles.name, { color: colors.ink }]}>
        {name} is running
      </Text>
      <Text style={[styles.sub, { color: colors.ink2 }]}>
        {`${clock(seconds)}, ${done} of ${sets.length} sets`}
      </Text>
      <Button
        kind="main"
        label={`Back to ${name}`}
        onPress={() => navigation.navigate("Workout")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: SIZE.gutter, borderRadius: SIZE.sheetRadius, gap: 8, marginBottom: 16 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small, fontVariant: ["tabular-nums"] },
});
