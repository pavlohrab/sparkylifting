import { StyleSheet, Text, View } from "react-native";
import type { LiveExercise, LiveSet } from "../core/running";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "./Icon";
import { COLUMNS, SetRow } from "./SetRow";

type Props = {
  exercise: LiveExercise;
  /** The first open set of the workout. */
  nextId: string | undefined;
  onTick: (set: LiveSet) => void;
};

export function SetTable({ exercise, nextId, onTick }: Props) {
  const { colors } = useTheme();
  const { timed, sets, name } = exercise;
  const weighted = exercise.stepKg > 0 || sets.some(({ kg }) => kg > 0);
  const last = exercise.last.filter(({ warmup }) => !warmup);
  const working = sets.filter(({ warmup }) => !warmup);
  const head = [styles.head, { color: colors.ink2 }];
  return (
    <View style={styles.table}>
      <View style={styles.row}>
        <Text style={[head, COLUMNS.number, styles.center]}>Set</Text>
        <Text style={[head, COLUMNS.last]}>Previous</Text>
        {weighted && <Text style={[head, COLUMNS.field]}>kg</Text>}
        <Text style={[head, COLUMNS.field]}>{timed ? "Sec" : "Reps"}</Text>
        <View style={styles.check}>
          <Icon name="check" size={18} color={colors.ink2} />
        </View>
      </View>
      {sets.map((set) => {
        const place = working.indexOf(set);
        return (
          <SetRow
            key={set.id}
            exercise={name}
            number={set.warmup ? "W" : `${place + 1}`}
            set={set}
            last={set.warmup ? null : (last[place] ?? null)}
            timed={timed}
            weighted={weighted}
            next={set.id === nextId}
            onTick={() => onTick(set)}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // To the edges of the screen, so that a done row is green all the way
  table: { marginHorizontal: -SIZE.gutter },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 4 },
  head: { fontFamily: FONT.semibold, fontSize: 13 },
  center: { textAlign: "center" },
  check: { width: COLUMNS.tick.width, alignItems: "center" },
});
