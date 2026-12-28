/** Today's cardio on Train, as one row like a routine. */
import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Offer } from "../cardio/services/types";
import { CARDIO } from "../cardio/switch";
import { momentOf } from "../core/body";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "../ui/Press";
import { Still } from "./BuilderRow";
import { MACHINES } from "./cardioNames";
import type { useStart } from "./TrainWorkout";

export function CardioToday(p: {
  start: ReturnType<typeof useStart>["startCardio"];
  /** The workouts that a routine below starts today. They don't stand here too. */
  listed: string[];
}) {
  const { start } = p;
  const { cardio } = useServices();
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const focused = useIsFocused();
  const [offer, setOffer] = useState<Offer | null>(null);
  useEffect(() => {
    if (!CARDIO || !focused) return;
    let on = true;
    const read = () =>
      void cardio.today(momentOf(new Date()).day).then(
        (next) => on && setOffer(next),
        (error: unknown) => addLog(`[Lifting] Could not read the cardio: ${error}`, "ERROR"),
      );
    read();
    const stop = cardio.onChange(read);
    return () => {
      on = false;
      stop();
    };
  }, [cardio, focused]);

  if (offer?.state === "closed") {
    return (
      <View style={styles.closed}>
        <Text style={[styles.name, { color: colors.ink }]}>No cardio today</Text>
        <Text style={[styles.sub, { color: colors.ink2 }]}>{offer.line}</Text>
      </View>
    );
  }
  if (offer?.state !== "offer" || p.listed.includes(offer.session.id)) return null;
  const { session, min, line } = offer;
  const { machine } = session;
  const text = line || `${MACHINES[machine].name}, ${min} min`;
  return (
    <View style={[styles.row, { borderColor: colors.line }]}>
      <Press
        label={`${session.name}, ${text}`}
        onPress={() => navigation.navigate("Cardio", { machine })}
        scale={0.98}
        style={styles.open}
      >
        <Still catalogId={MACHINES[machine].catalogId} name={session.name} />
        <View style={styles.grow}>
          <Text style={[styles.name, { color: colors.ink }]}>{session.name}</Text>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{text}</Text>
        </View>
      </Press>
      {machine !== "timer" && (
        <Press
          label={`Start ${session.name}`}
          onPress={() => void start({ machine }, session.name)}
          style={{ ...styles.start, backgroundColor: colors.soft }}
        >
          <Text style={[styles.startText, { color: colors.ink }]}>Start</Text>
        </Press>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  closed: { paddingVertical: 9 },
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1 },
  open: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 82,
    paddingVertical: 9,
  },
  start: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: SIZE.buttonRadius,
  },
  startText: { fontFamily: FONT.bold, fontSize: SIZE.text },
  grow: { flex: 1 },
  name: { fontFamily: FONT.bold, fontSize: 18 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
