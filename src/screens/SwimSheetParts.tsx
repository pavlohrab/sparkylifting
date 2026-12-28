/** A finished swim in its sheet: its parts and muscles, and the fields to correct them. */
import { StyleSheet, Text, View } from "react-native";
import { partsOf, swimParts } from "../core/pastSwims";
import { PARTS, partText } from "../core/poolParts";
import { doseText, type DonePart } from "../core/swim";
import { typedNumber } from "../core/typedNumber";
import type { WorkoutRecord } from "../core/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { type BodyLevels, BodyMap } from "../ui/BodyMap";
import { type Edits, Field } from "./ChangeSets";
import { setText } from "./pastWords";

/** A main muscle of any done part is shown as one. */
function levelsOf(parts: DonePart[]): BodyLevels {
  const levels: BodyLevels = {};
  for (const { part } of parts) {
    for (const muscle of PARTS[part].helping) levels[muscle] ??= "helping";
    for (const muscle of PARTS[part].main) levels[muscle] = "main";
  }
  return levels;
}

export function SwimDone({ workout }: { workout: WorkoutRecord }) {
  const { colors } = useTheme();
  const parts = swimParts(workout.exercises);
  return (
    <>
      {workout.exercises.map((exercise) => (
        <View key={exercise.entryId} style={styles.exercise}>
          <Text style={[styles.name, { color: colors.ink }]}>{exercise.name}</Text>
          <Text style={[styles.text, { color: colors.ink2 }]}>
            {partsOf(exercise).map(doseText).join(", ") ||
              exercise.sets.map((set) => setText(exercise.key, set)).join(", ") ||
              "Not done"}
          </Text>
        </View>
      ))}
      {parts.length > 0 && (
        <>
          <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
            Muscles you worked
          </Text>
          <BodyMap levels={levelsOf(parts)} />
        </>
      )}
    </>
  );
}

/** The parts as typed, `null` when nothing changed, and `"wrong"` when a field can't be saved. */
export function swimChanges(
  { exercises }: WorkoutRecord,
  edits: Edits,
): DonePart[] | "wrong" | null {
  let changed = false;
  const parts: DonePart[] = [];
  for (const [index, old] of swimParts(exercises).entries()) {
    const typed = edits[index];
    if (!typed) {
      parts.push(old);
      continue;
    }
    const done = typed.amount.trim() ? (typedNumber(typed.amount) ?? NaN) : 0;
    const meters = old.meters ? (typedNumber(typed.kg) ?? NaN) : undefined;
    if (!Number.isInteger(done) || done < 0 || done > 99) return "wrong";
    if (
      meters !== undefined &&
      done > 0 &&
      !(Number.isInteger(meters) && meters > 0 && meters < 10_000)
    )
      return "wrong";
    changed ||= done !== old.done || (done > 0 && meters !== old.meters);
    parts.push({ ...old, repeats: done, done, ...(done > 0 && meters && { meters }) });
  }
  return changed ? parts : null;
}

export function ChangeSwim({
  workout,
  edits,
  onEdit,
}: {
  workout: WorkoutRecord;
  edits: Edits;
  onEdit: (edits: Edits) => void;
}) {
  const { colors } = useTheme();
  const parts = swimParts(workout.exercises);
  return (
    <>
      <Text style={[styles.text, { color: colors.ink2 }]}>A part with 0 repeats is removed.</Text>
      {parts.map((part, index) => {
        const name = partText(part).name;
        // The same part can be there twice, with other meters
        const before = parts.slice(0, index).filter((other) => other.part === part.part).length;
        const said = before ? `${name} ${before + 1}` : name;
        // `kg` of the typed fields has the meters here
        const typed = edits[index] ?? { amount: String(part.done), kg: String(part.meters ?? "") };
        const type = (next: Partial<typeof typed>) =>
          onEdit({ ...edits, [index]: { ...typed, ...next } });
        return (
          <View key={index}>
            <Text accessibilityRole="header" style={[styles.head, { color: colors.ink }]}>
              {said}
            </Text>
            <View style={styles.row}>
              <Field
                label={`${said}, repeats`}
                unit="repeats"
                value={typed.amount}
                onChange={(amount) => type({ amount })}
              />
              {part.meters ? (
                <Field
                  label={`${said}, meters`}
                  unit="m"
                  value={typed.kg}
                  onChange={(kg) => type({ kg })}
                />
              ) : null}
            </View>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  exercise: { marginTop: 14 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.text },
  head: { marginTop: 16, marginBottom: 4, fontFamily: FONT.bold, fontSize: SIZE.text },
  text: { fontFamily: FONT.medium, fontSize: SIZE.small },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
});
