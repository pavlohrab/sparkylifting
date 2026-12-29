/** How hard a part of a pool training is, in one tap. */
import { StyleSheet, Text, View } from "react-native";
import type { Intensity } from "../core/poolTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Chip } from "./Chip";

const ALL: Intensity[] = [50, 60, 70, 80, 90, 100];

export function IntensityRow(p: { value: Intensity; onChange: (next: Intensity) => void }) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.ink2 }]}>Intensity</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  label: { fontFamily: FONT.medium, fontSize: SIZE.small },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
