/** Where the person connects the app to their SparkyFitness server, with an address and a key. */
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useRef, useState } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { OLDEST_VERSION, type ConnectResult } from "../services/connectionTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { BackBar } from "../ui/BackBar";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { SheetInput } from "../ui/SheetInput";
import { ToastSlot, useToast } from "../ui/Toast";
import { useKeyboard } from "../ui/useKeyboard";

/** `stopped` says nothing, because a later tap took its place. */
type Reason = Exclude<Extract<ConnectResult, { ok: false }>["reason"], "stopped">;

const PROBLEM: Record<Reason, [title: string, help?: string]> = {
  address: [
    "We can’t find this address",
    "Check it for typing mistakes. If your server is at home, your phone has to be on the same Wi-Fi or VPN.",
  ],
  key: [
    "Your server doesn’t accept this key",
    "The address is right. In SparkyFitness, open Settings, search for API Key Management, press Generate New Key and paste the key here.",
  ],
  https: [
    "Your server needs https",
    "Use an address that starts with https://, so nobody can read your key on the way.",
  ],
  offline: [
    "Your phone has no internet",
    "Turn on Wi-Fi or mobile data and try again. What you typed stays here.",
  ],
  readOnly: [
    "This key can only read",
    "In SparkyFitness, make a new key with full access. Without it we can’t save your workouts.",
  ],
  version: [`This needs SparkyFitness ${OLDEST_VERSION} or newer. Update your server first.`],
  busy: ["Your server is busy", "Wait a minute and try again."],
  silent: ["Your server doesn’t answer", "Check the address, or try again in a minute."],
  phone: ["Your phone couldn’t save the connection", "Try again, or restart your phone."],
};

export function Connect({ navigation }: NativeStackScreenProps<LiftingStackParamList, "Connect">) {
  const { connection, routines, settings, sync } = useServices();
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboard();
  const { show } = useToast();
  const [address, setAddress] = useState("");
  const [key, setKey] = useState("");
  const [problem, setProblem] = useState<Reason | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const busy = useRef(false);
  const [hasRoutine, setHasRoutine] = useState(false);
  const hasWorkout = sync.status().total > 0;

  useEffect(() => {
    routines.list().then(
      (all) => setHasRoutine(all.length > 0),
      (error: unknown) => addLog(`[Lifting] Could not read the routines: ${error}`, "ERROR"),
    );
  }, [routines]);

  // For a key that stopped working, so only the key has to be typed again.
  useEffect(() => {
    connection.address().then(
      (saved) => saved && setAddress((typed) => typed || saved),
      (error: unknown) => addLog(`[Lifting] Could not read the address: ${error}`, "ERROR"),
    );
  }, [connection]);

  const connect = async () => {
    if (busy.current) return;
    if (!address.trim()) return show("Enter the address of your server");
    if (!key.trim()) return show("Paste your API key too");
    busy.current = true;
    setIsBusy(true);
    setProblem(null);
    Keyboard.dismiss();
    const isFirst = navigation.getState().routes.some(({ name }) => name === "Welcome");
    // The error isn't in the log, because its text could have the key.
    const result = await connection.connect(address, key).catch((): ConnectResult => {
      addLog("[Lifting] Could not connect", "ERROR");
      return { ok: false, reason: "phone" };
    });
    if (!result.ok) {
      busy.current = false;
      setIsBusy(false);
      if (result.reason !== "stopped") setProblem(result.reason);
      return;
    }
    void sync.now();
    if (isFirst) {
      // When this fails, Welcome only comes back at the next start.
      await settings.setStarted().catch((error: unknown) => {
        addLog(`[Lifting] Could not save that Welcome is done: ${error}`, "ERROR");
      });
    }
    // The person can have gone back while it was connecting. Welcome is done all the same, unless
    // they have left it meanwhile.
    if (isFirst) {
      if (navigation.getState().routes.some(({ name }) => name === "Welcome")) {
        navigation.reset({ index: 0, routes: [{ name: "Tabs" }] });
      }
    } else if (navigation.isFocused()) navigation.goBack();
  };

  const [title, help] = problem ? PROBLEM[problem] : [];

  return (
    <Screen>
      <View style={[styles.fill, { paddingBottom: keyboard || bottom }]}>
        <BackBar title="Connect SparkyFitness" onBack={() => navigation.goBack()} />
        <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
          <SheetInput
            label="Address"
            value={address}
            onChangeText={setAddress}
            placeholder="fitness.example.org"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <SheetInput
            label="API key"
            value={key}
            onChangeText={setKey}
            placeholder="Paste your key"
            // Shown, and Android's keyboard learns nothing that is typed here.
            keyboardType="visible-password"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {title ? (
            <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.problem}>
              <Text style={[styles.title, { color: colors.redInk }]}>{title}</Text>
              {help && <Text style={[styles.text, { color: colors.redInk }]}>{help}</Text>}
            </View>
          ) : (
            <Text style={[styles.text, styles.problem, { color: colors.ink2 }]}>
              The key stays on this phone.
            </Text>
          )}
          <View style={styles.end}>
            {(hasWorkout || hasRoutine) && (
              <Text style={[styles.text, { color: colors.ink2 }]}>
                Your workouts and routines on this phone go to SparkyFitness too.
              </Text>
            )}
            <Button
              kind="main"
              label={isBusy ? "Connecting…" : "Connect"}
              disabled={isBusy}
              onPress={() => void connect()}
            />
          </View>
        </ScrollView>
        <ToastSlot />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flexGrow: 1, paddingHorizontal: SIZE.gutter, paddingBottom: 16 },
  problem: { gap: 4, marginTop: 14 },
  title: { fontFamily: FONT.bold, fontSize: SIZE.text },
  text: { fontFamily: FONT.medium, fontSize: SIZE.small },
  end: { flexGrow: 1, justifyContent: "flex-end", gap: 10, paddingTop: 18 },
});
