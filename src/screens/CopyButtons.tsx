/** In Settings: save everything into one file, and bring it back. */
import { useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addLog } from "../log";
import type { Backup } from "../services/backupTypes";
import { useServices } from "../services/types";
import { FONT, SIZE, useTheme } from "../theme";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { useCardioRun } from "./useCardioRun";
import { counted } from "./words";

const PROBLEM = {
  newer: "Update SparkyLifting to open this copy.",
  broken: "This file isn’t a copy from SparkyLifting.",
};

const isWorkout = (kind: string) => kind === "workout" || kind === "cardio";

/** Also the ones that this version of the app can't read. */
const workoutsIn = ({ rows, unreadable }: Backup) =>
  rows.filter(({ kind, deleted }) => isWorkout(kind) && !deleted).length +
  unreadable.filter(({ kind, link }) => isWorkout(kind) && !link).length;

export function CopyButtons() {
  const { colors } = useTheme();
  const { backup, workout } = useServices();
  const { show } = useToast();
  const isLifting = useSyncExternalStore(workout.onChange, workout.running) !== null;
  const isTraining = useCardioRun() !== null || isLifting;
  const [copy, setCopy] = useState<Backup | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  /** One at a time, because Android opens one share sheet or list of files at a time. */
  const run = async (work: () => Promise<void>, failed: string) => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await work();
    } catch (error) {
      addLog(`[Lifting] ${failed} ${error}`, "ERROR");
      show(failed);
    } finally {
      setIsBusy(false);
    }
  };

  const save = () => run(backup.save, "The copy couldn’t be saved. Try again.");

  const pick = () =>
    run(async () => {
      const picked = await backup.pick();
      if (!picked) return;
      if ("problem" in picked) show(PROBLEM[picked.problem]);
      else setCopy(picked);
    }, "The file couldn’t be opened. Try again.");

  const replace = (chosen: Backup) =>
    run(async () => {
      try {
        await backup.bringBack(chosen);
      } finally {
        setCopy(null);
      }
    }, "The copy couldn’t be brought back. Try again.");

  const close = () => {
    if (!isBusy) setCopy(null);
  };

  return (
    <View style={styles.buttons}>
      <Button kind="soft" label="Save a copy" onPress={() => void save()} />
      <Button
        kind="soft"
        label="Bring a copy back"
        disabled={isTraining}
        onPress={() => void pick()}
      />
      {isTraining && (
        <Text style={[styles.first, { color: colors.ink2 }]}>Finish your workout first.</Text>
      )}
      {copy && (
        <Sheet
          open
          title="Bring a copy back"
          onClose={close}
          footer={
            <>
              <Button
                kind="danger"
                label="Replace"
                disabled={isBusy}
                onPress={() => void replace(copy)}
              />
              <Button kind="soft" label="Cancel" disabled={isBusy} onPress={close} />
            </>
          }
        >
          <Text style={[styles.text, { color: colors.ink }]}>
            This replaces your workouts and routines on this phone.
          </Text>
          <Text style={[styles.text, { color: colors.ink }]}>
            Injuries and pains that you added after the copy are removed too.
          </Text>
          <Text style={[styles.text, { color: colors.ink }]}>
            {`The copy has ${counted(workoutsIn(copy), "workout")}.`}
          </Text>
        </Sheet>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: { gap: 10 },
  first: { textAlign: "center", fontFamily: FONT.medium, fontSize: SIZE.small },
  text: { paddingBottom: 8, fontFamily: FONT.medium, fontSize: SIZE.text },
});
