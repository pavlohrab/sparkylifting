import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import { keyOf, notToday } from "../core/dayPlan";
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
/** The one exercise of an empty workout, which the body leaves out. */
type Refused = { routine: Routine; name: string; why: string; ask: string | null };
type How = { asPlanned?: string[]; isFirst?: boolean };
type Busy = { routine: Routine; how: How; running: string };

/**
 * Starts a workout of lifts. While another one runs, `busy` asks about it. When the body leaves out
 * all of it, `leftOut` says what and why, or `refused` for the first exercise of an empty workout.
 */
export function useStart() {
  const { workout, body } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<Navigation>();
  const [leftOut, setLeftOut] = useState<LeftOut | null>(null);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const starting = useRef(false);
  const start = async (routine: Routine, how: How = {}) => {
    const { asPlanned = [], isFirst = false } = how;
    if (starting.current || routine.sport !== "lift") return;
    starting.current = true;
    try {
      const today = momentOf(new Date()).day;
      const result = await workout.start(routine, today, asPlanned);
      if (result.state === "started") navigation.navigate("Workout");
      else if (result.state === "running") setBusy({ routine, how, running: result.name });
      else {
        const [first] = routine.exercises;
        const why = isFirst && first && notToday(first, await body.read(today));
        if (first && why) {
          const ask = result.items[0]?.ask ?? null;
          setRefused({ routine, name: first.name, why, ask });
          return;
        }
        const changes = result.items.map((item): Change => {
          const exercise = routine.exercises.find((e) => keyOf(e) === item.key);
          return { key: item.key, name: exercise?.name ?? "", kind: "out", why: item.why };
        });
        setLeftOut({ changes, items: result.items });
      }
    } catch (error) {
      addLog(`[Lifting] Could not start the workout: ${error}`, "ERROR");
      show("The workout couldn’t be started. Try again.");
    } finally {
      starting.current = false;
    }
  };
  const discardAndStart = async ({ routine, how }: Busy) => {
    setBusy(null);
    try {
      await workout.discard();
    } catch (error) {
      addLog(`[Lifting] Could not discard the workout: ${error}`, "ERROR");
      show("The workout couldn’t be discarded. Try again.");
      return;
    }
    await start(routine, how);
  };
  return {
    ...{ start, discardAndStart, leftOut, refused, busy },
    close: () => {
      setLeftOut(null);
      setRefused(null);
      setBusy(null);
    },
  };
}

/** What a start asks or says. `onOther` opens Something else today. */
export function StartSheets({
  starting,
  onOther,
}: {
  starting: ReturnType<typeof useStart>;
  onOther: () => void;
}) {
  const { leftOut, close } = starting;
  return (
    <>
      <Sheet
        title="Left out today"
        open={leftOut !== null}
        onClose={close}
        footer={
          <Button
            kind="soft"
            label="Something else today"
            onPress={() => {
              close();
              onOther();
            }}
          />
        }
      >
        {leftOut && <TodayList changes={leftOut.changes} items={leftOut.items} />}
      </Sheet>
      <RefusedSheet starting={starting} />
      <BusySheet starting={starting} />
    </>
  );
}

function RefusedSheet({ starting }: { starting: ReturnType<typeof useStart> }) {
  const { colors } = useTheme();
  const { refused, close, start } = starting;
  const [asked, setAsked] = useState<Refused | null>(null);
  const isAsking = refused !== null && asked === refused;
  const doIt = () => {
    if (!refused) return;
    close();
    void start(refused.routine, {
      asPlanned: refused.routine.sport === "lift" ? refused.routine.exercises.map(keyOf) : [],
    });
  };
  return (
    <Sheet
      title={isAsking ? (refused.ask ?? "") : (refused?.name ?? "")}
      open={refused !== null}
      onClose={close}
      footer={
        isAsking ? (
          <>
            <Button kind="soft" label="Not today" onPress={close} />
            <Button kind="danger" label="Do it anyway" onPress={doIt} />
          </>
        ) : (
          <Button
            kind="soft"
            label="Do as planned"
            onPress={() => (refused?.ask ? setAsked(refused) : doIt())}
          />
        )
      }
    >
      {!isAsking && <Text style={[styles.text, { color: colors.redInk }]}>{refused?.why}</Text>}
    </Sheet>
  );
}

function BusySheet({ starting }: { starting: ReturnType<typeof useStart> }) {
  const { colors } = useTheme();
  const navigation = useNavigation<Navigation>();
  const running = useRunning();
  const { busy, close, discardAndStart } = starting;
  const sets = running?.session.exercises.flatMap((e) => e.sets).filter((set) => !set.warmup) ?? [];
  const done = sets.filter((set) => set.completedAt !== null).length;
  const name = busy?.running ?? "";
  const lost = done ? ` If you discard ${name}, ${done === 1 ? "it" : "they"} won’t be saved.` : "";
  return (
    <Sheet
      title={`${name} is still running`}
      open={busy !== null}
      onClose={close}
      footer={
        <>
          <Button
            kind="main"
            label={`Back to ${name}`}
            onPress={() => {
              close();
              navigation.navigate("Workout");
            }}
          />
          <Button
            kind="danger"
            label={`Discard ${name} and start ${busy?.routine.name ?? ""}`}
            onPress={() => busy && void discardAndStart(busy)}
          />
        </>
      }
    >
      <Text style={[styles.text, { color: colors.ink }]}>
        {`You ticked ${done} of ${sets.length} sets.${lost}`}
      </Text>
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
  text: { fontFamily: FONT.medium, fontSize: SIZE.text },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small, fontVariant: ["tabular-nums"] },
});
