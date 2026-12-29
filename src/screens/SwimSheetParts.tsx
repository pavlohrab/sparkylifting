/** A finished swim in its sheet: its parts and muscles, and the fields to correct them. */
import { StyleSheet, Text, View } from "react-native";
import { changeableParts, partsOf, swimParts } from "../core/pastSwims";
import { intensityOf, partText } from "../core/poolParts";
import { workedInSwim } from "../core/saved";
import { doseText, type DonePart } from "../core/swim";
import { typedNumber } from "../core/typedNumber";
import type { WorkoutRecord } from "../core/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";
import { BodyMap } from "../ui/BodyMap";
import { IntensityRow } from "../ui/IntensityRow";
import { type Edits, Field } from "./ChangeSets";
import { setText } from "./pastWords";
import { clock } from "./words";

export function SwimDone({ workout }: { workout: WorkoutRecord }) {
  const { colors } = useTheme();
  const parts = swimParts(workout.exercises);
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
                partsOf(exercise).map(doseText).join(", ") ||
                  exercise.sets.map((set) => setText(exercise.key, set)).join(", "),
                ...(exercise.seconds ? [clock(exercise.seconds)] : []),
                ...(exercise.last ? [`last one ${exercise.last} s`] : []),
              ].join(", ")}
            </Text>
          </View>
        ))}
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

/** The parts as typed, `null` when nothing changed, and `"wrong"` when a field can't be saved. */
export function swimChanges(
  { exercises }: WorkoutRecord,
  edits: Edits,
): DonePart[] | "wrong" | null {
  let changed = false;
  const parts: DonePart[] = [];
  for (const [index, old] of changeableParts(exercises).entries()) {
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
    const intensity = typed.intensity ?? old.intensity;
    changed ||=
      done !== old.done ||
      (done > 0 && meters !== old.meters) ||
      (done > 0 && intensityOf({ ...old, intensity }) !== intensityOf(old));
    parts.push({
      ...old,
      repeats: done,
      done,
      ...(done > 0 && meters && { meters }),
      ...(intensity && { intensity }),
    });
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
  const parts = changeableParts(workout.exercises);
  return (
    <>
      <Text style={[styles.text, { color: colors.ink2 }]}>
        A part with 0 repeats counts as not done.
      </Text>
      {parts.map((part, index) => {
        const name = partText(part).name;
        // A name can be there twice, such as two freestyles
        const before = parts
          .slice(0, index)
          .filter((other) => partText(other).name === name).length;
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
            <IntensityRow
              value={typed.intensity ?? intensityOf(part)}
              onChange={(intensity) => type({ intensity })}
            />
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
