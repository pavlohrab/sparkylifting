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
  "The SparkyFitness app wrote workouts in the last 30 days. If it still does, they can be there twice. Stop it there, or turn this off.";
const ALLOW =
  "Allow SparkyLifting to read and write exercise in Health Connect. Then turn this on.";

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
      const stored = access !== "missing" && (await health.isOn());
      // A later read knows better
      if (turn !== latest.current) return;
      const on = stored && access === "allowed";
      setRow((was) =>
        access === "missing" ? null : { on, lost: stored && !on, twice: on && !!was?.twice },
      );
      if (access === "allowed") setWasRefused(false);
      if (!on) return;
      // Not waited for: it reads a month of workouts, and the switch has to work meanwhile.
      health.otherAppWrites().then(
        (twice) => {
          if (turn === latest.current) setRow((was) => was && { ...was, twice });
        },
        (error: unknown) => addLog(`[Lifting] Could not read Health Connect: ${error}`, "WARNING"),
      );
    } catch (error) {
      addLog(`[Lifting] Could not read Health Connect: ${error}`, "ERROR");
      // We don't know that anything is written, so the switch doesn't say so
      if (turn === latest.current) setRow((was) => was && { on: false, lost: false, twice: false });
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

  const openSettings = () => {
    try {
      health.openSettings();
    } catch (error) {
      addLog(`[Lifting] Could not open Health Connect: ${error}`, "ERROR");
      show("Health Connect didn’t open. Open it in your phone’s settings.");
    }
  };

  if (!row) return null;
  const isNotAllowed = !row.on && (row.lost || wasRefused);
  const note = row.twice ? TWICE : isNotAllowed ? ALLOW : null;
  return (
    <View>
      <SwitchRow
        label="Health Connect"
        on={row.on}
        onPress={() => (row.on ? void change("off") : setIsAsking(true))}
      />
      {note && <Text style={[styles.note, { color: colors.redInk }]}>{note}</Text>}
      {isNotAllowed && <Button kind="soft" label="Open Health Connect" onPress={openSettings} />}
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
