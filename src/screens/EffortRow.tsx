/** How hard the set was, above the number keys. A second tap on an answer takes it back. */
import { StyleSheet, Text, View } from "react-native";
import type { LiveSet } from "../core/running";
import type { Effort } from "../services/settingsTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { Chip } from "../ui/Chip";

/** By the reps that were left. The last one is for four and more. */
const LEFT = [0, 1, 2, 3, 4];

export function EffortRow(p: {
  effort: Exclude<Effort, "off">;
  set: LiveSet;
  onChange: (to: { rir: number | null; rpe: number | null }) => void;
}) {
  const { colors } = useTheme();
  const { rir, rpe } = p.set;
  const chosen = rir ?? (rpe === null ? null : 10 - rpe);
  const isRpe = p.effort === "rpe";
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: colors.ink2 }]}>
        {p.effort === "words" ? "Reps you had left" : p.effort.toUpperCase()}
      </Text>
      {LEFT.map((left) => {
        const shown = isRpe ? (left === 4 ? "6−" : `${10 - left}`) : left === 4 ? "4+" : `${left}`;
        const on = chosen === left;
        return (
          <Chip
            key={left}
            label={shown}
            spoken={isRpe ? `RPE ${10 - left}` : `${shown} ${left === 1 ? "rep" : "reps"} left`}
            on={on}
            onPress={() =>
              p.onChange({
                rir: on || isRpe ? null : left,
                rpe: on || !isRpe ? null : 10 - left,
              })
            }
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  label: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
