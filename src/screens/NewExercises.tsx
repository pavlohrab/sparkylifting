/** "New exercises" in the sheet of a muscle: what to try next, and with which weight. */
import { type NavigationProp, useNavigation } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { momentOf } from "../core/body";
import { isSaidEach } from "../core/volume";
import { addLog } from "../log";
import type { LiftingStackParamList } from "../navigation";
import { NEW_REPS, type NewExercise, newExercises } from "../services/firstWeights";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";

type Props = { muscle: string; done: string[]; onOpen: () => void };

export function NewExercises({ muscle, done, onOpen }: Props) {
  const { colors } = useTheme();
  const { workout } = useServices();
  const { navigate } = useNavigation<NavigationProp<LiftingStackParamList>>();
  const [list, setList] = useState<NewExercise[]>([]);
  // Only now that the sheet is open, so that Progress doesn't wait for it
  useEffect(() => {
    let isHere = true;
    workout.firstFrom(momentOf(new Date()).day).then(
      (from) => isHere && setList(newExercises(muscle, from, done)),
      // The list is only an offer, so the sheet goes without it
      (error: unknown) => addLog(`[Lifting] Could not find new exercises: ${error}`, "ERROR"),
    );
    return () => {
      isHere = false;
    };
  }, [workout, muscle, done]);
  if (!list.length) return null;
  return (
    <>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.ink }]}>
        New exercises
      </Text>
      {list.map(({ key, name, kg }) => {
        // No-break spaces, so that the set stays on one line
        const each = isSaidEach(key) ? "\u00a0each" : "";
        const set = `${kg}\u00a0kg${each}\u00a0×\u00a0${NEW_REPS}`;
        return (
          <Press
            key={key}
            label={`${name}, ${set}`}
            onPress={() => {
              onOpen();
              navigate("Exercise", { id: key });
            }}
            scale={0.98}
            style={{ ...styles.one, borderColor: colors.line }}
          >
            <View style={styles.words}>
              <Text style={[styles.name, { color: colors.ink2 }]}>{name}</Text>
              <Text style={[styles.set, { color: colors.ink }]}>{set}</Text>
            </View>
            <Icon name="chevron-right" />
          </Press>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: 24, marginBottom: 4, fontFamily: FONT.bold, fontSize: SIZE.h3 },
  one: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: SIZE.touch,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  words: { flex: 1, gap: 2 },
  name: { fontFamily: FONT.medium, fontSize: SIZE.small },
  set: { fontFamily: FONT.bold, fontSize: SIZE.text },
});
