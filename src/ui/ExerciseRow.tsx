import { Image } from "expo-image";
import { memo, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { equipmentOf, musclesOf } from "../catalog/labels";
import { still } from "../catalog/media";
import type { CatalogExercise } from "../catalog/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Press } from "./Press";

type ExerciseRowProps = {
  exercise: CatalogExercise;
  /** Keep the same function between renders, so that only new rows are drawn. */
  onPress: (exercise: CatalogExercise) => void;
  /** Its words are green in the name. */
  typed?: string;
  /** Stands above the name, in place of the muscles and the equipment. */
  over?: string;
  right?: ReactNode;
};

export const ExerciseRow = memo(function ExerciseRow(p: ExerciseRowProps) {
  const { colors } = useTheme();
  const { id, name } = p.exercise;
  const muscles = musclesOf(p.exercise);
  const equipment = equipmentOf(p.exercise);
  const sub = [styles.sub, { color: colors.ink2 }];
  return (
    <Press
      label={p.over ? `${p.over}, ${name}` : `${name}, ${muscles}, ${equipment}`}
      onPress={() => p.onPress(p.exercise)}
      scale={0.98}
      style={{ ...styles.row, borderColor: colors.line }}
    >
      <Image
        testID="still"
        source={still(id)}
        contentFit="cover"
        accessible={false}
        style={[styles.still, { borderColor: colors.line }]}
      />
      <View style={styles.text}>
        {p.over && <Text style={sub}>{p.over}</Text>}
        <Text style={[styles.name, { color: colors.ink }]}>
          {inParts(name, p.typed).map((part, i) =>
            i % 2 ? (
              <Text key={i} style={{ color: colors.action }}>
                {part}
              </Text>
            ) : (
              part
            ),
          )}
        </Text>
        {!p.over && <Text style={sub}>{`${muscles} · ${equipment}`}</Text>}
      </View>
      {p.right}
    </Press>
  );
});

/** Every second part starts a word and was typed. */
function inParts(name: string, typed = ""): string[] {
  const words = typed.toLowerCase().match(/[a-z0-9]{2,}/g);
  return words ? name.split(new RegExp(`\\b(${words.join("|")})`, "i")) : [name];
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  // The pictures are drawn on white, also in dark.
  still: { width: 52, height: 52, borderWidth: 1, borderRadius: 12, backgroundColor: "#fff" },
  text: { flex: 1 },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
