import { useMemo } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { MUSCLE_NAME } from "../catalog/labels";
import type { Muscle } from "../catalog/types";
import type { RoutineExercise } from "../core/routineTypes";
import { routineMinutes } from "../core/shorten";
import { setsPerMuscle } from "../core/volume";
import { FONT, SIZE, useTheme } from "../theme";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";
import { counted } from "./BuilderRow";

const MUSCLES = { usual: 5, largeText: 3 };

export const aboutMinutes = (exercises: RoutineExercise[]) =>
  `about ${Math.max(5, Math.round(routineMinutes(exercises) / 5) * 5)} min`;

/** From so many sets on, a muscle is a main one of the routine. */
const MAIN_SETS = 3;

export function Volume({ exercises }: { exercises: RoutineExercise[] }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const large = fontScale > 1.3;
  const most = large ? MUSCLES.largeText : MUSCLES.usual;
  const all = Object.entries(setsPerMuscle(exercises)) as [Muscle, number][];
  const level = (count: number) => (count >= MAIN_SETS ? "main" : "helping");
  // As text, so that a held button draws the body again only when a color changes
  const colored = JSON.stringify(Object.fromEntries(all.map(([m, count]) => [m, level(count)])));
  const levels = useMemo(() => JSON.parse(colored) as BodyLevels, [colored]);
  const sets = all.sort(([, a], [, b]) => b - a).slice(0, most);
  return (
    <View testID="volume" style={[styles.volume, large && styles.stacked]}>
      {/* The muscles beside it say the same. */}
      <View importantForAccessibility="no-hide-descendants" style={styles.body}>
        <BodyMap levels={levels} />
      </View>
      <View style={!large && styles.muscles}>
        <Text accessibilityRole="header" style={[styles.small, { color: colors.ink }]}>
          Sets per muscle
        </Text>
        {sets.map(([muscle, count]) => (
          <View
            key={muscle}
            accessible
            accessibilityLabel={`${MUSCLE_NAME[muscle]}, ${counted(count, "set")}`}
            style={styles.muscle}
          >
            <Text style={[styles.sub, styles.muscleName, { color: colors.ink2 }]}>
              {MUSCLE_NAME[muscle]}
            </Text>
            <Text style={[styles.sub, styles.count, { color: colors.ink }]}>{count}</Text>
          </View>
        ))}
        {all.length > most && (
          <Text style={[styles.sub, { color: colors.ink2 }]}>and {all.length - most} more</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  volume: { flexDirection: "row", gap: 16, marginTop: 16, marginBottom: 4 },
  // Beside the body, a word such as Hamstrings would break on a narrow phone
  stacked: { flexDirection: "column" },
  body: { width: "44%", maxWidth: 168 },
  small: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  muscles: { flex: 1 },
  muscle: { flexDirection: "row", gap: 8 },
  muscleName: { flex: 1 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  count: { fontFamily: FONT.bold },
});
