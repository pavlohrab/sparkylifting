/** The machines of cardio, as rows. */
import { StyleSheet, Text } from "react-native";
import type { Machine } from "../cardio/core";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { Still } from "./BuilderRow";
import { MACHINE_LIST, MACHINES } from "./cardioNames";

export function CardioList(p: { onChoose: (machine: Machine) => void }) {
  const { colors } = useTheme();
  return MACHINE_LIST.map((machine) => (
    <Press
      key={machine}
      label={MACHINES[machine].name}
      onPress={() => p.onChoose(machine)}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <Still catalogId={MACHINES[machine].catalogId} name={MACHINES[machine].name} />
      <Text style={[styles.name, { color: colors.ink }]}>{MACHINES[machine].name}</Text>
      <Icon name="chevron-right" />
    </Press>
  ));
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  name: { flex: 1, fontFamily: FONT.bold, fontSize: SIZE.h3 },
});
