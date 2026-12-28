import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { WelcomeArt } from "../ui/WelcomeArt";

export function Welcome({ navigation }: NativeStackScreenProps<LiftingStackParamList, "Welcome">) {
  const { settings } = useServices();
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const leaving = useRef(false);

  const start = async () => {
    if (leaving.current) return;
    leaving.current = true;
    // When this fails, Welcome only comes back at the next start.
    await settings.setStarted().catch((error: unknown) => {
      addLog(`[Lifting] Could not save that Welcome is done: ${error}`, "ERROR");
    });
    navigation.replace("Tabs");
  };

  const connect = () => {
    if (!leaving.current) navigation.navigate("Connect");
  };

  return (
    <Screen top="now">
      <ScrollView contentContainerStyle={styles.screen}>
        <View style={[styles.top, { backgroundColor: colors.now }]}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.name, { color: colors.onNow }]}
          >
            SparkyLifting
          </Text>
          <WelcomeArt />
        </View>
        <View style={[styles.actions, { paddingBottom: bottom + 20 }]}>
          <Button label="Start training" kind="main" onPress={start} />
          <Text style={[styles.line, { color: colors.ink2 }]}>
            Your workouts stay on this phone.
          </Text>
          <Button label="Connect SparkyFitness" kind="main" onPress={connect} />
          <Text style={[styles.line, { color: colors.ink2 }]}>
            Your workouts are saved on your server.
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1 },
  top: { flexGrow: 1, gap: 16, paddingTop: 92, paddingHorizontal: 20, paddingBottom: 22 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.title, letterSpacing: -1 },
  actions: { gap: 10, paddingTop: 20, paddingHorizontal: SIZE.gutter },
  line: { fontFamily: FONT.medium, fontSize: SIZE.small, textAlign: "center" },
});
