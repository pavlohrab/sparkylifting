import { StyleSheet, Text, View } from "react-native";
import type { RoutineExercise } from "../core/routineTypes";
import type { LiveExercise, LiveSet } from "../core/running";
import { FONT, SIZE, useTheme } from "../theme";
import { Icon } from "../ui/Icon";
import { Press } from "../ui/Press";
import { SetTable } from "../ui/SetTable";
import { Still } from "./BuilderRow";
import { clock } from "./words";

type Props = {
  exercise: LiveExercise;
  /** As it was at the start. */
  planned: RoutineExercise | undefined;
  reason: string;
  nextId: string | undefined;
  onOpen: () => void;
  onWhy: () => void;
  /** Only for a lift that is lighter after a long break. */
  onAsPlanned: (() => void) | undefined;
  onTick: (set: LiveSet) => void;
  onAddSet: () => void;
};

/** "Rest 2:00, 8 to 12 reps" */
function scheme({ restSeconds, program, timed, repsMin, repsMax }: RoutineExercise): string {
  const rest = `Rest ${clock(restSeconds)}`;
  if (program) return rest;
  const range = repsMin === repsMax ? `${repsMin}` : `${repsMin} to ${repsMax}`;
  return `${rest}, ${range} ${timed ? "seconds" : "reps"}`;
}

export function WorkoutExercise(p: Props) {
  const { colors } = useTheme();
  const { exercise, planned } = p;
  const { name, supersetGroup } = exercise;
  const sub = [planned && scheme(planned), supersetGroup !== null && "Superset"];
  return (
    <View style={styles.card}>
      <Press label={`How to do ${name}`} onPress={p.onOpen} scale={0.98} style={styles.head}>
        <Still catalogId={planned?.catalogId ?? null} name={name} />
        <View style={styles.grow}>
          <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
          <Text style={[styles.sub, { color: colors.ink2 }]}>{sub.filter(Boolean).join(", ")}</Text>
        </View>
      </Press>
      {p.reason !== "" && (
        <Press
          label={p.reason}
          onPress={p.onWhy}
          scale={0.98}
          style={{ ...styles.why, backgroundColor: colors.soft }}
        >
          <Icon name="info" size={18} />
          <Text style={[styles.reason, { color: colors.ink }]}>{p.reason}</Text>
        </Press>
      )}
      <SetTable exercise={exercise} nextId={p.nextId} onTick={p.onTick} />
      <View style={styles.add}>
        {/* The name is for a screen reader, which hears one button for each exercise */}
        <Press label={`Add set to ${name}`} onPress={p.onAddSet} style={styles.addSet}>
          <Icon name="plus" size={18} />
          <Text style={[styles.button, { color: colors.ink }]}>Add set</Text>
        </Press>
        {/* Under the sets, so that they don't move when it goes away with the last tick */}
        {p.onAsPlanned && (
          <Press
            label={`Do ${name} as planned`}
            onPress={p.onAsPlanned}
            style={{ ...styles.planned, backgroundColor: colors.soft }}
          >
            <Text style={[styles.button, { color: colors.ink }]}>Do as planned</Text>
          </Press>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingTop: 16, gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  grow: { flex: 1 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.h2 },
  sub: { fontFamily: FONT.medium, fontSize: SIZE.small },
  why: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: SIZE.button,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 18,
  },
  reason: { flex: 1, fontFamily: FONT.medium, fontSize: 15 },
  planned: {
    justifyContent: "center",
    minHeight: SIZE.button,
    paddingHorizontal: 18,
    borderRadius: SIZE.buttonRadius,
  },
  button: { fontFamily: FONT.bold, fontSize: SIZE.text },
  add: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  addSet: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: SIZE.button },
});
