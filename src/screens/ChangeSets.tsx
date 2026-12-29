/** The sets of a finished lift, to correct them. */
import { StyleSheet, Text, TextInput, View } from "react-native";
import { isHelp } from "../core/assisted";
import type { Intensity } from "../core/poolTypes";
import type { SetsChange } from "../core/pastWorkouts";
import type { LoggedSet } from "../core/targetTypes";
import { typedNumber } from "../core/typedNumber";
import type { DoneExercise, DoneSet, WorkoutRecord } from "../core/workoutTypes";
import { FONT, SIZE, useTheme } from "../theme";

/** `intensity` is only for a part in the pool. */
type Typed = { kg: string; amount: string; intensity?: Intensity };
/** By entry and place. A field that nobody touched has no entry. */
export type Edits = Record<string, Typed>;

const amountOf = ({ reps, seconds }: DoneSet) => reps ?? seconds;
/** A weight of 0 isn't known, so its field is empty. */
const shown = (set: DoneSet): Typed => ({ kg: `${set.kg || ""}`, amount: String(amountOf(set)) });
const numberOf = (text: string) => typedNumber(text) ?? NaN;

/** `null` for a field that can't be saved, and `"gone"` for a set without reps. */
function setOf(old: DoneSet, typed: Typed | undefined): LoggedSet | "gone" | null {
  const { kg, reps, seconds, warmup } = old;
  if (!typed || amountOf(old) === null) return { kg, reps, seconds, warmup };
  const amount = typed.amount.trim() ? numberOf(typed.amount) : 0;
  // A set without a weight stays so
  const weight = kg === 0 && !typed.kg.trim() ? 0 : numberOf(typed.kg);
  if (!Number.isInteger(amount) || amount < 0) return null;
  if (amount === 0) return "gone";
  // An erased weight isn't 0 kg, which for an assisted machine is the hardest
  if (!(weight >= 0 && weight < 1000)) return null;
  return {
    ...{ kg: weight, warmup },
    reps: reps === null ? null : amount,
    seconds: reps === null ? amount : seconds,
  };
}

const isSame = (old: DoneSet, set: LoggedSet) =>
  old.kg === set.kg && old.reps === set.reps && old.seconds === set.seconds;

/** The changed exercises, none when nothing changed, and `null` when a field can't be saved. */
export function changesOf({ exercises }: WorkoutRecord, edits: Edits): SetsChange[] | null {
  const changes: SetsChange[] = [];
  for (const { entryId, sets } of exercises) {
    const next = sets.map((old, index) => setOf(old, edits[`${entryId}:${index}`]));
    if (next.includes(null)) return null;
    const after = next.map((set) => (set === "gone" ? null : (set as LoggedSet)));
    if (after.every((set, i) => set && isSame(sets[i]!, set))) continue;
    changes.push({ entryId, sets: after });
  }
  return changes;
}

export function ChangeSets(p: {
  workout: WorkoutRecord;
  edits: Edits;
  onEdit: (edits: Edits) => void;
}) {
  const { colors } = useTheme();
  return (
    <>
      <Text style={[styles.hint, { color: colors.ink2 }]}>A set with 0 reps is removed.</Text>
      {p.workout.exercises.map((exercise) => (
        <Exercise key={exercise.entryId} {...p} exercise={exercise} />
      ))}
    </>
  );
}

function Exercise({
  exercise: { entryId, key, name, sets },
  edits,
  onEdit,
}: {
  exercise: DoneExercise;
  edits: Edits;
  onEdit: (edits: Edits) => void;
}) {
  const { colors } = useTheme();
  const weighted = sets.some(({ kg }) => kg > 0);
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.name, { color: colors.ink }]}>
        {name}
      </Text>
      {sets.map((set, index) => {
        if (amountOf(set) === null) return null;
        const at = `${entryId}:${index}`;
        const typed = edits[at] ?? shown(set);
        const said = `${name}, set ${index + 1}`;
        const unit = set.reps === null ? "s" : "reps";
        const type = (next: Partial<Typed>) => onEdit({ ...edits, [at]: { ...typed, ...next } });
        return (
          <View key={at} style={styles.row}>
            <Text style={[styles.set, { color: colors.ink2 }]}>
              {set.warmup ? "Warm-up" : `Set ${index + 1}`}
            </Text>
            {weighted && (
              <Field
                label={`${said}, ${isHelp(key) ? "kg of help" : "kg"}`}
                unit={isHelp(key) ? "kg help" : "kg"}
                value={typed.kg}
                onChange={(kg) => type({ kg })}
              />
            )}
            <Field
              label={`${said}, ${set.reps === null ? "seconds" : "reps"}`}
              unit={unit}
              value={typed.amount}
              onChange={(amount) => type({ amount })}
            />
          </View>
        );
      })}
    </View>
  );
}

export function Field(p: {
  label: string;
  unit: string;
  value: string;
  onChange: (text: string) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <TextInput
        accessibilityLabel={p.label}
        // Reps, seconds and meters are whole numbers
        keyboardType={p.unit.startsWith("kg") ? "decimal-pad" : "number-pad"}
        autoComplete="off"
        selectTextOnFocus
        value={p.value}
        onChangeText={p.onChange}
        style={[styles.input, { color: colors.ink, borderColor: colors.soft2 }]}
      />
      <Text style={[styles.set, { color: colors.ink2 }]}>{p.unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { fontFamily: FONT.medium, fontSize: SIZE.small },
  name: { marginTop: 16, marginBottom: 4, fontFamily: FONT.bold, fontSize: SIZE.text },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 6 },
  set: { fontFamily: FONT.medium, fontSize: SIZE.small },
  field: { flexDirection: "row", alignItems: "center", gap: 6 },
  input: {
    minWidth: 72,
    minHeight: SIZE.touch,
    paddingHorizontal: 10,
    borderWidth: 1.5,
    borderRadius: SIZE.fieldRadius,
    fontFamily: FONT.medium,
    fontSize: SIZE.text,
  },
});
