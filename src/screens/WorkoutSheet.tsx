/** One past workout: what was done, and how to correct or delete it. */
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { NothingLeft } from "../core/pastWorkouts";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { ChangeSets, changesOf, type Edits } from "./ChangeSets";
import { dayText, setText } from "./pastWords";

type View_ = "show" | "delete" | "change";

/** `onDone` also after an Undo, so that the list is read again. */
export function WorkoutSheet({
  workout,
  onClose,
  onDone,
}: {
  workout: WorkoutRecord;
  onClose: () => void;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const services = useServices();
  const { show } = useToast();
  const [view, setView] = useState<View_>("show");
  const [edits, setEdits] = useState<Edits>({});
  const [failure, setFailure] = useState<string | null>(null);
  const busy = useRef(false);
  const { id, name, date, sport, exercises } = workout;
  const changes = view === "change" ? changesOf(workout, edits) : null;

  async function run(act: () => Promise<{ undo(): Promise<void> }>, said: string, failed: string) {
    if (busy.current) return;
    busy.current = true;
    try {
      const { undo } = await act();
      onClose();
      onDone();
      show(said, {
        undo: () =>
          void undo().then(onDone, (error: unknown) => {
            addLog(`[Lifting] Could not undo: ${String(error)}`, "ERROR");
            show("Undo did not work. Look at the workout again.");
          }),
      });
    } catch (error) {
      addLog(`[Lifting] Could not change workout ${id}: ${String(error)}`, "ERROR");
      setFailure(error instanceof NothingLeft ? error.message : failed);
    } finally {
      busy.current = false;
    }
  }
  const remove = () =>
    run(
      () => services.workout.remove(id),
      "Workout deleted",
      "The workout was not deleted. Try again.",
    );
  const save = () =>
    run(
      () => services.history.change(id, changes!),
      "Workout changed",
      "The change was not saved. Try again.",
    );
  const open = (next: View_) => {
    setFailure(null);
    setEdits({});
    setView(next);
  };

  // The safe button stands where the button before it was
  const footer = {
    show: (
      <View style={styles.buttons}>
        <Half>
          <Button kind="danger" label="Delete workout" onPress={() => open("delete")} />
        </Half>
        {/* Also empty, so that Delete workout is as wide as Keep it after it */}
        <Half>
          {sport === "lift" && (
            <Button kind="soft" label="Change sets" onPress={() => open("change")} />
          )}
        </Half>
      </View>
    ),
    delete: (
      <View style={styles.buttons}>
        <Half>
          <Button kind="soft" label="Keep it" onPress={() => open("show")} />
        </Half>
        <Half>
          <Button kind="danger" label="Delete workout" onPress={() => void remove()} />
        </Half>
      </View>
    ),
    change: (
      <View style={styles.buttons}>
        <Half>
          <Button kind="soft" label="Cancel" onPress={() => open("show")} />
        </Half>
        <Half>
          <Button
            kind="main"
            label="Save changes"
            disabled={!changes?.length}
            onPress={() => void save()}
          />
        </Half>
      </View>
    ),
  }[view];
  const title = { show: name, delete: "Delete this workout?", change: "Change sets" }[view];

  return (
    <Sheet title={title} open onClose={onClose} footer={footer}>
      {failure && <Text style={[styles.text, { color: colors.redInk }]}>{failure}</Text>}
      {view === "change" && <ChangeSets workout={workout} edits={edits} onEdit={setEdits} />}
      {view !== "change" && (
        <>
          <Text style={[styles.text, { color: colors.ink2 }]}>
            {view === "delete" ? `${name}, ${dayText(date)}` : dayText(date)}
          </Text>
          {view === "show" &&
            exercises.map((exercise) => (
              <View key={exercise.entryId} style={styles.exercise}>
                <Text style={[styles.name, { color: colors.ink }]}>{exercise.name}</Text>
                <Text style={[styles.text, { color: colors.ink2 }]}>
                  {exercise.sets.map((set) => setText(exercise.key, set)).join(", ") || "No sets"}
                </Text>
              </View>
            ))}
        </>
      )}
    </Sheet>
  );
}

function Half({ children }: { children: React.ReactNode }) {
  return <View style={styles.half}>{children}</View>;
}

const styles = StyleSheet.create({
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  half: { flexGrow: 1, flexBasis: 130 },
  exercise: { marginTop: 14 },
  name: { fontFamily: FONT.bold, fontSize: SIZE.text },
  text: { fontFamily: FONT.medium, fontSize: SIZE.small },
});
