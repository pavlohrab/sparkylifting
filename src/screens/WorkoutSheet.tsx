/** One past workout: what was done, and how to correct or delete it. */
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { savedParts } from "../core/pastSwims";
import { NothingLeft } from "../core/nothingLeft";
import { entriesOf } from "../core/pastWorkouts";
import { kcalText } from "../core/poolCalories";
import type { WorkoutRecord } from "../core/workoutTypes";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { ChangeSets, changesOf, type Edits } from "./ChangeSets";
import { dayText, factsOf, setText } from "./pastWords";
import { ChangeSwim, PadFoot, useSwimEdit } from "./ChangeSwim";
import { SwimDone } from "./SwimSheetParts";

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
  const lift = sport === "lift";
  const changes = view === "change" && lift ? changesOf(workout, edits) : null;
  const swim = useSwimEdit(workout);
  const { parts } = swim;
  const canSave = lift ? !!changes?.length : !!parts;
  // The meters of a part swum by time are worked out from the pace. `undefined` until it is read
  const [pace, setPace] = useState<number | null>();
  useEffect(() => {
    if (lift) return;
    services.swims.settings().then(
      (settings) => setPace(settings.pace),
      (error: unknown) => {
        addLog(`[Lifting] Could not read the pace: ${String(error)}`, "ERROR");
        setPace(null);
      },
    );
  }, [lift, services]);

  const facts = lift || pace === undefined ? "" : factsOf(entriesOf([workout], 0, 1, [], pace)[0]!);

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
            show("That couldn’t be undone. Check the workout in the list.");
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
      "The workout couldn’t be deleted. Try again.",
    );
  const save = () =>
    run(
      () =>
        lift ? services.history.change(id, changes!) : services.history.changeSwim(id, parts!),
      "Workout changed",
      "The change couldn’t be saved. Try again.",
    );
  const open = (next: View_) => {
    setFailure(null);
    setEdits({});
    swim.reset();
    setView(next);
  };

  // The safe button stands where the button before it was
  const footer = {
    show: (
      <View style={styles.buttons}>
        <Half>
          <Button kind="danger" label="Delete workout" onPress={() => open("delete")} />
        </Half>
        {/* Also empty, so that Delete is as wide as Keep it after it */}
        <Half>
          {(lift || savedParts(exercises).length > 0) && (
            <Button
              kind="soft"
              label={lift ? "Change sets" : "Change parts"}
              onPress={() => open("change")}
            />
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
            disabled={!canSave}
            onPress={() => void save()}
          />
        </Half>
      </View>
    ),
  }[view];
  const change = lift ? "Change sets" : "Change parts";
  const title = { show: name, delete: "Delete this workout?", change }[view];

  return (
    <Sheet
      title={title}
      open
      onClose={onClose}
      footer={view === "change" && swim.pad.pad ? <PadFoot edit={swim} /> : footer}
      scroll={swim.pad.list.ref}
      onScrollLayout={swim.pad.list.onLayout}
    >
      {failure && <Text style={[styles.text, { color: colors.redInk }]}>{failure}</Text>}
      {view === "change" && lift && (
        <ChangeSets workout={workout} edits={edits} onEdit={setEdits} />
      )}
      {view === "change" && !lift && <ChangeSwim edit={swim} />}
      {view !== "change" && (
        <>
          <Text style={[styles.text, { color: colors.ink2 }]}>
            {view === "delete" ? `${name}, ${dayText(date)}` : dayText(date)}
          </Text>
          {/* As its row in the list has them */}
          {view === "show" && facts !== "" && (
            <Text style={[styles.text, { color: colors.ink2 }]}>{facts}</Text>
          )}
          {view === "show" && !!workout.kcal && (
            <Text style={[styles.text, { color: colors.ink2 }]}>{kcalText(workout.kcal)}</Text>
          )}
          {view === "show" && !lift && <SwimDone workout={workout} />}
          {view === "show" &&
            lift &&
            exercises.map((exercise) => (
              <View key={exercise.entryId} style={styles.exercise}>
                <Text style={[styles.name, { color: colors.ink }]}>{exercise.name}</Text>
                <Text style={[styles.text, { color: colors.ink2 }]}>
                  {exercise.sets.map((set) => setText(exercise.key, set)).join(", ") ||
                    (exercise.pain ? "It hurt" : "No sets")}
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
