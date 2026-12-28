/** "It hurts" in the water. It is saved as soon as the place is said. */
import { useState } from "react";
import { momentOf } from "../core/body";
import type { InjuryArea } from "../core/body";
import { addLog } from "../log";
import { useServices } from "../services/types";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { useTaps } from "./ChangeSheets";
import { WhereSheet } from "./WhereSheet";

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
      <WhereSheet
        open={asking}
        onClose={() => setAsking(false)}
        onPlace={(area) => void say(area)}
      />
    </>
  );
}
