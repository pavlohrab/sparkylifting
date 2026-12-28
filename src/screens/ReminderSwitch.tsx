/** The switch in Settings for the notification about missed muscles. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "../ui/Press";
import { useToast } from "../ui/Toast";

const LABEL = "Remind me about missed muscles";

export function ReminderSwitch() {
  const { colors } = useTheme();
  const { reminders } = useServices();
  const { show } = useToast();
  const [on, setOn] = useState(false);

  useFocusEffect(
    useCallback(() => {
      reminders.read().then(
        ({ notification }) => setOn(notification),
        (error: unknown) => addLog(`[Lifting] Could not read the reminder: ${error}`, "ERROR"),
      );
    }, [reminders]),
  );

  const flip = async () => {
    try {
      const now = await reminders.setNotification(!on);
      setOn(now);
      if (!on && !now) show("Allow notifications in your phone’s settings.");
    } catch (error) {
      addLog(`[Lifting] Could not change the reminder: ${error}`, "ERROR");
      show("The reminder couldn’t be changed. Try again.");
    }
  };

  return (
    <Press
      role="switch"
      label={LABEL}
      state={{ checked: on }}
      onPress={() => void flip()}
      scale={0.98}
      style={styles.row}
    >
      <Text style={[styles.text, { color: colors.ink }]}>{LABEL}</Text>
      <View style={[styles.track, { backgroundColor: on ? colors.action : colors.line }]}>
        <View style={[styles.knob, { backgroundColor: colors.bg }, on && styles.atEnd]} />
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  text: { flex: 1, fontFamily: FONT.semibold, fontSize: SIZE.text },
  track: { width: 52, height: 30, padding: 3, borderRadius: 15 },
  knob: { width: 24, height: 24, borderRadius: 12 },
  atEnd: { alignSelf: "flex-end" },
});
