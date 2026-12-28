/** The machines of cardio, as rows. */
import { StyleSheet, Text } from "react-native";
import type { SessionMachine } from "../cardio/core";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "../ui/Press";
import { MACHINES } from "./cardioNames";

export function CardioList(p: { onChoose: (machine: SessionMachine) => void }) {
  const { colors } = useTheme();
  return (Object.keys(MACHINES) as SessionMachine[]).map((machine) => (
    <Press
      key={machine}
      label={MACHINES[machine].name}
      onPress={() => p.onChoose(machine)}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <Text style={[styles.name, { color: colors.ink }]}>{MACHINES[machine].name}</Text>
    </Press>
  ));
}

const styles = StyleSheet.create({
  row: { minHeight: 56, justifyContent: "center", paddingVertical: 8, borderBottomWidth: 1 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.h3 },
});
