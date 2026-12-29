/** A finished swim in its sheet: its parts and muscles. */
import { StyleSheet, Text, View } from "react-native";
import { partsOf, swimParts } from "../core/pastSwims";
import type { PoolPart } from "../core/poolTypes";
import { workedInSwim } from "../core/saved";
import type { WorkoutRecord } from "../core/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { BodyMap } from "../ui/BodyMap";
import { setText } from "./pastWords";
import { partSaid } from "./poolWords";
import { clock } from "./words";

/** Each part with what was done of it, and its time where the person said it. */
export function SwimLines({ workout }: { workout: WorkoutRecord }) {
  const { colors } = useTheme();
  const said = (part: PoolPart) => partSaid(part, workout.poolMeters);
  return (
    <>
      {/* As with lifting, what has no tick isn't shown */}
      {workout.exercises
        .filter(({ sets }) => sets.length > 0)
        .map((exercise) => (
          <View key={exercise.entryId} style={styles.exercise}>
            <Text style={[styles.name, { color: colors.ink }]}>{exercise.name}</Text>
            <Text style={[styles.text, { color: colors.ink2 }]}>
              {[
                partsOf(exercise).map(said).join("; ") ||
                  exercise.sets.map((set) => setText(exercise.key, set)).join(", "),
                ...(exercise.seconds ? [clock(exercise.seconds)] : []),
                ...(exercise.last ? [`last one ${exercise.last} s`] : []),
              ].join(", ")}
            </Text>
          </View>
        ))}
    </>
  );
}

export function SwimDone({ workout }: { workout: WorkoutRecord }) {
  const { colors } = useTheme();
  const parts = swimParts(workout.exercises);
  return (
    <>
      <SwimLines workout={workout} />
      {parts.length > 0 && (
        <>
          <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
            Muscles you worked
          </Text>
          <BodyMap levels={workedInSwim(parts)} />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  exercise: { marginTop: 14 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.text },
  head: { marginTop: 16, marginBottom: 4, fontFamily: FONT.bold, fontSize: SIZE.text },
  text: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
