import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { byId, type CatalogExercise } from "../catalog/types";
import type { OwnExercise, RoutineExercise } from "../core/routineTypes";
import { asCatalog, search, searchOwn } from "../core/search";
import { similar } from "../core/similar";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { ExerciseRow } from "../ui/ExerciseRow";
import { Sheet } from "../ui/Sheet";
import { SheetInput } from "../ui/SheetInput";
import { NO_FILTERS } from "./filterOptions";
import { useBody } from "./useBody";

/** More are not looked through, and a word finds the rest. */
const MOST = 20;

/** What can take the place of an exercise: similar ones first, and any one by its name. */
export function SwapSheet(p: {
  /** `null` while it is closed. */
  exercise: RoutineExercise | null;
  /** The ids of the exercises in the routine. None of them comes a second time. */
  has: string[];
  onClose: () => void;
  onChoose: (exercise: CatalogExercise | OwnExercise) => void;
}) {
  const { colors } = useTheme();
  const { exercises } = useServices();
  const open = p.exercise !== null;
  const body = useBody(open);
  const has = p.has.join(" ");
  const [typed, setTyped] = useState("");
  const [own, setOwn] = useState<OwnExercise[]>([]);
  // The last one, so the sheet keeps its words while it slides out
  const [old, setOld] = useState(p.exercise);
  if (p.exercise && p.exercise !== old) {
    setOld(p.exercise);
    setTyped("");
  }
  useEffect(() => {
    if (!open) return;
    exercises
      .own()
      .then(setOwn, (error: unknown) =>
        addLog(`[Lifting] Own exercises can't be read: ${String(error)}`, "ERROR"),
      );
  }, [exercises, open]);
  const found = useMemo(() => {
    if (!old || !body) return null;
    const taken = new Set(has.split(" "));
    const free = ({ id }: CatalogExercise) => !taken.has(id);
    if (!typed.trim()) {
      const alike = old.catalogId === null ? [] : similar(old.catalogId, body).filter(free);
      if (alike.length) return alike;
    }
    // Without a word, one that nothing is like gets those for its muscles
    const muscles = typed.trim() ? [] : (old.muscles?.main ?? []);
    const filters = { ...NO_FILTERS, q: typed, muscles };
    return [...searchOwn(own.map(asCatalog), filters), ...search(filters)]
      .filter(free)
      .slice(0, MOST);
  }, [body, has, old, own, typed]);
  return (
    <Sheet title={`Swap ${old?.name ?? ""}`} open={open} onClose={p.onClose}>
      <SheetInput label="Search exercises" value={typed} onChangeText={setTyped} />
      <View style={styles.list}>
        {found?.map((exercise) => (
          <ExerciseRow
            key={exercise.id}
            exercise={exercise}
            typed={typed}
            onPress={({ id }) => {
              const chosen = own.find((each) => each.id === id) ?? byId(id);
              if (chosen) p.onChoose(chosen);
            }}
          />
        ))}
        {found?.length === 0 && (
          <Text style={[styles.nothing, { color: colors.ink }]}>Nothing found.</Text>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 8 },
  nothing: { fontFamily: FONT.bold, fontSize: SIZE.text },
});
