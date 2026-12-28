/** "It hurts" in the water. It is saved as soon as the place is said. */
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { momentOf } from "../core/body";
import type { InjuryArea } from "../core/body";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { useTaps } from "./ChangeSheets";
import { PLACES } from "./places";

export function SwimHurts() {
  const { workout } = useServices();
  const { show } = useToast();
  const [asking, setAsking] = useState(false);
  const { isTooSoon, wait } = useTaps();
  const notSaved = () => show("The pain couldn’t be saved. Keep the app open.");
  const say = async (area: InjuryArea) => {
    if (isTooSoon()) return;
    setAsking(false);
    try {
      const today = momentOf(new Date()).day;
      const { saved, undo } = await workout.hurts("", area, today, notSaved);
      if (!saved) return notSaved();
      show("Marked on your body.", {
        undo: () =>
          void undo().catch((error: unknown) => {
            addLog(`[Lifting] Could not take back the pain: ${error}`, "ERROR");
            show("The pain couldn’t be taken back. Change it on Your body.");
          }),
      });
    } catch (error) {
      addLog(`[Lifting] Could not note the pain: ${error}`, "ERROR");
      show("The pain couldn’t be saved. Try again.");
    }
  };
  return (
    <>
      <Button
        kind="danger"
        label="It hurts"
        onPress={() => {
          wait();
          setAsking(true);
        }}
      />
      <Sheet title="Where?" open={asking} onClose={() => setAsking(false)}>
        <View style={styles.places}>
          {PLACES.map(([name, area]) => (
            <Chip key={area} label={name} onPress={() => void say(area)} />
          ))}
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  places: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingVertical: 4 },
});
