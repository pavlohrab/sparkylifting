import { Image } from "expo-image";
import { memo, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { equipmentOf, musclesOf } from "../catalog/labels";
import { still } from "../catalog/media";
import { byId, type CatalogExercise } from "../catalog/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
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
  /** Whether it is chosen. Leave it out for a row that can't be marked. */
  marked?: boolean | undefined;
  /** Says that it is in the routine already, and then it can't be chosen. */
  inRoutine?: boolean | undefined;
  favorite?: boolean | undefined;
  /** For a button of its own that opens the page. */
  onHowTo?: ((exercise: CatalogExercise) => void) | undefined;
};

export const ExerciseRow = memo(function ExerciseRow(p: ExerciseRowProps) {
  const { colors } = useTheme();
  const { marked, onHowTo } = p;
  const { id, name } = p.exercise;
  // An own exercise has no picture.
  const known = byId(id) !== undefined;
  const muscles = musclesOf(p.exercise);
  const equipment = equipmentOf(p.exercise);
  const sub = [styles.sub, { color: colors.ink2 }];
  const border = { borderColor: colors.line };
  const note = p.inRoutine ? "In your routine" : "";
  const favorite = p.favorite ? "Favorite" : "";
  const label = p.over ? [p.over, name, note] : [name, muscles, equipment, note, favorite];
  const row = (
    <Press
      label={label.filter(Boolean).join(", ")}
      role={marked === undefined ? "button" : "checkbox"}
      state={marked === undefined ? undefined : { checked: marked }}
      disabled={p.inRoutine}
      onPress={() => p.onPress(p.exercise)}
      scale={0.98}
      style={{ ...styles.row, ...border, ...(onHowTo && styles.beside) }}
    >
      {known ? (
        <Image
          testID="still"
          source={still(id)}
          contentFit="cover"
          accessible={false}
          style={[styles.still, border]}
        />
      ) : (
        <View style={[styles.still, styles.noStill, border, { backgroundColor: colors.soft }]}>
          <Icon name="dumbbell" />
        </View>
      )}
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
        {!p.over && <Text style={sub}>{[muscles, equipment].filter(Boolean).join(" · ")}</Text>}
        {note !== "" && <Text style={[styles.sub, { color: colors.action }]}>{note}</Text>}
      </View>
      {p.favorite && <Icon name="star" size={18} color={colors.action} filled />}
      {p.right}
      {marked !== undefined && !p.inRoutine && (
        <View
          testID="mark"
          style={[
            styles.mark,
            { borderColor: marked ? colors.action : colors.ink2 },
            marked && { backgroundColor: colors.action },
          ]}
        >
          {marked && (
            <View testID="check">
              <Icon name="check" size={18} color={colors.onAction} />
            </View>
          )}
        </View>
      )}
    </Press>
  );
  if (!onHowTo) return row;
  return (
    <View style={[styles.both, border]}>
      {row}
      <Press
        // The page of an own exercise has no how to.
        label={known ? `How to do ${name}` : `Open ${name}`}
        onPress={() => onHowTo(p.exercise)}
        scale={0.88}
        style={styles.howTo}
      >
        <Icon name="info" color={colors.ink2} />
      </Press>
    </View>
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
  noStill: { alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
  name: { fontFamily: FONT.semibold, fontSize: SIZE.h3 },
  mark: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderRadius: 14,
  },
  both: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1 },
  beside: { flex: 1, borderBottomWidth: 0 },
  // The sign ends at the gutter, and the target reaches into it.
  howTo: {
    width: 48,
    height: 48,
    marginRight: -13,
    alignItems: "center",
    justifyContent: "center",
  },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
