/** How hard a part of a pool training is, in one tap. */
import { StyleSheet, Text, View } from "react-native";
import type { Intensity } from "../core/poolTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Chip } from "./Chip";

const ALL: Intensity[] = [50, 60, 70, 80, 90, 100];

export function IntensityRow(p: {
  value: Intensity;
  /** The hardest one that today allows. The others aren't offered. */
  most?: Intensity;
  onChange: (next: Intensity) => void;
}) {
  const most = p.most ?? 100;
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.label, { color: colors.ink2 }]}>Intensity</Text>
      <View style={styles.row}>
        {ALL.filter((value) => value <= most).map((value) => (
          <Chip
            key={value}
            label={`${value}%`}
            spoken={`Intensity ${value}%`}
            on={p.value === value}
            onPress={() => p.onChange(value)}
          />
        ))}
      </View>
      {most < 100 && (
        <Text style={[styles.label, { color: colors.ink2 }]}>{`At most ${most}% today.`}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  label: { fontFamily: FONT.medium, fontSize: SIZE.small },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
