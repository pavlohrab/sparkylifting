import { StyleSheet, View } from "react-native";
import type { Intensity } from "../core/poolTypes";
import { Chip } from "./Chip";

const ALL: Intensity[] = [50, 60, 70, 80, 90, 100];

/** How hard it is, one tap. */
export function IntensityRow(p: { value: Intensity; onChange: (next: Intensity) => void }) {
  return (
    <View style={styles.row}>
      {ALL.map((value) => (
        <Chip
          key={value}
          label={`${value}%`}
          spoken={`Intensity ${value}%`}
          on={p.value === value}
          onPress={() => p.onChange(value)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
});
