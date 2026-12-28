/**
 * On Train, after the first workouts came from the server: injuries and marks of pain don't come
 * with them, so the person is asked once. `StillHurts` needs a mark and this card needs none, so
 * the two are never there together.
 */
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";

export function InjuryQuestion() {
  const { colors } = useTheme();
  const { body, sync } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const [asks, setAsks] = useState(false);
  const last = useRef(0);

  const refresh = useCallback(async () => {
    const now = ++last.current;
    try {
      const next = await body.asksInjuries();
      if (now === last.current) setAsks(next);
    } catch (error) {
      addLog(`[Lifting] Could not read whether to ask for injuries: ${error}`, "ERROR");
    }
  }, [body]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      // The workouts can arrive while Train is open
      return sync.onChange(() => void refresh());
    }, [refresh, sync]),
  );

  const no = async () => {
    try {
      await body.noInjuries();
    } catch (error) {
      addLog(`[Lifting] Could not save the answer about injuries: ${error}`, "ERROR");
      show("That couldn’t be saved. Try again.");
    }
    await refresh();
  };

  if (!asks) return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.soft }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        Are you injured, or does anything hurt?
      </Text>
      <Text style={[styles.sub, { color: colors.ink2 }]}>
        Your workouts are here. Injuries stay on the phone where you added them.
      </Text>
      <Button
        kind="main"
        label="Yes, add it"
        onPress={() => navigation.navigate("YourBody", { hurts: true })}
      />
      <Button kind="soft" label="No" onPress={() => void no()} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 8, marginBottom: 20, borderRadius: SIZE.buttonRadius },
  title: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
