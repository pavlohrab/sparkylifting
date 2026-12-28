/** The switch in Settings for writing workouts into Health Connect. */
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { SwitchRow } from "../ui/SwitchRow";
import { useToast } from "../ui/Toast";

const TWICE =
  "The SparkyFitness app writes your workouts too, so each one would be there twice. Turn this off, or stop it in the SparkyFitness app.";
const ALLOW =
  "Open Health Connect in your phone’s settings and allow SparkyLifting to read and write exercise. Then turn this on.";

/** `lost`: on, but the permission was taken away, so nothing is written. */
type Row = { on: boolean; lost: boolean; twice: boolean };

export function HealthRow() {
  const { health } = useServices();
  const { colors } = useTheme();
  const { show } = useToast();
  // Null until it is read, and on a phone without Health Connect.
  const [row, setRow] = useState<Row | null>(null);
  const [wasRefused, setWasRefused] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const latest = useRef(0);
  const busy = useRef(false);

  const read = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const access = await health.access();
      let next: Row | null = null;
      if (access !== "missing") {
        const stored = await health.isOn();
        const on = stored && access === "allowed";
        const twice =
          on &&
          (await health.otherAppWrites().catch((error: unknown) => {
            addLog(`[Lifting] Could not read Health Connect: ${error}`, "WARNING");
            return false;
          }));
        next = { on, lost: stored && !on, twice };
      }
      // A later read knows better
      if (turn !== latest.current) return;
      setRow(next);
      if (access === "allowed") setWasRefused(false);
    } catch (error) {
      addLog(`[Lifting] Could not read Health Connect: ${error}`, "ERROR");
    }
  }, [health]);

  // Also when the person comes back from the settings of the phone.
  useFocusEffect(
    useCallback(() => {
      void read();
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") void read();
      });
      return () => listener.remove();
    }, [read]),
  );

  const change = async (to: "on" | "off") => {
    setIsAsking(false);
    if (busy.current) return;
    busy.current = true;
    try {
      if (to === "off") await health.turnOff();
      const refused = to === "on" && (await health.turnOn()) === "refused";
      await read();
      setWasRefused(refused);
    } catch (error) {
      addLog(`[Lifting] Could not change Health Connect: ${error}`, "ERROR");
      show("Health Connect couldn’t be changed. Try again.");
    }
    busy.current = false;
  };

  if (!row) return null;
  const note = row.twice ? TWICE : !row.on && (row.lost || wasRefused) ? ALLOW : null;
  return (
    <View>
      <SwitchRow
        label="Health Connect"
        on={row.on}
        onPress={() => (row.on ? void change("off") : setIsAsking(true))}
      />
      {note && <Text style={[styles.note, { color: colors.redInk }]}>{note}</Text>}
      <Sheet
        title="Does the SparkyFitness app already write your workouts?"
        open={isAsking}
        onClose={() => setIsAsking(false)}
      >
        <View style={styles.ask}>
          <Button kind="main" label="No, turn it on" onPress={() => void change("on")} />
          <Button kind="soft" label="Yes, leave it off" onPress={() => void change("off")} />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { fontFamily: FONT.medium, fontSize: SIZE.small },
  ask: { gap: 10 },
});
