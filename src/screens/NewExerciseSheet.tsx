import { type ReactNode, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { equipmentOf, MUSCLE_NAME } from "../catalog/labels";
import { CATALOG, type CatalogExercise, type Metric, type Muscle, MUSCLES } from "../catalog/types";
import type { OwnExercise } from "../core/routineTypes";
import { asCatalog } from "../core/search";
import { addLog } from "../log";
import { isEmptyName } from "../services/exercisesTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Sheet } from "../ui/Sheet";
import { SheetInput } from "../ui/SheetInput";
import { useToast } from "../ui/Toast";

const EQUIPMENT = [
  ["barbell"],
  ["dumbbell"],
  ["cable-machine"],
  ["machine"],
  ["kettlebell"],
  ["resistance-band"],
  [],
].map((equipment) => ({
  equipment,
  label: equipmentOf({ equipment } as unknown as CatalogExercise),
}));

const COUNTS: { metric: Metric; label: string }[] = [
  { metric: "weight", label: "Weight and reps" },
  { metric: "reps", label: "Reps" },
  { metric: "duration", label: "Seconds" },
];

export const comparable = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** An exercise of the person's own, or the one that has the name already. */
export type Made = CatalogExercise | OwnExercise;

export function NewExerciseSheet({
  name,
  edit,
  onClose,
  onMade,
}: {
  /** What was typed. `null` closes the sheet. */
  name: string | null;
  /** The one that is changed, in place of a new one. */
  edit?: OwnExercise | undefined;
  onClose: () => void;
  onMade: (made: Made) => void;
}) {
  const [shown, setShown] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [muscle, setMuscle] = useState<Muscle>();
  const [equipment, setEquipment] = useState(EQUIPMENT[0]!);
  const [metric, setMetric] = useState<Metric>("weight");
  // Each opening starts again.
  if (name !== shown) {
    setShown(name);
    if (name !== null) {
      setTyped(name);
      setMuscle(edit?.muscles?.main[0]);
      const had = EQUIPMENT.find((one) => one.equipment.join() === edit?.equipment.join());
      setEquipment(had ?? EQUIPMENT[0]!);
      setMetric(edit?.metric ?? "weight");
    }
  }
  const { exercises } = useServices();
  const { show } = useToast();
  const saving = useRef(false);

  async function make(chosen: Muscle) {
    if (saving.current) return;
    saving.current = true;
    try {
      const wanted = comparable(typed);
      const same = (one: { name: string }) => comparable(one.name) === wanted;
      let made: Made | undefined = (await exercises.own()).find(same) ?? CATALOG.find(same);
      if (edit) {
        if (made && made.id !== edit.id) {
          show("Another exercise has this name.");
          return;
        }
        await exercises.updateOwn(edit.id, {
          name: typed,
          muscle: chosen,
          equipment: equipment.equipment,
          metric,
        });
        made = (await exercises.own()).find((one) => one.id === edit.id);
      } else if (!made) {
        const id = await exercises.createOwn({
          name: typed,
          muscle: chosen,
          equipment: equipment.equipment,
          metric,
        });
        made = (await exercises.own()).find((one) => one.id === id);
      }
      if (made) onMade(made);
    } catch (error) {
      addLog(`[Lifting] The exercise can't be saved: ${String(error)}`, "ERROR");
      show("The exercise couldn’t be saved. Try again.");
    } finally {
      saving.current = false;
    }
  }

  const empty = isEmptyName(typed);
  return (
    <Sheet
      title={edit ? "Edit exercise" : "Create an exercise"}
      open={name !== null}
      onClose={onClose}
      footer={
        <Button
          kind="main"
          label={
            empty
              ? "Give it a name first"
              : !muscle
                ? "Choose a main muscle"
                : edit
                  ? "Save"
                  : "Create the exercise"
          }
          disabled={empty || !muscle}
          onPress={() => muscle && void make(muscle)}
        />
      }
    >
      <SheetInput label="Name" value={typed} onChangeText={setTyped} />
      <Group title="Main muscle">
        {MUSCLES.map((one) => (
          <Chip
            key={one}
            label={MUSCLE_NAME[one]}
            on={one === muscle}
            onPress={() => setMuscle(one)}
          />
        ))}
      </Group>
      <Group title="Equipment">
        {EQUIPMENT.map((one) => (
          <Chip
            key={one.label}
            label={one.label}
            on={one === equipment}
            onPress={() => setEquipment(one)}
          />
        ))}
      </Group>
      <Group title="What do you count?">
        {COUNTS.map((one) => (
          <Chip
            key={one.metric}
            label={one.label}
            on={one.metric === metric}
            onPress={() => setMetric(one.metric)}
          />
        ))}
      </Group>
    </Sheet>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        {title}
      </Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

export const madeAsRow = (made: Made): CatalogExercise =>
  "metric" in made ? asCatalog(made) : made;

const styles = StyleSheet.create({
  group: { gap: 8, marginTop: 18 },
  title: { fontFamily: FONT.bold, fontSize: SIZE.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
