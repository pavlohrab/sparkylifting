/** An empty workout, and what it is for. */
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CARDIO } from "../cardio/switch";
import { momentOf } from "../core/body";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { useServices } from "../services/types";
import { FONT, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";

type Kind = "Lifting" | "Pool" | "Cardio";

export function EmptyStart(p: {
  /** With swimming off there is no pool. */
  swimming: boolean;
}) {
  const { colors } = useTheme();
  const { swims } = useServices();
  const { show } = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<LiftingStackParamList>>();
  const [open, setOpen] = useState(false);
  const kinds: Kind[] = [
    "Lifting",
    ...(p.swimming ? (["Pool"] as const) : []),
    ...(CARDIO ? (["Cardio"] as const) : []),
  ];
  const startPool = async () => {
    try {
      const result = await swims.startEmpty(momentOf(new Date()).day);
      if (result.state === "started") navigation.navigate("Swim");
      else if (result.state === "running") show(`${result.name} is still running.`);
    } catch (error) {
      addLog(`[Lifting] Could not start the pool training: ${error}`, "ERROR");
      show("The workout couldn’t be started. Try again.");
    }
  };
  const choose = (kind: Kind) => {
    setOpen(false);
    if (kind === "Pool") void startPool();
    else if (kind === "Cardio") navigation.navigate("Cardio", { empty: true });
    else navigation.navigate("ChooseExercise", { returnTo: "Tabs", one: true });
  };
  return (
    <View style={styles.button}>
      <Button kind="soft" label="Start an empty workout" onPress={() => setOpen(true)} />
      <Sheet title="Start an empty workout" open={open} onClose={() => setOpen(false)}>
        <View>
          {kinds.map((kind) => (
            <Press
              key={kind}
              label={kind}
              onPress={() => choose(kind)}
              style={{ ...styles.row, borderColor: colors.line }}
            >
              <Text style={[styles.name, { color: colors.ink }]}>{kind}</Text>
              <Icon name="chevron-right" />
            </Press>
          ))}
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { marginTop: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 64,
    borderBottomWidth: 1,
  },
  name: { fontFamily: FONT.bold, fontSize: 18 },
});
