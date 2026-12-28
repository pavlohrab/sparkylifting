/** In Settings: connect SparkyFitness and disconnect, and a key that stopped working. */
import { type NavigationProp, useIsFocused, useNavigation } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { type ColorName, FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";

const BROKEN = {
  key: "SparkyFitness doesn’t accept the key anymore. Add a new one.",
  readonly: "This key can’t save workouts. Add one with full access.",
};

export function SparkyRows() {
  const { colors } = useTheme();
  const { connection, sync } = useServices();
  const { navigate } = useNavigation<NavigationProp<LiftingStackParamList>>();
  const { show } = useToast();
  const focused = useIsFocused();
  const { state, sent, total } = useSyncExternalStore(sync.onChange, sync.status);
  // Undefined until it is read, so no row shows that could be the wrong one.
  const [account, setAccount] = useState<string | null>();
  const [isAsking, setIsAsking] = useState(false);
  const leaving = useRef(false);

  const read = useCallback(() => {
    connection.account().then(setAccount, (error: unknown) => {
      addLog(`[Lifting] Could not read the connection: ${error}`, "ERROR");
    });
  }, [connection]);
  // When it comes into view, and when the sync tells of a change, such as a new connection.
  useEffect(() => {
    if (!focused) return;
    read();
    return sync.onChange(read);
  }, [focused, read, sync]);

  const disconnect = async () => {
    if (leaving.current) return;
    leaving.current = true;
    setIsAsking(false);
    try {
      await connection.disconnect();
    } catch {
      addLog("[Lifting] Could not disconnect", "ERROR");
      show("We couldn’t disconnect. Try again.");
    }
    read();
    leaving.current = false;
  };

  const row = (label: string, onPress: () => void, color: ColorName = "ink") => (
    <Press label={label} onPress={onPress} style={{ ...styles.row, borderColor: colors.line }}>
      <Text style={[styles.label, { color: colors[color] }]}>{label}</Text>
    </Press>
  );
  const toConnect = () => navigate("Connect");

  if (account === undefined) return null;
  if (account === null) return <View>{row("Connect SparkyFitness", toConnect)}</View>;
  return (
    <View>
      {(state === "key" || state === "readonly") && row(BROKEN[state], toConnect, "redInk")}
      {state === "done" && total > 0 && sent === total && (
        <Text style={[styles.status, { color: colors.ink2 }]}>
          All saved workouts are in SparkyFitness.
        </Text>
      )}
      {row("Disconnect", () => setIsAsking(true), "redInk")}
      <Sheet
        title="Disconnect from SparkyFitness?"
        open={isAsking}
        onClose={() => setIsAsking(false)}
      >
        <View style={styles.ask}>
          <Text style={[styles.status, { color: colors.ink2 }]}>
            Your workouts stay on this phone.
          </Text>
          <Button kind="danger" label="Disconnect" onPress={() => void disconnect()} />
          <Button kind="soft" label="Stay connected" onPress={() => setIsAsking(false)} />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    justifyContent: "center",
    minHeight: SIZE.button,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  label: { fontFamily: FONT.bold, fontSize: SIZE.text },
  status: { fontFamily: FONT.medium, fontSize: SIZE.text },
  ask: { gap: 10 },
});
