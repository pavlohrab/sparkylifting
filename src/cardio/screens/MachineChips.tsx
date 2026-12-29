/** One machine out of all, as chips. */
import { StyleSheet, View } from "react-native";
import { MACHINE_LIST } from "../../screens/cardioNames";
import { Chip } from "../../ui/Chip";
import type { Machine } from "../core";
import { machineName } from "./words";

export function MachineChips(p: { chosen: Machine | null; onChoose: (machine: Machine) => void }) {
  return (
    <View style={styles.chips}>
      {MACHINE_LIST.map((machine) => (
        <Chip
          key={machine}
          label={machineName(machine)}
          on={p.chosen === machine}
          onPress={() => p.onChoose(machine)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: "row", flexWrap: "wrap", gap: 10 } });
